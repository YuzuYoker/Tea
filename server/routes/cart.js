import { userGuard } from '../auth.js';
import { errors, intValue, nowIso } from '../util.js';
import { withTransaction } from '../tx.js';

function cartPayload(db, userId) {
  const rows = db.prepare(`
    SELECT c.id, c.qty, c.created_at, c.updated_at,
           s.id AS sku_id, s.name AS sku_name, s.price_cents, s.stock,
           s.status AS sku_status, s.product_id,
           p.name AS product_name, p.cover_url, p.status AS product_status
    FROM carts c
    JOIN skus s ON s.id = c.sku_id
    JOIN products p ON p.id = s.product_id
    WHERE c.user_id = ?
    ORDER BY c.updated_at DESC, c.id DESC
  `).all(userId);
  const items = rows.map((row) => {
    const available = row.product_status === 'on' && row.sku_status === 'on' && row.stock >= row.qty;
    let reason = null;
    if (row.product_status !== 'on') reason = '商品已下架';
    else if (row.sku_status !== 'on') reason = '规格已停用';
    else if (row.stock < row.qty) reason = `库存仅剩 ${row.stock} 件`;
    return {
      id: row.id,
      skuId: row.sku_id,
      productId: row.product_id,
      productName: row.product_name,
      skuName: row.sku_name,
      priceCents: row.price_cents,
      qty: row.qty,
      stock: row.stock,
      imageUrl: row.cover_url,
      available,
      reason,
      subtotalCents: row.price_cents * row.qty,
      updatedAt: row.updated_at,
    };
  });
  const available = items.filter((item) => item.available);
  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.qty, 0),
    availableCount: available.length,
    subtotalCents: available.reduce((sum, item) => sum + item.subtotalCents, 0),
    allSubtotalCents: items.reduce((sum, item) => sum + item.subtotalCents, 0),
  };
}

function loadSku(db, skuId) {
  const row = db.prepare(`
    SELECT s.*, p.name AS product_name, p.status AS product_status
    FROM skus s JOIN products p ON p.id = s.product_id
    WHERE s.id = ?
  `).get(skuId);
  if (!row) throw errors.notFound('商品规格不存在');
  if (row.product_status !== 'on') throw errors.conflict('商品已下架', 'PRODUCT_UNAVAILABLE');
  if (row.status !== 'on') throw errors.conflict('该规格已停用', 'PRODUCT_UNAVAILABLE');
  if (row.stock <= 0) throw errors.outOfStock('该规格已售罄');
  return row;
}

export function registerCartRoutes(router) {
  router.get('/api/cart', ({ ctx, auth }) => cartPayload(ctx.db, auth.user.id), { guard: userGuard });

  router.post('/api/cart', ({ ctx, auth, body }) => {
    const userId = auth.user.id;
    const skuId = intValue(body.sku_id, '商品规格', { min: 1 });
    const qty = intValue(body.qty, '购买数量', { min: 1, max: 99 });
    const sku = loadSku(ctx.db, skuId);
    withTransaction(ctx.db, () => {
      const existing = ctx.db.prepare('SELECT * FROM carts WHERE user_id = ? AND sku_id = ?').get(userId, skuId);
      const nextQty = (existing ? existing.qty : 0) + qty;
      if (nextQty > 99) throw errors.validation('单个规格最多购买 99 件');
      if (nextQty > sku.stock) throw errors.outOfStock(`该规格库存仅剩 ${sku.stock} 件`);
      const ts = nowIso();
      if (existing) {
        ctx.db.prepare('UPDATE carts SET qty = ?, updated_at = ? WHERE id = ?').run(nextQty, ts, existing.id);
      } else {
        ctx.db.prepare(`
          INSERT INTO carts (user_id, sku_id, qty, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(userId, skuId, qty, ts, ts);
      }
    });
    return cartPayload(ctx.db, userId);
  }, { guard: userGuard });

  router.patch('/api/cart/:id', ({ ctx, auth, params, body }) => {
    const userId = auth.user.id;
    const id = intValue(params.id, '购物车条目', { min: 1 });
    const qty = intValue(body.qty, '购买数量', { min: 1, max: 99 });
    const row = ctx.db.prepare('SELECT * FROM carts WHERE id = ? AND user_id = ?').get(id, userId);
    if (!row) throw errors.notFound('购物车条目不存在');
    const sku = loadSku(ctx.db, row.sku_id);
    if (qty > sku.stock) throw errors.outOfStock(`该规格库存仅剩 ${sku.stock} 件`);
    ctx.db.prepare('UPDATE carts SET qty = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(qty, nowIso(), id, userId);
    return cartPayload(ctx.db, userId);
  }, { guard: userGuard });

  router.delete('/api/cart/:id', ({ ctx, auth, params }) => {
    const userId = auth.user.id;
    const id = intValue(params.id, '购物车条目', { min: 1 });
    ctx.db.prepare('DELETE FROM carts WHERE id = ? AND user_id = ?').run(id, userId);
    return cartPayload(ctx.db, userId);
  }, { guard: userGuard });

  router.delete('/api/cart', ({ ctx, auth }) => {
    ctx.db.prepare('DELETE FROM carts WHERE user_id = ?').run(auth.user.id);
    return cartPayload(ctx.db, auth.user.id);
  }, { guard: userGuard });
}

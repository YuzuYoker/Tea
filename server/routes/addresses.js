import { userGuard } from '../auth.js';
import { errors, strValue, requirePhone, intValue, boolInt, nowIso } from '../util.js';
import { withTransaction } from '../tx.js';
import { addressDto } from '../presenters.js';

function listAddresses(db, userId) {
  return db.prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC')
    .all(userId).map(addressDto);
}

function addressInput(input, existing = null) {
  return {
    receiver: strValue(input.receiver ?? existing?.receiver, '收货人', { min: 1, max: 20 }),
    phone: requirePhone(input.phone ?? existing?.phone, '联系电话'),
    province: strValue(input.province ?? existing?.province, '省份', { min: 1, max: 20 }),
    city: strValue(input.city ?? existing?.city, '城市', { min: 1, max: 20 }),
    district: strValue(input.district ?? existing?.district, '区县', { min: 1, max: 20 }),
    detail: strValue(input.detail ?? existing?.detail, '详细地址', { min: 3, max: 100 }),
    isDefault: boolInt(input.is_default ?? input.isDefault, existing ? existing.is_default : 0),
  };
}

function getOwned(db, userId, id) {
  const row = db.prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) throw errors.notFound('收货地址不存在');
  return row;
}

export function registerAddressRoutes(router) {
  router.get('/api/addresses', ({ ctx, auth }) => ({ items: listAddresses(ctx.db, auth.user.id) }), { guard: userGuard });

  router.post('/api/addresses', ({ ctx, auth, body }) => {
    const userId = auth.user.id;
    const count = ctx.db.prepare('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?').get(userId).n;
    if (count >= 20) throw errors.validation('最多保存 20 个收货地址');
    const data = addressInput(body);
    const makeDefault = data.isDefault || count === 0;
    let createdId = null;
    withTransaction(ctx.db, () => {
      if (makeDefault) ctx.db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(userId);
      const ts = nowIso();
      const info = ctx.db.prepare(`
        INSERT INTO addresses (user_id, receiver, phone, province, city, district, detail, is_default, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        userId, data.receiver, data.phone, data.province, data.city, data.district, data.detail,
        makeDefault ? 1 : 0, ts, ts,
      );
      createdId = Number(info.lastInsertRowid);
    });
    const item = addressDto(getOwned(ctx.db, userId, createdId));
    return { item, items: listAddresses(ctx.db, userId) };
  }, { guard: userGuard });

  router.put('/api/addresses/:id', ({ ctx, auth, params, body }) => {
    const userId = auth.user.id;
    const id = intValue(params.id, '地址', { min: 1 });
    const existing = getOwned(ctx.db, userId, id);
    const data = addressInput(body, existing);
    withTransaction(ctx.db, () => {
      if (data.isDefault) ctx.db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(userId);
      ctx.db.prepare(`
        UPDATE addresses SET receiver = ?, phone = ?, province = ?, city = ?, district = ?, detail = ?,
          is_default = ?, updated_at = ?
        WHERE id = ? AND user_id = ?
      `).run(
        data.receiver, data.phone, data.province, data.city, data.district, data.detail,
        data.isDefault ? 1 : 0, nowIso(), id, userId,
      );
    });
    const item = addressDto(getOwned(ctx.db, userId, id));
    return { item, items: listAddresses(ctx.db, userId) };
  }, { guard: userGuard });

  router.delete('/api/addresses/:id', ({ ctx, auth, params }) => {
    const userId = auth.user.id;
    const id = intValue(params.id, '地址', { min: 1 });
    const existing = getOwned(ctx.db, userId, id);
    withTransaction(ctx.db, () => {
      ctx.db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(id, userId);
      if (existing.is_default) {
        const next = ctx.db.prepare('SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId);
        if (next) ctx.db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ?').run(next.id);
      }
    });
    return { items: listAddresses(ctx.db, userId) };
  }, { guard: userGuard });

  router.patch('/api/addresses/:id/default', ({ ctx, auth, params }) => {
    const userId = auth.user.id;
    const id = intValue(params.id, '地址', { min: 1 });
    getOwned(ctx.db, userId, id);
    withTransaction(ctx.db, () => {
      ctx.db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(userId);
      ctx.db.prepare('UPDATE addresses SET is_default = 1, updated_at = ? WHERE id = ? AND user_id = ?')
        .run(nowIso(), id, userId);
    });
    return { items: listAddresses(ctx.db, userId) };
  }, { guard: userGuard });
}

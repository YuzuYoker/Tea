import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { adminGuard } from '../auth.js';
import {
  errors,
  intValue,
  strValue,
  optionalStr,
  assertOneOf,
  boolInt,
  yuanToCents,
  pagination,
  escapeLike,
  nowIso,
  imagesFromDb,
} from '../util.js';
import { withTransaction } from '../tx.js';
import { productDto } from '../presenters.js';

const guard = adminGuard();

function imageValue(value, label) {
  const s = strValue(value, label, { min: 1, max: 300 });
  if (!/^(https?:\/\/|\/)/.test(s)) throw errors.validation(`${label}必须是站内路径或 http(s) 地址`);
  return s;
}

function parseImageList(value) {
  let list = value;
  if (typeof list === 'string') list = list.split(/[\n,，]/);
  if (!Array.isArray(list)) list = [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const s = String(item || '').trim();
    if (!s) continue;
    const checked = imageValue(s, '商品图片');
    if (!seen.has(checked)) {
      seen.add(checked);
      out.push(checked);
    }
  }
  return out;
}

function imageFields(body, existing = null) {
  const hasImages = body.images !== undefined;
  let images = hasImages ? parseImageList(body.images) : (existing ? imagesFromDb(existing.images) : []);
  const coverInput = body.cover_url ?? body.coverUrl;
  let cover;
  if (coverInput !== undefined && coverInput !== null && coverInput !== '') {
    cover = imageValue(coverInput, '封面图');
  } else if (existing && !hasImages) {
    cover = existing.cover_url;
  } else if (images.length) {
    cover = images[0];
  } else {
    cover = '/static/images/placeholder.jpg';
  }
  if (!images.length) images = [cover];
  if (!images.includes(cover)) images.unshift(cover);
  if (images.length > 8) throw errors.validation('商品图片最多 8 张');
  return { cover, images };
}

function priceCentsOf(raw, existing = null) {
  if (raw.price_cents !== undefined || raw.priceCents !== undefined) {
    return intValue(raw.price_cents ?? raw.priceCents, '售价', { min: 0, max: 100000000 });
  }
  if (raw.price !== undefined) return yuanToCents(raw.price);
  if (existing) return existing.price_cents;
  throw errors.validation('售价不能为空');
}

function marketPriceOf(raw, existing = null) {
  if (raw.market_price_cents !== undefined || raw.marketPriceCents !== undefined) {
    return intValue(raw.market_price_cents ?? raw.marketPriceCents, '划线价', { min: 0, max: 100000000 });
  }
  if (raw.market_price !== undefined || raw.marketPrice !== undefined) {
    const val = raw.market_price ?? raw.marketPrice;
    return val === '' || val === null ? null : yuanToCents(val);
  }
  return existing ? existing.market_price_cents : null;
}

function skuData(raw, existing = null) {
  const name = strValue(raw.name ?? existing?.name, '规格名称', { min: 1, max: 40 });
  const priceCents = priceCentsOf(raw, existing);
  const marketPriceCents = marketPriceOf(raw, existing);
  const stock = raw.stock === undefined
    ? (existing ? existing.stock : 0)
    : intValue(raw.stock, '库存', { min: 0, max: 999999 });
  const warn = raw.stock_warn !== undefined
    ? intValue(raw.stock_warn, '库存预警值', { min: 0, max: 9999 })
    : raw.warn !== undefined
      ? intValue(raw.warn, '库存预警值', { min: 0, max: 9999 })
      : (existing ? existing.stock_warn : 5);
  const status = raw.status === undefined
    ? (existing ? existing.status : 'on')
    : assertOneOf(raw.status, ['on', 'off'], '规格状态');
  const sort = raw.sort === undefined ? (existing ? existing.sort : 0) : intValue(raw.sort, '规格排序', { min: 0, max: 9999 });
  const code = optionalStr(raw.sku_code ?? raw.code ?? existing?.sku_code, '规格编码', { max: 60 });
  return { name, priceCents, marketPriceCents, stock, warn, status, sort, code };
}

function recordMovement(db, skuId, delta, reason, balance, note, ts) {
  if (!delta) return;
  db.prepare(`
    INSERT INTO stock_movements (sku_id, order_id, delta, reason, balance_after, note, created_at)
    VALUES (?, NULL, ?, ?, ?, ?, ?)
  `).run(skuId, delta, reason, balance, note, ts);
}

function applySkus(db, productId, rawSkus, ts) {
  if (!Array.isArray(rawSkus) || !rawSkus.length) throw errors.validation('至少需要一个商品规格');
  const existingRows = db.prepare('SELECT * FROM skus WHERE product_id = ?').all(productId);
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const kept = new Set();
  rawSkus.forEach((raw, index) => {
    let existing = null;
    if (raw.id !== undefined && raw.id !== null && raw.id !== '') {
      const id = intValue(raw.id, '规格', { min: 1 });
      existing = existingById.get(id) || null;
      if (!existing) throw errors.validation('规格不存在或不属于该商品');
    }
    const data = skuData(raw, existing);
    const sort = raw.sort === undefined ? index : data.sort;
    if (existing) {
      db.prepare(`
        UPDATE skus SET name = ?, sku_code = ?, price_cents = ?, market_price_cents = ?, stock = ?,
          stock_warn = ?, status = ?, sort = ? WHERE id = ?
      `).run(
        data.name, data.code || null, data.priceCents, data.marketPriceCents, data.stock,
        data.warn, data.status, sort, existing.id,
      );
      kept.add(existing.id);
      const delta = data.stock - existing.stock;
      if (delta) recordMovement(db, existing.id, delta, 'admin_adjust', data.stock, '商品编辑调整库存', ts);
    } else {
      const info = db.prepare(`
        INSERT INTO skus (product_id, name, sku_code, price_cents, market_price_cents, stock, stock_warn, status, sort)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(productId, data.name, data.code || null, data.priceCents, data.marketPriceCents, data.stock, data.warn, data.status, sort);
      const skuId = Number(info.lastInsertRowid);
      kept.add(skuId);
      if (data.stock) recordMovement(db, skuId, data.stock, 'initial_stock', data.stock, '后台新增规格', ts);
    }
  });
  for (const row of existingRows) {
    if (!kept.has(row.id)) {
      db.prepare("UPDATE skus SET status = 'off' WHERE id = ?").run(row.id);
    }
  }
}

function assertOnSku(db, productId, status) {
  if (status !== 'on') return;
  const count = db.prepare("SELECT COUNT(*) AS n FROM skus WHERE product_id = ? AND status = 'on'").get(productId).n;
  if (!count) throw errors.validation('上架商品至少需要一个启用中的规格');
}

function productInput(db, body, existing = null) {
  const name = body.name === undefined && existing
    ? existing.name
    : strValue(body.name, '商品名称', { min: 2, max: 100 });
  const categoryId = body.category_id === undefined && body.categoryId === undefined && existing
    ? existing.category_id
    : intValue(body.category_id ?? body.categoryId, '商品分类', { min: 1 });
  const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
  if (!category) throw errors.validation('商品分类不存在');
  const subtitle = body.subtitle === undefined && existing
    ? existing.subtitle
    : optionalStr(body.subtitle, '商品副标题', { max: 100 });
  const description = body.description === undefined && existing
    ? existing.description
    : optionalStr(body.description, '商品描述', { max: 3000 });
  const status = body.status === undefined
    ? (existing ? existing.status : 'on')
    : assertOneOf(body.status, ['on', 'off'], '商品状态');
  const featured = body.is_featured !== undefined
    ? boolInt(body.is_featured)
    : body.isFeatured !== undefined
      ? boolInt(body.isFeatured)
      : (existing ? existing.is_featured : 0);
  const sort = body.sort === undefined ? (existing ? existing.sort : 0) : intValue(body.sort, '商品排序', { min: 0, max: 99999 });
  const { cover, images } = imageFields(body, existing);
  return {
    name, categoryId, subtitle, description, status, featured, sort, cover, images,
  };
}

function productRow(db, id) {
  return db.prepare(`
    SELECT p.*, c.name AS category_name, c.slug AS category_slug
    FROM products p JOIN categories c ON c.id = p.category_id
    WHERE p.id = ?
  `).get(id);
}

function adminListProducts(db, query) {
  const { page, pageSize, limit, offset } = pagination(query);
  const where = [];
  const params = [];
  if (query.status && query.status !== 'all') {
    assertOneOf(query.status, ['on', 'off'], '商品状态');
    where.push('p.status = ?');
    params.push(query.status);
  }
  if (query.category) {
    const categoryId = Number(query.category);
    if (Number.isInteger(categoryId) && categoryId > 0) {
      where.push('p.category_id = ?');
      params.push(categoryId);
    } else {
      where.push('c.slug = ?');
      params.push(String(query.category));
    }
  }
  if (query.q) {
    const like = `%${escapeLike(String(query.q).trim())}%`;
    where.push(`(p.name LIKE ? ESCAPE '\\' OR p.subtitle LIKE ? ESCAPE '\\' OR p.slug LIKE ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM products p JOIN categories c ON c.id = p.category_id ${whereSql}`).get(...params).n;
  const rows = db.prepare(`
    SELECT p.*, c.name AS category_name, c.slug AS category_slug
    FROM products p JOIN categories c ON c.id = p.category_id
    ${whereSql}
    ORDER BY p.sort, p.id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return {
    items: rows.map((row) => productDto(db, row, { admin: true, withSkus: true })),
    total,
    page,
    pageSize,
  };
}

function listInventory(db, query) {
  const { page, pageSize, limit, offset } = pagination(query);
  const where = [];
  const params = [];
  if (query.low === '1' || query.low === 'true') {
    where.push("s.status = 'on' AND p.status = 'on' AND s.stock <= s.stock_warn");
  }
  if (query.q) {
    const like = `%${escapeLike(String(query.q).trim())}%`;
    where.push("(p.name LIKE ? ESCAPE '\\' OR s.name LIKE ? ESCAPE '\\' OR s.sku_code LIKE ? ESCAPE '\\')");
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`
    SELECT COUNT(*) AS n FROM skus s JOIN products p ON p.id = s.product_id ${whereSql}
  `).get(...params).n;
  const rows = db.prepare(`
    SELECT s.*, p.name AS product_name, p.cover_url, p.status AS product_status,
           p.id AS product_id, c.name AS category_name
    FROM skus s
    JOIN products p ON p.id = s.product_id
    JOIN categories c ON c.id = p.category_id
    ${whereSql}
    ORDER BY (s.stock <= s.stock_warn) DESC, s.stock ASC, p.sort, s.sort
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return {
    items: rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      coverUrl: row.cover_url,
      productStatus: row.product_status,
      categoryName: row.category_name,
      name: row.name,
      code: row.sku_code,
      priceCents: row.price_cents,
      stock: row.stock,
      stockWarn: row.stock_warn,
      status: row.status,
      low: row.stock <= row.stock_warn,
    })),
    total,
    page,
    pageSize,
  };
}

export function registerAdminCatalogRoutes(router) {
  router.get('/api/admin/products', ({ ctx, query }) => adminListProducts(ctx.db, query), { guard });

  router.get('/api/admin/products/:id', ({ ctx, params }) => {
    const id = intValue(params.id, '商品', { min: 1 });
    const row = productRow(ctx.db, id);
    if (!row) throw errors.notFound('商品不存在');
    return { product: productDto(ctx.db, row, { admin: true, withSkus: true }) };
  }, { guard });

  router.post('/api/admin/products', ({ ctx, body }) => {
    const data = productInput(ctx.db, body);
    const ts = nowIso();
    const result = withTransaction(ctx.db, () => {
      let slug = body.slug ? strValue(body.slug, '商品标识', { min: 2, max: 60 }) : '';
      if (slug && !/^[a-z0-9-]+$/.test(slug)) throw errors.validation('商品标识仅支持小写字母、数字与短横线');
      if (slug && ctx.db.prepare('SELECT id FROM products WHERE slug = ?').get(slug)) {
        throw errors.conflict('商品标识已存在');
      }
      if (!slug) slug = `p${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
      const info = ctx.db.prepare(`
        INSERT INTO products
          (category_id, slug, name, subtitle, description, cover_url, images, status, is_featured, sort, sales_count, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        data.categoryId, slug, data.name, data.subtitle, data.description, data.cover,
        JSON.stringify(data.images), data.status, data.featured, data.sort, ts, ts,
      );
      const productId = Number(info.lastInsertRowid);
      applySkus(ctx.db, productId, body.skus, ts);
      assertOnSku(ctx.db, productId, data.status);
      return productId;
    });
    return { product: productDto(ctx.db, productRow(ctx.db, result), { admin: true, withSkus: true }) };
  }, { guard });

  router.put('/api/admin/products/:id', ({ ctx, params, body }) => {
    const id = intValue(params.id, '商品', { min: 1 });
    const existing = productRow(ctx.db, id);
    if (!existing) throw errors.notFound('商品不存在');
    const data = productInput(ctx.db, body, existing);
    const ts = nowIso();
    withTransaction(ctx.db, () => {
      ctx.db.prepare(`
        UPDATE products SET category_id = ?, name = ?, subtitle = ?, description = ?, cover_url = ?,
          images = ?, status = ?, is_featured = ?, sort = ?, updated_at = ?
        WHERE id = ?
      `).run(
        data.categoryId, data.name, data.subtitle, data.description, data.cover,
        JSON.stringify(data.images), data.status, data.featured, data.sort, ts, id,
      );
      if (body.skus !== undefined) applySkus(ctx.db, id, body.skus, ts);
      assertOnSku(ctx.db, id, data.status);
    });
    return { product: productDto(ctx.db, productRow(ctx.db, id), { admin: true, withSkus: true }) };
  }, { guard });

  router.patch('/api/admin/products/:id/status', ({ ctx, params, body }) => {
    const id = intValue(params.id, '商品', { min: 1 });
    const status = assertOneOf(body.status, ['on', 'off'], '商品状态');
    const existing = ctx.db.prepare('SELECT id FROM products WHERE id = ?').get(id);
    if (!existing) throw errors.notFound('商品不存在');
    withTransaction(ctx.db, () => {
      assertOnSku(ctx.db, id, status);
      ctx.db.prepare('UPDATE products SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), id);
    });
    return { product: productDto(ctx.db, productRow(ctx.db, id), { admin: true, withSkus: true }) };
  }, { guard });

  router.post('/api/admin/products/:id/skus', ({ ctx, params, body }) => {
    const productId = intValue(params.id, '商品', { min: 1 });
    const product = productRow(ctx.db, productId);
    if (!product) throw errors.notFound('商品不存在');
    const data = skuData(body);
    const ts = nowIso();
    withTransaction(ctx.db, () => {
      const info = ctx.db.prepare(`
        INSERT INTO skus (product_id, name, sku_code, price_cents, market_price_cents, stock, stock_warn, status, sort)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(productId, data.name, data.code || null, data.priceCents, data.marketPriceCents, data.stock, data.warn, data.status, data.sort);
      const skuId = Number(info.lastInsertRowid);
      if (data.stock) recordMovement(ctx.db, skuId, data.stock, 'initial_stock', data.stock, '后台新增规格', ts);
      ctx.db.prepare('UPDATE products SET updated_at = ? WHERE id = ?').run(ts, productId);
    });
    return { product: productDto(ctx.db, productRow(ctx.db, productId), { admin: true, withSkus: true }) };
  }, { guard });

  router.put('/api/admin/skus/:id', ({ ctx, params, body }) => {
    const id = intValue(params.id, '规格', { min: 1 });
    const existing = ctx.db.prepare('SELECT * FROM skus WHERE id = ?').get(id);
    if (!existing) throw errors.notFound('规格不存在');
    const data = skuData(body, existing);
    const ts = nowIso();
    withTransaction(ctx.db, () => {
      ctx.db.prepare(`
        UPDATE skus SET name = ?, sku_code = ?, price_cents = ?, market_price_cents = ?, stock = ?,
          stock_warn = ?, status = ?, sort = ? WHERE id = ?
      `).run(
        data.name, data.code || null, data.priceCents, data.marketPriceCents, data.stock,
        data.warn, data.status, data.sort, id,
      );
      const delta = data.stock - existing.stock;
      if (delta) recordMovement(ctx.db, id, delta, 'admin_adjust', data.stock, '后台编辑规格调整库存', ts);
      const product = ctx.db.prepare('SELECT status FROM products WHERE id = ?').get(existing.product_id);
      if (product?.status === 'on' && data.status === 'off') assertOnSku(ctx.db, existing.product_id, 'on');
      ctx.db.prepare('UPDATE products SET updated_at = ? WHERE id = ?').run(ts, existing.product_id);
    });
    return { product: productDto(ctx.db, productRow(ctx.db, existing.product_id), { admin: true, withSkus: true }) };
  }, { guard });

  router.patch('/api/admin/skus/:id/stock', ({ ctx, params, body }) => {
    const id = intValue(params.id, '规格', { min: 1 });
    const existing = ctx.db.prepare('SELECT * FROM skus WHERE id = ?').get(id);
    if (!existing) throw errors.notFound('规格不存在');
    const stock = intValue(body.stock, '库存', { min: 0, max: 999999 });
    const note = optionalStr(body.note, '调整说明', { max: 100 }) || '后台快速调整库存';
    const ts = nowIso();
    withTransaction(ctx.db, () => {
      ctx.db.prepare('UPDATE skus SET stock = ? WHERE id = ?').run(stock, id);
      recordMovement(ctx.db, id, stock - existing.stock, 'admin_adjust', stock, note, ts);
      ctx.db.prepare('UPDATE products SET updated_at = ? WHERE id = ?').run(ts, existing.product_id);
    });
    return { product: productDto(ctx.db, productRow(ctx.db, existing.product_id), { admin: true, withSkus: true }) };
  }, { guard });

  router.get('/api/admin/inventory', ({ ctx, query }) => listInventory(ctx.db, query), { guard });

  router.get('/api/admin/stock-movements', ({ ctx, query }) => {
    const { page, pageSize, limit, offset } = pagination(query);
    const where = [];
    const params = [];
    if (query.sku_id) {
      where.push('m.sku_id = ?');
      params.push(intValue(query.sku_id, '规格', { min: 1 }));
    }
    if (query.product_id) {
      where.push('s.product_id = ?');
      params.push(intValue(query.product_id, '商品', { min: 1 }));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = ctx.db.prepare(`
      SELECT COUNT(*) AS n FROM stock_movements m JOIN skus s ON s.id = m.sku_id ${whereSql}
    `).get(...params).n;
    const rows = ctx.db.prepare(`
      SELECT m.*, s.name AS sku_name, s.product_id, p.name AS product_name
      FROM stock_movements m
      JOIN skus s ON s.id = m.sku_id
      JOIN products p ON p.id = s.product_id
      ${whereSql}
      ORDER BY m.created_at DESC, m.id DESC LIMIT ? OFFSET ?
    `).all(...params, limit, offset);
    return {
      items: rows.map((row) => ({
        id: row.id,
        skuId: row.sku_id,
        skuName: row.sku_name,
        productId: row.product_id,
        productName: row.product_name,
        orderId: row.order_id,
        delta: row.delta,
        reason: row.reason,
        balanceAfter: row.balance_after,
        note: row.note,
        createdAt: row.created_at,
      })),
      total,
      page,
      pageSize,
    };
  }, { guard });

  router.get('/api/admin/banners', ({ ctx }) => ({ items: listBanners(ctx.db) }), { guard });

  router.post('/api/admin/banners', ({ ctx, body }) => {
    const data = bannerInput(ctx.db, body);
    const ts = nowIso();
    ctx.db.prepare(`
      INSERT INTO banners (title, subtitle, image_url, link_type, link_value, sort, enabled, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(data.title, data.subtitle, data.imageUrl, data.linkType, data.linkValue, data.sort, data.enabled, ts, ts);
    return { items: listBanners(ctx.db) };
  }, { guard });

  router.put('/api/admin/banners/:id', ({ ctx, params, body }) => {
    const id = intValue(params.id, '横幅', { min: 1 });
    const existing = ctx.db.prepare('SELECT * FROM banners WHERE id = ?').get(id);
    if (!existing) throw errors.notFound('横幅不存在');
    const data = bannerInput(ctx.db, body, existing);
    ctx.db.prepare(`
      UPDATE banners SET title = ?, subtitle = ?, image_url = ?, link_type = ?, link_value = ?,
        sort = ?, enabled = ?, updated_at = ? WHERE id = ?
    `).run(data.title, data.subtitle, data.imageUrl, data.linkType, data.linkValue, data.sort, data.enabled, nowIso(), id);
    return { items: listBanners(ctx.db) };
  }, { guard });

  router.delete('/api/admin/banners/:id', ({ ctx, params }) => {
    const id = intValue(params.id, '横幅', { min: 1 });
    ctx.db.prepare('DELETE FROM banners WHERE id = ?').run(id);
    return { items: listBanners(ctx.db) };
  }, { guard });

  router.get('/api/admin/assets', ({ ctx }) => listAssets(ctx), { guard });
}

function listBanners(db) {
  return db.prepare('SELECT * FROM banners ORDER BY sort, id').all().map((row) => ({
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    imageUrl: row.image_url,
    linkType: row.link_type,
    linkValue: row.link_value,
    sort: row.sort,
    enabled: !!row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

function bannerInput(db, body, existing = null) {
  const title = body.title === undefined && existing ? existing.title : strValue(body.title, '横幅标题', { min: 1, max: 40 });
  const subtitle = body.subtitle === undefined && existing ? existing.subtitle : optionalStr(body.subtitle, '副标题', { max: 80 });
  const imageVal = body.image_url ?? body.imageUrl ?? existing?.image_url;
  const imageUrl = imageValue(imageVal, '横幅图片');
  const linkType = body.link_type !== undefined
    ? assertOneOf(body.link_type, ['none', 'product', 'inquiry', 'category'], '链接类型')
    : body.linkType !== undefined
      ? assertOneOf(body.linkType, ['none', 'product', 'inquiry', 'category'], '链接类型')
      : (existing ? existing.link_type : 'none');
  let linkValue = body.link_value ?? body.linkValue ?? (existing ? existing.link_value : null);
  if (linkType === 'product') {
    const id = intValue(linkValue, '关联商品', { min: 1 });
    if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) throw errors.validation('关联商品不存在');
    linkValue = String(id);
  } else if (linkType === 'category') {
    // 0 = 全部分类（跳转分类页且不筛选）
    const id = intValue(linkValue, '关联分类', { min: 0 });
    if (id > 0 && !db.prepare('SELECT id FROM categories WHERE id = ?').get(id)) {
      throw errors.validation('关联分类不存在');
    }
    linkValue = String(id);
  } else {
    linkValue = null;
  }
  const sort = body.sort === undefined ? (existing ? existing.sort : 0) : intValue(body.sort, '排序', { min: 0, max: 9999 });
  const enabled = body.enabled === undefined ? (existing ? existing.enabled : 1) : boolInt(body.enabled);
  return { title, subtitle, imageUrl, linkType, linkValue, sort, enabled };
}

function listAssets(ctx) {
  const root = path.join(ctx.publicDir, 'images');
  const read = (sub) => {
    const dir = path.join(root, sub);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((name) => /\.(png|jpe?g|webp|svg)$/i.test(name))
      .sort()
      .map((name) => `/static/images/${sub}/${name}`);
  };
  return {
    products: read('products'),
    categories: read('categories'),
    banners: read('banners'),
    other: ['/static/images/logo.png', '/static/images/placeholder.jpg'],
  };
}

import { imagesFromDb } from './util.js';

export function categoryDto(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    iconUrl: row.icon_url,
    sort: row.sort,
    productCount: row.product_count === undefined ? undefined : Number(row.product_count),
  };
}

export function skuDto(row, { admin = false } = {}) {
  const dto = {
    id: row.id,
    name: row.name,
    code: row.sku_code,
    priceCents: row.price_cents,
    marketPriceCents: row.market_price_cents,
    stock: row.stock,
    status: row.status,
    sort: row.sort,
  };
  if (admin) dto.stockWarn = row.stock_warn;
  return dto;
}

export function productDto(db, row, { admin = false, withSkus = true } = {}) {
  let categoryName = row.category_name;
  let categorySlug = row.category_slug;
  if (!categoryName) {
    const category = db.prepare('SELECT id, name, slug FROM categories WHERE id = ?').get(row.category_id);
    categoryName = category ? category.name : '';
    categorySlug = category ? category.slug : '';
  }
  const skus = db.prepare(`
    SELECT * FROM skus WHERE product_id = ? ${admin ? '' : "AND status = 'on'"}
    ORDER BY sort, id
  `).all(row.id).map((sku) => skuDto(sku, { admin }));
  const onSkus = skus.filter((sku) => sku.status === 'on');
  const priceSource = onSkus.length ? onSkus : skus;
  const priceCents = priceSource.length ? Math.min(...priceSource.map((sku) => sku.priceCents)) : 0;
  const maxPriceCents = priceSource.length ? Math.max(...priceSource.map((sku) => sku.priceCents)) : priceCents;
  const totalStock = onSkus.reduce((sum, sku) => sum + sku.stock, 0);
  const available = row.status === 'on' && onSkus.some((sku) => sku.stock > 0);
  const dto = {
    id: row.id,
    slug: row.slug,
    categoryId: row.category_id,
    category: { id: row.category_id, name: categoryName, slug: categorySlug },
    name: row.name,
    subtitle: row.subtitle,
    description: row.description,
    coverUrl: row.cover_url,
    images: imagesFromDb(row.images),
    status: row.status,
    isFeatured: !!row.is_featured,
    sort: row.sort,
    salesCount: row.sales_count,
    priceCents,
    maxPriceCents,
    totalStock,
    available,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (withSkus) dto.skus = skus;
  return dto;
}

export function addressDto(row) {
  return {
    id: row.id,
    receiver: row.receiver,
    phone: row.phone,
    province: row.province,
    city: row.city,
    district: row.district,
    detail: row.detail,
    isDefault: !!row.is_default,
    full: `${row.province}${row.city}${row.district}${row.detail}`,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function userBrief(user) {
  return {
    id: user.id,
    nickname: user.nickname,
    phone: user.phone,
    source: user.source,
  };
}

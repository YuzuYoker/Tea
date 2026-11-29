import { errors, nowIso, pagination, escapeLike, intValue, boolInt } from '../util.js';
import { categoryDto, productDto } from '../presenters.js';
import {
  FREE_SHIPPING_THRESHOLD_CENTS,
  FREIGHT_CENTS,
  SHIPPING_COMPANIES,
} from '../services/orders.js';

export function registerCatalogRoutes(router) {
  router.get('/api/health', () => ({
    status: 'ok',
    service: '茶韵山林 API',
    time: nowIso(),
  }));

  router.get('/api/config', () => ({
    brand: '茶韵山林',
    slogan: '客来茶当酒，韵满山林古树茶',
    supportPhone: '0871-6888 6688',
    freeShippingThresholdCents: FREE_SHIPPING_THRESHOLD_CENTS,
    freightCents: FREIGHT_CENTS,
    freightRule: `满 ¥${(FREE_SHIPPING_THRESHOLD_CENTS / 100).toFixed(0)} 包邮，未满收取 ¥${(FREIGHT_CENTS / 100).toFixed(0)} 运费`,
    paymentNotice: '当前为演示支付：仅将订单标记为已支付，不调用微信支付，不产生任何真实扣款。',
  }));

  router.get('/api/categories', ({ ctx }) => {
    const rows = ctx.db.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status = 'on') AS product_count
      FROM categories c
      WHERE c.is_active = 1
      ORDER BY c.sort, c.id
    `).all();
    return { items: rows.map(categoryDto) };
  });

  router.get('/api/products', ({ ctx, query }) => {
    const { page, pageSize, limit, offset } = pagination(query);
    const where = ["p.status = 'on'"];
    const params = [];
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
    if (query.featured !== undefined && query.featured !== '') {
      where.push('p.is_featured = ?');
      params.push(boolInt(query.featured));
    }
    if (query.q) {
      const like = `%${escapeLike(String(query.q).trim())}%`;
      where.push(`(p.name LIKE ? ESCAPE '\\' OR p.subtitle LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')`);
      params.push(like, like, like);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const sortMap = {
      featured: 'p.is_featured DESC, p.sort ASC, p.id DESC',
      sales: 'p.sales_count DESC, p.sort ASC, p.id DESC',
      price_asc: "(SELECT MIN(price_cents) FROM skus s WHERE s.product_id = p.id AND s.status = 'on') ASC, p.sort ASC",
      price_desc: "(SELECT MAX(price_cents) FROM skus s WHERE s.product_id = p.id AND s.status = 'on') DESC, p.sort ASC",
      newest: 'p.created_at DESC, p.id DESC',
      default: 'p.sort ASC, p.id DESC',
    };
    const orderBy = sortMap[query.sort] || sortMap.default;
    const total = ctx.db.prepare(`
      SELECT COUNT(*) AS n FROM products p JOIN categories c ON c.id = p.category_id ${whereSql}
    `).get(...params).n;
    const rows = ctx.db.prepare(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p JOIN categories c ON c.id = p.category_id
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);
    return {
      items: rows.map((row) => productDto(ctx.db, row, { withSkus: false })),
      total,
      page,
      pageSize,
    };
  });

  router.get('/api/products/:id', ({ ctx, params }) => {
    const id = intValue(params.id, '商品', { min: 1 });
    const row = ctx.db.prepare(`
      SELECT p.*, c.name AS category_name, c.slug AS category_slug
      FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.id = ? AND p.status = 'on'
    `).get(id);
    if (!row) throw errors.notFound('商品不存在或已下架');
    return { product: productDto(ctx.db, row, { withSkus: true }) };
  });

  router.get('/api/banners', ({ ctx }) => {
    const rows = ctx.db.prepare('SELECT * FROM banners WHERE enabled = 1 ORDER BY sort, id').all();
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        subtitle: row.subtitle,
        imageUrl: row.image_url,
        linkType: row.link_type,
        linkValue: row.link_value,
      })),
    };
  });

  router.get('/api/shipping-companies', () => ({ items: SHIPPING_COMPANIES }));
}

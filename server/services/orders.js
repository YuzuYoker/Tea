import {
  errors,
  nowIso,
  orderNo,
  intValue,
  optionalStr,
  strValue,
  assertOneOf,
  pagination,
  escapeLike,
} from '../util.js';
import { withTransaction } from '../tx.js';

export const FREE_SHIPPING_THRESHOLD_CENTS = 29900;
export const FREIGHT_CENTS = 1200;
export const MAX_QTY = 99;

export const SHIPPING_COMPANIES = [
  { code: 'SF', name: '顺丰速运' },
  { code: 'JD', name: '京东物流' },
  { code: 'ZTO', name: '中通快递' },
  { code: 'YTO', name: '圆通速递' },
  { code: 'YUNDA', name: '韵达快递' },
  { code: 'EMS', name: '邮政EMS' },
];

export const ORDER_STATUSES = ['pending_payment', 'pending_shipment', 'shipped', 'completed', 'cancelled'];
export const AFTERSALE_STATUSES = ['pending', 'processing', 'resolved', 'rejected'];
export const AFTERSALE_TYPES = ['refund', 'return', 'exchange', 'other'];

export function shippingCompany(codeOrName) {
  return SHIPPING_COMPANIES.find((item) => item.code === codeOrName || item.name === codeOrName) || null;
}

function rowToLine(row, qty) {
  const available = row.product_status === 'on' && row.sku_status === 'on' && row.stock >= qty;
  let reason = null;
  if (row.product_status !== 'on') reason = '商品已下架';
  else if (row.sku_status !== 'on') reason = '规格已停用';
  else if (row.stock < qty) reason = `库存仅剩 ${row.stock} 件`;
  return {
    cartId: row.cart_id ?? null,
    skuId: row.sku_id,
    productId: row.product_id,
    productName: row.product_name,
    skuName: row.sku_name,
    priceCents: row.price_cents,
    qty,
    stock: row.stock,
    imageUrl: row.cover_url || '',
    available,
    reason,
    subtotalCents: row.price_cents * qty,
  };
}

function resolveSelector(db, userId, input) {
  const source = input.source === 'cart' ? 'cart' : 'buy_now';
  if (source === 'cart') {
    const raw = Array.isArray(input.cart_item_ids) ? input.cart_item_ids : [];
    const ids = [...new Set(raw.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0))];
    if (!ids.length) throw errors.validation('请选择要结算的商品');
    if (ids.length > 30) throw errors.validation('单次结算商品过多');
    const placeholders = ids.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT c.id AS cart_id, c.qty,
             s.id AS sku_id, s.name AS sku_name, s.price_cents, s.stock,
             s.status AS sku_status, s.product_id,
             p.name AS product_name, p.cover_url, p.status AS product_status
      FROM carts c
      JOIN skus s ON s.id = c.sku_id
      JOIN products p ON p.id = s.product_id
      WHERE c.user_id = ? AND c.id IN (${placeholders})
    `).all(userId, ...ids);
    if (rows.length !== ids.length) throw errors.validation('部分购物车商品已失效，请刷新购物车');
    const byId = new Map(rows.map((row) => [row.cart_id, row]));
    return { source, lines: ids.map((id) => rowToLine(byId.get(id), byId.get(id).qty)) };
  }

  const items = Array.isArray(input.items) ? input.items : [];
  if (!items.length) throw errors.validation('请选择商品');
  if (items.length > 30) throw errors.validation('单次结算商品过多');
  const merged = new Map();
  for (const item of items) {
    const skuId = intValue(item.sku_id, '商品规格', { min: 1 });
    const qty = intValue(item.qty, '购买数量', { min: 1, max: MAX_QTY });
    const previous = merged.get(skuId);
    if (previous) {
      previous.qty += qty;
      if (previous.qty > MAX_QTY) throw errors.validation(`单个规格最多购买 ${MAX_QTY} 件`);
    } else {
      merged.set(skuId, { skuId, qty });
    }
  }
  const ids = [...merged.keys()];
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT s.id AS sku_id, s.name AS sku_name, s.price_cents, s.stock,
           s.status AS sku_status, s.product_id,
           p.name AS product_name, p.cover_url, p.status AS product_status
    FROM skus s
    JOIN products p ON p.id = s.product_id
    WHERE s.id IN (${placeholders})
  `).all(...ids);
  const byId = new Map(rows.map((row) => [row.sku_id, row]));
  const lines = ids.map((id) => {
    const row = byId.get(id);
    if (!row) throw errors.notFound('商品规格不存在');
    return rowToLine(row, merged.get(id).qty);
  });
  return { source, lines };
}

function totalsOf(lines) {
  const subtotalCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0);
  const freightCents = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FREIGHT_CENTS;
  return { subtotalCents, freightCents, totalCents: subtotalCents + freightCents };
}

export function previewOrder(db, userId, input) {
  const { source, lines } = resolveSelector(db, userId, input);
  const totals = totalsOf(lines);
  return {
    source,
    items: lines,
    itemCount: lines.reduce((sum, line) => sum + line.qty, 0),
    ...totals,
    canSubmit: lines.length > 0 && lines.every((line) => line.available),
    freeShippingThresholdCents: FREE_SHIPPING_THRESHOLD_CENTS,
    freightRule: `满 ¥${(FREE_SHIPPING_THRESHOLD_CENTS / 100).toFixed(0)} 包邮，未满收取 ¥${(FREIGHT_CENTS / 100).toFixed(0)} 运费`,
  };
}

function findOrderByToken(db, userId, token) {
  return db.prepare('SELECT * FROM orders WHERE user_id = ? AND client_token = ?').get(userId, token) || null;
}

function itemsForOrder(db, orderId, limit = 100) {
  return db.prepare(`
    SELECT id, product_id, sku_id, product_name, sku_name, image_url,
           unit_price_cents, qty, subtotal_cents
    FROM order_items WHERE order_id = ? ORDER BY id LIMIT ?
  `).all(orderId, limit).map((row) => ({
    id: row.id,
    productId: row.product_id,
    skuId: row.sku_id,
    productName: row.product_name,
    skuName: row.sku_name,
    imageUrl: row.image_url,
    unitPriceCents: row.unit_price_cents,
    qty: row.qty,
    subtotalCents: row.subtotal_cents,
  }));
}

function shipmentForOrder(db, orderId) {
  const row = db.prepare('SELECT * FROM shipments WHERE order_id = ?').get(orderId);
  if (!row) return null;
  return {
    id: row.id,
    company: row.company,
    companyCode: row.company_code,
    trackingNo: row.tracking_no,
    note: row.note,
    createdAt: row.created_at,
  };
}

function aftersaleForOrder(db, orderId) {
  const row = db.prepare('SELECT * FROM after_sales WHERE order_id = ?').get(orderId);
  if (!row) return null;
  return {
    id: row.id,
    orderId: row.order_id,
    type: row.type,
    reason: row.reason,
    description: row.description,
    status: row.status,
    merchantReply: row.merchant_reply,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    handledAt: row.handled_at,
  };
}

function timelineOf(order, shipment) {
  const events = [{ key: 'created', label: '提交订单', at: order.created_at }];
  if (order.paid_at) {
    events.push({
      key: 'paid',
      label: order.payment_mode === 'demo' ? '演示支付成功（模拟）' : '支付成功',
      at: order.paid_at,
    });
  }
  if (order.shipped_at) {
    events.push({
      key: 'shipped',
      label: '商家已发货',
      at: order.shipped_at,
      detail: shipment ? `${shipment.company} ${shipment.tracking_no}` : '',
    });
  }
  if (order.completed_at) events.push({ key: 'completed', label: '已确认收货', at: order.completed_at });
  if (order.cancelled_at) events.push({ key: 'cancelled', label: '订单已取消', at: order.cancelled_at });
  return events.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

function userForOrder(db, userId) {
  const row = db.prepare('SELECT id, nickname, phone, source, tags FROM users WHERE id = ?').get(userId);
  if (!row) return null;
  let tags = [];
  try {
    tags = JSON.parse(row.tags || '[]');
  } catch {
    tags = [];
  }
  return { id: row.id, nickname: row.nickname, phone: row.phone, source: row.source, tags };
}

export function getOrderDetail(db, orderId, { userId = null, admin = false } = {}) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order || (userId !== null && order.user_id !== userId)) throw errors.notFound('订单不存在');
  const shipment = shipmentForOrder(db, order.id);
  const items = itemsForOrder(db, order.id, 200);
  const detail = {
    id: order.id,
    orderNo: order.order_no,
    userId: order.user_id,
    status: order.status,
    paymentStatus: order.payment_status,
    paymentMode: order.payment_mode,
    subtotalCents: order.subtotal_cents,
    freightCents: order.freight_cents,
    totalCents: order.total_cents,
    itemCount: items.reduce((sum, item) => sum + item.qty, 0),
    receiver: order.receiver,
    phone: order.phone,
    address: {
      province: order.province,
      city: order.city,
      district: order.district,
      detail: order.detail,
      full: `${order.province}${order.city}${order.district}${order.detail}`,
    },
    remark: order.remark,
    createdAt: order.created_at,
    paidAt: order.paid_at,
    shippedAt: order.shipped_at,
    completedAt: order.completed_at,
    cancelledAt: order.cancelled_at,
    cancelReason: order.cancel_reason,
    items,
    shipment,
    aftersale: aftersaleForOrder(db, order.id),
    timeline: timelineOf(order, shipment),
  };
  if (admin) detail.user = userForOrder(db, order.user_id);
  return detail;
}

function listQueryParts({ q, status, paymentMode, userId }) {
  const where = [];
  const params = [];
  if (userId !== undefined) {
    where.push('o.user_id = ?');
    params.push(userId);
  }
  if (status && status !== 'all') {
    assertOneOf(status, ORDER_STATUSES, '订单状态');
    where.push('o.status = ?');
    params.push(status);
  }
  if (paymentMode && paymentMode !== 'all') {
    assertOneOf(paymentMode, ['demo', 'wechat'], '支付方式');
    where.push('o.payment_mode = ?');
    params.push(paymentMode);
  }
  if (q) {
    const like = `%${escapeLike(String(q).trim())}%`;
    where.push(`(o.order_no LIKE ? ESCAPE '\\' OR o.receiver LIKE ? ESCAPE '\\' OR o.phone LIKE ? ESCAPE '\\' OR u.nickname LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')`);
    params.push(like, like, like, like, like);
  }
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

function orderSummaryRow(db, row) {
  const items = db.prepare(`
    SELECT product_name, sku_name, image_url, qty, unit_price_cents
    FROM order_items WHERE order_id = ? ORDER BY id LIMIT 3
  `).all(row.id).map((item) => ({
    productName: item.product_name,
    skuName: item.sku_name,
    imageUrl: item.image_url,
    qty: item.qty,
    unitPriceCents: item.unit_price_cents,
  }));
  const aggregate = db.prepare('SELECT COUNT(*) AS lines, COALESCE(SUM(qty),0) AS qty FROM order_items WHERE order_id = ?').get(row.id);
  const aftersale = db.prepare('SELECT status FROM after_sales WHERE order_id = ?').get(row.id);
  return {
    id: row.id,
    orderNo: row.order_no,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMode: row.payment_mode,
    totalCents: row.total_cents,
    itemCount: Number(aggregate.qty || 0),
    itemLines: Number(aggregate.lines || 0),
    createdAt: row.created_at,
    paidAt: row.paid_at,
    shippedAt: row.shipped_at,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
    aftersaleStatus: aftersale ? aftersale.status : null,
    items,
  };
}

export function listUserOrders(db, userId, query = {}) {
  const { page, pageSize, limit, offset } = pagination(query);
  const status = query.status || 'all';
  const { whereSql, params } = listQueryParts({ userId, status });
  const total = db.prepare(`SELECT COUNT(*) AS n FROM orders o LEFT JOIN users u ON u.id = o.user_id ${whereSql}`).get(...params).n;
  const rows = db.prepare(`
    SELECT o.* FROM orders o LEFT JOIN users u ON u.id = o.user_id
    ${whereSql} ORDER BY o.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return { items: rows.map((row) => orderSummaryRow(db, row)), total, page, pageSize };
}

export function orderSummary(db, userId) {
  const counts = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  for (const row of db.prepare('SELECT status, COUNT(*) AS n FROM orders WHERE user_id = ? GROUP BY status').all(userId)) {
    counts[row.status] = Number(row.n);
  }
  const cartRow = db.prepare('SELECT COALESCE(SUM(qty),0) AS n FROM carts WHERE user_id = ?').get(userId);
  return { counts, cartCount: Number(cartRow.n || 0) };
}

export function createOrder(db, userId, input) {
  const clientToken = strValue(input.client_token, '提交标识', { min: 8, max: 120 });
  const existing = findOrderByToken(db, userId, clientToken);
  if (existing) {
    return { order: getOrderDetail(db, existing.id, { userId }), idempotent: true };
  }
  const addressId = intValue(input.address_id, '收货地址', { min: 1 });
  const address = db.prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?').get(addressId, userId);
  if (!address) throw errors.validation('请选择有效的收货地址');
  const remark = optionalStr(input.remark, '订单备注', { max: 200 });

  try {
    return withTransaction(db, () => {
      const duplicate = findOrderByToken(db, userId, clientToken);
      if (duplicate) {
        return { order: getOrderDetail(db, duplicate.id, { userId }), idempotent: true };
      }
      const { source, lines } = resolveSelector(db, userId, input);
      const blocked = lines.find((line) => !line.available);
      if (blocked) {
        const message = `「${blocked.productName} · ${blocked.skuName}」${blocked.reason}`;
        if (String(blocked.reason).includes('库存')) throw errors.outOfStock(message);
        throw errors.conflict(message, 'PRODUCT_UNAVAILABLE');
      }
      const totals = totalsOf(lines);
      const ts = nowIso();
      let orderId = null;
      let orderNoValue = '';
      for (let attempt = 0; attempt < 3 && !orderId; attempt += 1) {
        try {
          orderNoValue = orderNo();
          const info = db.prepare(`
            INSERT INTO orders
              (order_no, user_id, status, payment_status, payment_mode, subtotal_cents, freight_cents,
               total_cents, receiver, phone, province, city, district, detail, remark, client_token, created_at)
            VALUES (?, ?, 'pending_payment', 'unpaid', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            orderNoValue, userId, totals.subtotalCents, totals.freightCents, totals.totalCents,
            address.receiver, address.phone, address.province, address.city, address.district,
            address.detail, remark, clientToken, ts,
          );
          orderId = Number(info.lastInsertRowid);
        } catch (err) {
          if (!String(err.message).includes('orders.order_no')) throw err;
        }
      }
      if (!orderId) throw errors.conflict('订单号生成失败，请重试', 'ORDER_NO_COLLISION');

      for (const line of lines) {
        const updated = db.prepare(`
          UPDATE skus SET stock = stock - ?
          WHERE id = ? AND stock >= ? AND status = 'on'
        `).run(line.qty, line.skuId, line.qty);
        if (updated.changes !== 1) {
          throw errors.outOfStock(`「${line.productName} · ${line.skuName}」库存不足，请返回刷新后重试`);
        }
        const balance = db.prepare('SELECT stock FROM skus WHERE id = ?').get(line.skuId).stock;
        db.prepare(`
          INSERT INTO stock_movements (sku_id, order_id, delta, reason, balance_after, note, created_at)
          VALUES (?, ?, ?, 'order_created', ?, ?, ?)
        `).run(line.skuId, orderId, -line.qty, balance, `订单 ${orderNoValue}`, ts);
        db.prepare(`
          INSERT INTO order_items
            (order_id, product_id, sku_id, product_name, sku_name, image_url, unit_price_cents, qty, subtotal_cents)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          orderId, line.productId, line.skuId, line.productName, line.skuName,
          line.imageUrl, line.priceCents, line.qty, line.subtotalCents,
        );
      }

      if (source === 'cart') {
        const cartIds = lines.map((line) => line.cartId).filter(Boolean);
        if (cartIds.length) {
          const placeholders = cartIds.map(() => '?').join(',');
          db.prepare(`DELETE FROM carts WHERE user_id = ? AND id IN (${placeholders})`).run(userId, ...cartIds);
        }
      }

      return { order: getOrderDetail(db, orderId, { userId }), idempotent: false };
    });
  } catch (err) {
    const duplicate = findOrderByToken(db, userId, clientToken);
    if (duplicate) return { order: getOrderDetail(db, duplicate.id, { userId }), idempotent: true };
    throw err;
  }
}

export function payOrder(db, userId, orderId, input = {}) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order || order.user_id !== userId) throw errors.notFound('订单不存在');
  const mode = input.mode || 'demo';
  if (mode !== 'demo') throw errors.validation('当前仅支持演示支付');
  if (order.status !== 'pending_payment' || order.payment_status !== 'unpaid') {
    throw errors.invalidState('该订单当前不可支付');
  }
  withTransaction(db, () => {
    const ts = nowIso();
    const updated = db.prepare(`
      UPDATE orders SET status = 'pending_shipment', payment_status = 'paid', payment_mode = 'demo', paid_at = ?
      WHERE id = ? AND user_id = ? AND status = 'pending_payment' AND payment_status = 'unpaid'
    `).run(ts, orderId, userId);
    if (updated.changes !== 1) throw errors.invalidState('该订单当前不可支付');
    for (const item of db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(orderId)) {
      if (item.product_id) {
        db.prepare('UPDATE products SET sales_count = sales_count + ? WHERE id = ?').run(item.qty, item.product_id);
      }
    }
  });
  return getOrderDetail(db, orderId, { userId });
}

export function cancelOrder(db, userId, orderId, input = {}) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order || order.user_id !== userId) throw errors.notFound('订单不存在');
  if (order.status !== 'pending_payment') throw errors.invalidState('仅待付款订单可以取消');
  const reason = optionalStr(input.reason, '取消原因', { max: 100 }) || '用户主动取消';
  withTransaction(db, () => {
    const ts = nowIso();
    const updated = db.prepare(`
      UPDATE orders SET status = 'cancelled', cancelled_at = ?, cancel_reason = ?
      WHERE id = ? AND user_id = ? AND status = 'pending_payment'
    `).run(ts, reason, orderId, userId);
    if (updated.changes !== 1) throw errors.invalidState('订单状态已变化，请刷新');
    for (const item of db.prepare('SELECT sku_id, qty FROM order_items WHERE order_id = ?').all(orderId)) {
      if (!item.sku_id) continue;
      db.prepare('UPDATE skus SET stock = stock + ? WHERE id = ?').run(item.qty, item.sku_id);
      const balance = db.prepare('SELECT stock FROM skus WHERE id = ?').get(item.sku_id).stock;
      db.prepare(`
        INSERT INTO stock_movements (sku_id, order_id, delta, reason, balance_after, note, created_at)
        VALUES (?, ?, ?, 'order_cancelled', ?, ?, ?)
      `).run(item.sku_id, orderId, item.qty, balance, '取消待付款订单，释放库存', ts);
    }
  });
  return getOrderDetail(db, orderId, { userId });
}

export function confirmOrder(db, userId, orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order || order.user_id !== userId) throw errors.notFound('订单不存在');
  if (order.status !== 'shipped') throw errors.invalidState('仅已发货订单可以确认收货');
  const updated = db.prepare(`
    UPDATE orders SET status = 'completed', completed_at = ?
    WHERE id = ? AND user_id = ? AND status = 'shipped'
  `).run(nowIso(), orderId, userId);
  if (updated.changes !== 1) throw errors.invalidState('订单状态已变化，请刷新');
  return getOrderDetail(db, orderId, { userId });
}

export function shipOrder(db, orderId, input) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) throw errors.notFound('订单不存在');
  if (order.status !== 'pending_shipment' || order.payment_status !== 'paid') {
    throw errors.invalidState('仅已付款待发货订单可以登记发货');
  }
  const code = input.company_code || input.companyCode || '';
  const company = shippingCompany(code) || shippingCompany(input.company || '');
  if (!company) throw errors.validation('请选择有效的物流公司');
  const trackingNo = strValue(input.tracking_no || input.trackingNo, '运单号', { min: 6, max: 40 });
  if (!/^[A-Za-z0-9-]{6,40}$/.test(trackingNo)) throw errors.validation('运单号格式不正确');
  const note = optionalStr(input.note, '物流备注', { max: 200 });
  withTransaction(db, () => {
    const ts = nowIso();
    const updated = db.prepare(`
      UPDATE orders SET status = 'shipped', shipped_at = ?
      WHERE id = ? AND status = 'pending_shipment' AND payment_status = 'paid'
    `).run(ts, orderId);
    if (updated.changes !== 1) throw errors.invalidState('订单状态已变化，请刷新');
    db.prepare(`
      INSERT INTO shipments (order_id, company, company_code, tracking_no, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(orderId, company.name, company.code, trackingNo, note, ts);
  });
  return getOrderDetail(db, orderId, { admin: true });
}

export function createAftersale(db, userId, orderId, input) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order || order.user_id !== userId) throw errors.notFound('订单不存在');
  if (order.payment_status !== 'paid' || !['pending_shipment', 'shipped', 'completed'].includes(order.status)) {
    throw errors.invalidState('仅已付款订单可以申请售后');
  }
  if (db.prepare('SELECT id FROM after_sales WHERE order_id = ?').get(orderId)) {
    throw errors.conflict('该订单已提交过售后，请查看商家反馈');
  }
  const type = assertOneOf(input.type, AFTERSALE_TYPES, '售后类型');
  const reason = strValue(input.reason, '售后原因', { min: 2, max: 100 });
  const description = optionalStr(input.description, '问题描述', { max: 500 });
  const ts = nowIso();
  try {
    db.prepare(`
      INSERT INTO after_sales (order_id, user_id, type, reason, description, status, merchant_reply, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', '', ?, ?)
    `).run(orderId, userId, type, reason, description, ts, ts);
  } catch (err) {
    if (String(err.message).includes('after_sales.order_id')) {
      throw errors.conflict('该订单已提交过售后，请查看商家反馈');
    }
    throw err;
  }
  return getOrderDetail(db, orderId, { userId });
}

export function getAftersale(db, aftersaleId) {
  const row = db.prepare(`
    SELECT a.*, o.order_no, o.total_cents, o.status AS order_status, o.user_id AS order_user_id
    FROM after_sales a JOIN orders o ON o.id = a.order_id
    WHERE a.id = ?
  `).get(aftersaleId);
  if (!row) throw errors.notFound('售后记录不存在');
  return row;
}

export function handleAftersale(db, aftersaleId, input) {
  const row = getAftersale(db, aftersaleId);
  if (!['pending', 'processing'].includes(row.status)) throw errors.invalidState('该售后已处理');
  const status = assertOneOf(input.status, ['processing', 'resolved', 'rejected'], '售后状态');
  const reply = optionalStr(input.reply, '商家反馈', { max: 500 });
  if (status !== 'processing' && trimmedLength(reply) < 2) throw errors.validation('请填写至少 2 个字符的商家反馈');
  const ts = nowIso();
  const updated = db.prepare(`
    UPDATE after_sales SET status = ?, merchant_reply = ?, updated_at = ?, handled_at = ?
    WHERE id = ? AND status IN ('pending', 'processing')
  `).run(status, reply, ts, status === 'processing' ? null : ts, aftersaleId);
  if (updated.changes !== 1) throw errors.invalidState('该售后已处理');
  return getOrderDetail(db, row.order_id, { admin: true });
}

function trimmedLength(value) {
  return String(value || '').trim().length;
}

export function listAdminOrders(db, query = {}) {
  const { page, pageSize, limit, offset } = pagination(query);
  const { whereSql, params } = listQueryParts({
    q: query.q,
    status: query.status || 'all',
    paymentMode: query.payment_mode || query.paymentMode || 'all',
  });
  const total = db.prepare(`SELECT COUNT(*) AS n FROM orders o LEFT JOIN users u ON u.id = o.user_id ${whereSql}`).get(...params).n;
  const rows = db.prepare(`
    SELECT o.*, u.nickname AS user_nickname, u.phone AS user_phone, u.source AS user_source
    FROM orders o LEFT JOIN users u ON u.id = o.user_id
    ${whereSql} ORDER BY o.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  const items = rows.map((row) => ({
    ...orderSummaryRow(db, row),
    user: { id: row.user_id, nickname: row.user_nickname, phone: row.user_phone, source: row.user_source },
  }));
  return { items, total, page, pageSize };
}

export function listAdminAftersales(db, query = {}) {
  const { page, pageSize, limit, offset } = pagination(query);
  const where = [];
  const params = [];
  const status = query.status || 'all';
  if (status !== 'all') {
    assertOneOf(status, AFTERSALE_STATUSES, '售后状态');
    where.push('a.status = ?');
    params.push(status);
  }
  if (query.q) {
    const like = `%${escapeLike(String(query.q).trim())}%`;
    where.push(`(o.order_no LIKE ? ESCAPE '\\' OR u.nickname LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`
    SELECT COUNT(*) AS n FROM after_sales a
    JOIN orders o ON o.id = a.order_id
    JOIN users u ON u.id = a.user_id
    ${whereSql}
  `).get(...params).n;
  const rows = db.prepare(`
    SELECT a.*, o.order_no, o.total_cents, o.status AS order_status,
           u.nickname, u.phone
    FROM after_sales a
    JOIN orders o ON o.id = a.order_id
    JOIN users u ON u.id = a.user_id
    ${whereSql}
    ORDER BY a.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return {
    items: rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      orderNo: row.order_no,
      orderStatus: row.order_status,
      totalCents: row.total_cents,
      type: row.type,
      reason: row.reason,
      description: row.description,
      status: row.status,
      merchantReply: row.merchant_reply,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      handledAt: row.handled_at,
      user: { id: row.user_id, nickname: row.nickname, phone: row.phone },
    })),
    total,
    page,
    pageSize,
  };
}

process.env.NODE_ENV = 'test';

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import {
  SEED_ADMIN_USERNAME,
  SEED_OPS_USERNAME,
  SEED_ADMIN_PASSWORD,
  SEED_OPS_PASSWORD,
} from '../server/seed-credentials.js';

let app = null;
let base = '';
let dbPath = '';
let tmpDir = '';
let adminToken = '';
let opsToken = '';
let counter = 0;
const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

function uniq(prefix) {
  counter += 1;
  return `${prefix}${suffix}${counter}`;
}

function phone() {
  counter += 1;
  return `19${String(Date.now()).slice(-6)}${String(counter).padStart(3, '0')}`;
}

function detail() {
  return `测试路 ${counter} 号 ${suffix}`;
}

async function startApp() {
  const instance = createApp({ dbPath });
  await new Promise((resolve, reject) => {
    instance.server.once('error', reject);
    instance.server.listen(0, '127.0.0.1', () => resolve());
  });
  base = `http://127.0.0.1:${instance.server.address().port}`;
  return instance;
}

async function call(method, pathname, { body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(base + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  return {
    status: response.status,
    data: payload ? payload.data : null,
    error: payload ? payload.error : null,
    payload,
  };
}

function ok(result, label = '') {
  assert.equal(result.status, 200, `${label} expected 200, got ${result.status}: ${JSON.stringify(result.payload)}`);
  return result.data;
}

function expectStatus(result, status, label = '') {
  assert.equal(result.status, status, `${label} expected ${status}, got ${result.status}: ${JSON.stringify(result.payload)}`);
}

async function login(username, password) {
  const result = await call('POST', '/api/admin/auth/login', { body: { username, password } });
  return result;
}

async function guest() {
  const data = ok(await call('POST', '/api/auth/guest', { body: {} }), 'guest');
  return { token: data.token, user: data.user };
}

async function setProfile(token, nickname, phoneNumber) {
  const data = ok(await call('PUT', '/api/me', { token, body: { nickname, phone: phoneNumber } }), 'profile');
  return data.user;
}

async function addAddress(token) {
  const data = ok(await call('POST', '/api/addresses', {
    token,
    body: {
      receiver: '测试收货人',
      phone: phone(),
      province: '云南省',
      city: '昆明市',
      district: '盘龙区',
      detail: detail(),
      is_default: true,
    },
  }), 'address');
  return data.item;
}

async function createProduct(prefix, { price = 10000, stock = 5 } = {}) {
  const data = ok(await call('POST', '/api/admin/products', {
    token: adminToken,
    body: {
      name: uniq(prefix),
      category_id: 1,
      subtitle: '测试副标题',
      description: '测试描述',
      cover_url: '/static/images/products/bingdao-sheng.jpg',
      images: ['/static/images/products/bingdao-sheng.jpg'],
      status: 'on',
      is_featured: false,
      sort: 90,
      skus: [
        { name: '测试规格', price_cents: price, stock, stock_warn: 0, status: 'on' },
      ],
    },
  }), `create product ${prefix}`);
  return data.product;
}

async function getAdminProduct(productId) {
  const data = ok(await call('GET', `/api/admin/products/${productId}`, { token: adminToken }), 'admin product');
  return data.product;
}

async function skuStock(productId, skuId) {
  const product = await getAdminProduct(productId);
  return product.skus.find((sku) => sku.id === skuId).stock;
}

async function placeOrder(token, addressId, skuId, { qty = 1, clientToken = uniq('token-'), itemFields = {} } = {}) {
  const body = {
    source: 'buy_now',
    items: [Object.assign({ sku_id: skuId, qty }, itemFields)],
    address_id: addressId,
    client_token: clientToken,
  };
  return call('POST', '/api/orders', { token, body });
}

after(async () => {
  if (app) await app.close();
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('茶韵山林 · C 端 / 后台 / CRM 端到端验收', async (t) => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tea-api-'));
  dbPath = path.join(tmpDir, 'tea-test.db');
  app = await startApp();

  await t.test('公共目录、静态资源与后台入口', async () => {
    const health = ok(await call('GET', '/api/health'));
    assert.equal(health.status, 'ok');

    const categories = ok(await call('GET', '/api/categories'));
    assert.equal(categories.items.length, 6);

    const products = ok(await call('GET', '/api/products?page_size=5'));
    assert.ok(products.total >= 18, 'seeded on-shelf products should be present');
    assert.ok(products.items.length > 0);
    assert.ok(products.items[0].priceCents > 0);

    const image = await fetch(`${base}/static/images/products/bingdao-sheng.jpg`);
    assert.equal(image.status, 200);
    assert.match(image.headers.get('content-type') || '', /image\/jpeg/);

    const adminPage = await fetch(`${base}/admin/`);
    assert.equal(adminPage.status, 200);
    assert.match(await adminPage.text(), /运营登录/);

    const css = await fetch(`${base}/admin/css/admin.css`);
    assert.equal(css.status, 200);
  });

  await t.test('后台鉴权与角色权限', async () => {
    expectStatus(await call('GET', '/api/admin/orders'), 401, 'admin without token');
    expectStatus(await call('GET', '/api/me'), 401, 'me without token');

    const wrong = await login(SEED_ADMIN_USERNAME, 'wrong-password');
    expectStatus(wrong, 401, 'wrong password');

    const admin = ok(await login(SEED_ADMIN_USERNAME, SEED_ADMIN_PASSWORD), 'admin login');
    adminToken = admin.token;
    assert.equal(admin.admin.role, 'super');

    const ops = ok(await login(SEED_OPS_USERNAME, SEED_OPS_PASSWORD), 'ops login');
    opsToken = ops.token;
    assert.equal(ops.admin.role, 'operator');

    expectStatus(await call('GET', '/api/admin/customers', { token: opsToken }), 403, 'ops customers');
    expectStatus(await call('GET', '/api/admin/enterprises', { token: opsToken }), 403, 'ops enterprises');
    ok(await call('GET', '/api/admin/dashboard', { token: opsToken }), 'ops dashboard');
    ok(await call('GET', '/api/admin/products', { token: opsToken }), 'ops products');
    ok(await call('GET', '/api/admin/inquiries', { token: opsToken }), 'ops inquiries');
  });

  await t.test('访客隔离与地址归属', async () => {
    const userA = await guest();
    const userB = await guest();
    const addressA = await addAddress(userA.token);
    const product = await createProduct('隔离测试茶');
    const order = ok(await placeOrder(userA.token, addressA.id, product.skus[0].id), 'order A');

    expectStatus(await call('GET', `/api/orders/${order.order.id}`, { token: userB.token }), 404, 'B reads A order');
    expectStatus(await call('POST', `/api/orders/${order.order.id}/cancel`, { token: userB.token, body: {} }), 404, 'B cancels A order');
    const listB = ok(await call('GET', '/api/orders', { token: userB.token }));
    assert.equal(listB.total, 0);
    const addressesB = ok(await call('GET', '/api/addresses', { token: userB.token }));
    assert.equal(addressesB.items.length, 0);

    const createWithOthersAddress = await call('POST', '/api/orders', {
      token: userB.token,
      body: {
        source: 'buy_now',
        items: [{ sku_id: product.skus[0].id, qty: 1 }],
        address_id: addressA.id,
        client_token: uniq('other-address-'),
      },
    });
    expectStatus(createWithOthersAddress, 400, 'B uses A address');
  });

  await t.test('服务端计价、订单快照与后台改价隔离', async () => {
    const user = await guest();
    const address = await addAddress(user.token);
    const product = await createProduct('快照测试茶', { price: 10000, stock: 10 });
    const sku = product.skus[0];

    const created = ok(await placeOrder(user.token, address.id, sku.id, {
      qty: 2,
      itemFields: { price_cents: 1 },
    }), 'create order');
    const order = created.order;
    assert.equal(order.subtotalCents, 20000, 'client price must be ignored');
    assert.equal(order.freightCents, 1200);
    assert.equal(order.totalCents, 21200);
    assert.equal(order.items[0].unitPriceCents, 10000);
    assert.equal(await skuStock(product.id, sku.id), 8);

    const updatedName = uniq('快照改名');
    ok(await call('PUT', `/api/admin/products/${product.id}`, {
      token: adminToken,
      body: {
        name: updatedName,
        category_id: 1,
        subtitle: '更新后副标题',
        description: '更新后描述',
        cover_url: '/static/images/products/bingdao-sheng.jpg',
        images: ['/static/images/products/bingdao-sheng.jpg'],
        status: 'on',
        is_featured: false,
        sort: 90,
        skus: [{
          id: sku.id,
          name: '新规格名称',
          price_cents: 15000,
          stock: 8,
          stock_warn: 0,
          status: 'on',
        }],
      },
    }), 'update product');

    const afterUpdate = ok(await call('GET', `/api/orders/${order.id}`, { token: user.token }));
    assert.equal(afterUpdate.order.items[0].productName, product.name, 'order snapshot name must not change');
    assert.equal(afterUpdate.order.items[0].unitPriceCents, 10000, 'order snapshot price must not change');
    assert.equal(afterUpdate.order.totalCents, 21200);

    const publicProduct = ok(await call('GET', `/api/products/${product.id}`));
    assert.equal(publicProduct.product.name, updatedName);
    assert.equal(publicProduct.product.priceCents, 15000);

    expectStatus(await placeOrder(user.token, address.id, sku.id, { qty: 100 }), 400, 'qty over limit');
  });

  await t.test('重复提交幂等', async () => {
    const user = await guest();
    const address = await addAddress(user.token);
    const product = await createProduct('幂等测试茶', { price: 10000, stock: 5 });
    const sku = product.skus[0];
    const token = uniq('idem-');

    const results = await Promise.all(
      Array.from({ length: 5 }, () => placeOrder(user.token, address.id, sku.id, { clientToken: token })),
    );
    results.forEach((result) => ok(result, 'parallel idempotent'));
    const ids = new Set(results.map((result) => result.data.order.id));
    assert.equal(ids.size, 1, 'parallel duplicate submissions must create one order');
    assert.equal(await skuStock(product.id, sku.id), 4, 'stock deducted once');

    const repeat = ok(await placeOrder(user.token, address.id, sku.id, { clientToken: token }), 'sequential idempotent');
    assert.equal(repeat.order.id, results[0].data.order.id);
    assert.equal(await skuStock(product.id, sku.id), 4);

    globalThis.__idem = { order: results[0].data.order, productId: product.id, skuId: sku.id, userId: user.user.id, token: user.token };
  });

  await t.test('并发抢库存不超卖', async () => {
    const user = await guest();
    const address = await addAddress(user.token);
    const product = await createProduct('并发测试茶', { price: 10000, stock: 2 });
    const sku = product.skus[0];

    const results = await Promise.all(
      Array.from({ length: 20 }, () => placeOrder(user.token, address.id, sku.id, {
        clientToken: uniq('race-'),
      })),
    );
    const successes = results.filter((result) => result.status === 200);
    const failures = results.filter((result) => result.status !== 200);
    assert.equal(successes.length, 2, 'only stock quantity can succeed');
    assert.equal(failures.length, 18);
    failures.forEach((result) => {
      assert.equal(result.status, 409);
      assert.equal(result.error.code, 'OUT_OF_STOCK');
    });
    assert.equal(await skuStock(product.id, sku.id), 0);
  });

  await t.test('取消释放库存与非法状态流转', async () => {
    const idem = globalThis.__idem;
    ok(await call('POST', `/api/orders/${idem.order.id}/cancel`, {
      token: idem.token,
      body: { reason: '测试取消' },
    }), 'cancel unpaid');
    assert.equal(await skuStock(idem.productId, idem.skuId), 5, 'cancel releases stock');
    expectStatus(await call('POST', `/api/orders/${idem.order.id}/cancel`, { token: idem.token, body: {} }), 409, 'double cancel');
    expectStatus(await call('POST', `/api/orders/${idem.order.id}/pay`, { token: idem.token, body: { mode: 'demo' } }), 409, 'pay cancelled');
    expectStatus(await call('POST', `/api/orders/${idem.order.id}/confirm`, { token: idem.token, body: {} }), 409, 'confirm cancelled');
    assert.equal(await skuStock(idem.productId, idem.skuId), 5, 'stock released only once');

    const user = await guest();
    const address = await addAddress(user.token);
    const product = await createProduct('状态机测试茶', { price: 10000, stock: 5 });
    const sku = product.skus[0];
    const created = ok(await placeOrder(user.token, address.id, sku.id), 'state order');
    const order = created.order;

    expectStatus(await call('POST', `/api/admin/orders/${order.id}/ship`, {
      token: adminToken,
      body: { company_code: 'SF', tracking_no: 'SF1234567890' },
    }), 409, 'ship before pay');

    ok(await call('POST', `/api/orders/${order.id}/pay`, { token: user.token, body: { mode: 'demo' } }), 'pay order');
    expectStatus(await call('POST', `/api/orders/${order.id}/pay`, { token: user.token, body: { mode: 'demo' } }), 409, 'double pay');
    expectStatus(await call('POST', `/api/orders/${order.id}/cancel`, { token: user.token, body: {} }), 409, 'cancel paid');

    globalThis.__paidOrder = { order, userId: user.user.id, token: user.token, productId: product.id, skuId: sku.id };
  });

  await t.test('发货、物流、确认收货与售后台账', async () => {
    const paid = globalThis.__paidOrder;

    expectStatus(await call('POST', `/api/admin/orders/${paid.order.id}/ship`, {
      token: adminToken,
      body: { company_code: 'SF', tracking_no: 'abc' },
    }), 400, 'bad tracking number');

    const other = await guest();
    expectStatus(await call('POST', `/api/orders/${paid.order.id}/confirm`, { token: other.token, body: {} }), 404, 'other user confirm');

    const shipped = ok(await call('POST', `/api/admin/orders/${paid.order.id}/ship`, {
      token: adminToken,
      body: { company_code: 'SF', tracking_no: 'SF1234567890', note: '测试发货' },
    }), 'ship order');
    assert.equal(shipped.order.status, 'shipped');
    assert.equal(shipped.order.shipment.company, '顺丰速运');
    assert.equal(shipped.order.shipment.trackingNo, 'SF1234567890');

    const userView = ok(await call('GET', `/api/orders/${paid.order.id}`, { token: paid.token }));
    assert.equal(userView.order.shipment.trackingNo, 'SF1234567890');

    expectStatus(await call('POST', `/api/orders/${paid.order.id}/confirm`, { token: other.token, body: {} }), 404, 'other confirm shipped');
    const completed = ok(await call('POST', `/api/orders/${paid.order.id}/confirm`, { token: paid.token, body: {} }), 'confirm receipt');
    assert.equal(completed.order.status, 'completed');
    const timelineKeys = completed.order.timeline.map((event) => event.key);
    ['created', 'paid', 'shipped', 'completed'].forEach((key) => assert.ok(timelineKeys.includes(key), `timeline includes ${key}`));

    const aftersaleCreated = ok(await call('POST', `/api/orders/${paid.order.id}/aftersale`, {
      token: paid.token,
      body: { type: 'refund', reason: '测试售后原因', description: '测试问题描述' },
    }), 'create aftersale');
    assert.equal(aftersaleCreated.order.aftersale.status, 'pending');

    expectStatus(await call('POST', `/api/orders/${paid.order.id}/aftersale`, {
      token: paid.token,
      body: { type: 'refund', reason: '重复售后', description: '' },
    }), 409, 'duplicate aftersale');

    const handled = ok(await call('POST', `/api/admin/aftersales/${aftersaleCreated.order.aftersale.id}/handle`, {
      token: adminToken,
      body: { status: 'resolved', reply: '已安排补发茶样，请注意查收。' },
    }), 'handle aftersale');
    assert.equal(handled.order.aftersale.status, 'resolved');

    const userAfter = ok(await call('GET', `/api/orders/${paid.order.id}`, { token: paid.token }));
    assert.equal(userAfter.order.aftersale.status, 'resolved');
    assert.match(userAfter.order.aftersale.merchantReply, /补发茶样/);

    expectStatus(await call('POST', `/api/admin/aftersales/${aftersaleCreated.order.aftersale.id}/handle`, {
      token: adminToken,
      body: { status: 'resolved', reply: '重复处理' },
    }), 409, 'handle twice');

    const list = ok(await call('GET', `/api/admin/aftersales?q=${encodeURIComponent(paid.order.orderNo)}`, { token: adminToken }));
    assert.ok(list.total >= 1);
  });

  await t.test('购物车、服务端预览与失效商品', async () => {
    const user = await guest();
    const product = await createProduct('购物车测试茶', { price: 15000, stock: 5 });
    const sku = product.skus[0];

    let cart = ok(await call('POST', '/api/cart', { token: user.token, body: { sku_id: sku.id, qty: 2 } }), 'cart add');
    assert.equal(cart.itemCount, 2);
    cart = ok(await call('POST', '/api/cart', { token: user.token, body: { sku_id: sku.id, qty: 1 } }), 'cart merge');
    assert.equal(cart.items[0].qty, 3);
    const cartId = cart.items[0].id;

    expectStatus(await call('PATCH', `/api/cart/${cartId}`, { token: user.token, body: { qty: 100 } }), 400, 'qty over 99');
    expectStatus(await call('PATCH', `/api/cart/${cartId}`, { token: user.token, body: { qty: 6 } }), 409, 'qty over stock');
    cart = ok(await call('PATCH', `/api/cart/${cartId}`, { token: user.token, body: { qty: 1 } }), 'qty update');
    assert.equal(cart.items[0].qty, 1);

    const preview = ok(await call('POST', '/api/orders/preview', {
      token: user.token,
      body: { source: 'cart', cart_item_ids: [cartId] },
    }), 'preview cart');
    assert.equal(preview.subtotalCents, 15000);
    assert.equal(preview.freightCents, 1200);
    assert.equal(preview.totalCents, 16200);
    assert.equal(preview.canSubmit, true);

    ok(await call('PATCH', `/api/admin/products/${product.id}/status`, { token: adminToken, body: { status: 'off' } }), 'off shelf');
    const invalidPreview = ok(await call('POST', '/api/orders/preview', {
      token: user.token,
      body: { source: 'cart', cart_item_ids: [cartId] },
    }));
    assert.equal(invalidPreview.canSubmit, false);
    assert.equal(invalidPreview.items[0].available, false);

    const invalidOrder = await call('POST', '/api/orders', {
      token: user.token,
      body: {
        source: 'cart',
        cart_item_ids: [cartId],
        address_id: (await addAddress(user.token)).id,
        client_token: uniq('invalid-cart-'),
      },
    });
    expectStatus(invalidOrder, 409, 'order from invalid cart');
    assert.equal(invalidOrder.error.code, 'PRODUCT_UNAVAILABLE');

    ok(await call('PATCH', `/api/admin/products/${product.id}/status`, { token: adminToken, body: { status: 'on' } }), 'on shelf');
    const cleared = ok(await call('DELETE', `/api/cart/${cartId}`, { token: user.token }));
    assert.equal(cleared.items.length, 0);

    ok(await call('POST', '/api/cart', { token: user.token, body: { sku_id: sku.id, qty: 1 } }));
    const clearedAll = ok(await call('DELETE', '/api/cart', { token: user.token }));
    assert.equal(clearedAll.items.length, 0);

    ok(await call('PATCH', `/api/admin/skus/${sku.id}/stock`, {
      token: adminToken,
      body: { stock: 20, note: '测试盘点入库' },
    }), 'stock adjust');
    assert.equal(await skuStock(product.id, sku.id), 20);
    const movements = ok(await call('GET', `/api/admin/stock-movements?sku_id=${sku.id}`, { token: adminToken }));
    assert.ok(movements.items.some((item) => item.reason === 'admin_adjust' && item.delta === 15));
  });

  await t.test('个人 CRM 识别同一用户并保存标签与记录', async () => {
    const user = await guest();
    const nickname = uniq('CRM茶友');
    const phoneNumber = phone();
    const profile = await setProfile(user.token, nickname, phoneNumber);
    assert.equal(profile.id, user.user.id);

    const address = await addAddress(user.token);
    const product = await createProduct('CRM测试茶', { price: 10000, stock: 10 });
    const sku = product.skus[0];

    const first = ok(await placeOrder(user.token, address.id, sku.id), 'crm order 1');
    ok(await call('POST', `/api/orders/${first.order.id}/pay`, { token: user.token, body: { mode: 'demo' } }), 'crm pay');
    ok(await placeOrder(user.token, address.id, sku.id), 'crm order 2');

    let customers = ok(await call('GET', `/api/admin/customers?q=${encodeURIComponent(nickname)}`, { token: adminToken }));
    assert.equal(customers.total, 1, 'same guest must map to one customer');
    assert.equal(customers.items[0].id, user.user.id);
    assert.equal(customers.items[0].orderCount, 2);
    assert.ok(customers.items[0].totalSpendCents > 0);

    const other = await guest();
    const otherNickname = uniq('CRM另一茶友');
    await setProfile(other.token, otherNickname, phone());
    customers = ok(await call('GET', `/api/admin/customers?q=${encodeURIComponent(otherNickname)}`, { token: adminToken }));
    assert.equal(customers.total, 1);
    assert.notEqual(customers.items[0].id, user.user.id);

    const updated = ok(await call('PUT', `/api/admin/customers/${user.user.id}`, {
      token: adminToken,
      body: { tags: ['测试标签', '高频客户'], remark: '测试备注：偏好古树生普' },
    }), 'update customer');
    assert.deepEqual(updated.user.tags.sort(), ['高频客户', '测试标签'].sort());
    assert.match(updated.user.remark, /测试备注/);

    const withRecord = ok(await call('POST', `/api/admin/customers/${user.user.id}/records`, {
      token: adminToken,
      body: { type: 'service', content: '测试服务记录：已寄样' },
    }), 'add crm record');
    assert.ok(withRecord.records.some((record) => record.content.includes('已寄样')));
    assert.equal(withRecord.orders.length, 2);
    assert.equal(withRecord.addresses.length, 1);

    const seeded = ok(await call('GET', `/api/admin/customers?q=${encodeURIComponent('林清')}`, { token: adminToken }));
    assert.equal(seeded.total, 1);
    assert.ok(seeded.items[0].linkedContactCount >= 1);
    const seededDetail = ok(await call('GET', `/api/admin/customers/${seeded.items[0].id}`, { token: adminToken }));
    assert.ok(seededDetail.linkedEnterprises.some((item) => item.enterpriseName.includes('云岭')));

    globalThis.__persist = {
      token: user.token,
      userId: user.user.id,
      orderId: first.order.id,
      orderNo: first.order.orderNo,
      nickname,
    };
  });

  await t.test('企业询价自动建企业与联系人并关联个人客户', async () => {
    const user = await guest();
    await setProfile(user.token, uniq('询价访客'), phone());
    const enterpriseName = uniq('询价测试企业');
    const contactPhone = phone();
    const product = await createProduct('询价测试茶', { price: 10000, stock: 10 });
    const clientToken = uniq('inquiry-');

    const created = ok(await call('POST', '/api/inquiries', {
      token: user.token,
      body: {
        enterprise_name: enterpriseName,
        contact_name: '询价联系人',
        phone: contactPhone,
        email: 'test@example.com',
        type: 'gift',
        quantity_text: '100 份',
        budget_cents: 5000000,
        expected_date: '2026-12-20',
        message: '测试企业节礼定制需求',
        items: [{ product_id: product.id, spec_text: '礼盒装' }],
        client_token: clientToken,
      },
    }), 'submit inquiry');
    const inquiry = created.inquiry;
    assert.match(inquiry.inquiryNo, /^INQ/);
    assert.equal(inquiry.status, 'new');

    let inquiries = ok(await call('GET', `/api/admin/inquiries?q=${encodeURIComponent(enterpriseName)}`, { token: adminToken }));
    assert.equal(inquiries.total, 1);
    const detail = ok(await call('GET', `/api/admin/inquiries/${inquiries.items[0].id}`, { token: adminToken }));
    assert.equal(detail.contact.userId, user.user.id);
    assert.equal(detail.items[0].productId, product.id);
    assert.equal(detail.status, 'new');

    const repeat = ok(await call('POST', '/api/inquiries', {
      token: user.token,
      body: {
        enterprise_name: enterpriseName,
        contact_name: '询价联系人',
        phone: contactPhone,
        type: 'gift',
        message: '重复提交',
        client_token: clientToken,
      },
    }), 'repeat inquiry');
    assert.equal(repeat.idempotent, true);
    assert.equal(repeat.inquiry.inquiryNo, inquiry.inquiryNo);
    inquiries = ok(await call('GET', `/api/admin/inquiries?q=${encodeURIComponent(enterpriseName)}`, { token: adminToken }));
    assert.equal(inquiries.total, 1, 'idempotent inquiry creates one record');

    const followed = ok(await call('POST', `/api/admin/inquiries/${inquiries.items[0].id}/follow-up`, {
      token: adminToken,
      body: { status: 'contacted', content: '已电话沟通测试需求' },
    }), 'follow up inquiry');
    assert.equal(followed.status, 'contacted');
    assert.ok(followed.records.some((record) => record.content.includes('已电话沟通测试需求')));
    assert.ok(followed.records.some((record) => record.content.includes('已联系')), 'record uses Chinese status label');

    const me = ok(await call('GET', '/api/me', { token: user.token }));
    assert.ok(me.linkedEnterprises.some((item) => item.enterpriseName === enterpriseName));

    const mine = ok(await call('GET', '/api/inquiries/mine', { token: user.token }));
    const mineRow = mine.items.find((item) => item.inquiryNo === inquiry.inquiryNo);
    assert.ok(mineRow, 'customer can list their own inquiry');
    assert.equal(mineRow.status, 'contacted');
    assert.equal(mineRow.enterpriseName, enterpriseName);
    assert.equal(mineRow.budgetCents, 5000000);
    assert.equal(mineRow.items[0].productId, product.id);
    const stranger = await guest();
    const strangerMine = ok(await call('GET', '/api/inquiries/mine', { token: stranger.token }));
    assert.equal(strangerMine.items.length, 0, 'inquiries are isolated by guest session');

    const enterprises = ok(await call('GET', `/api/admin/enterprises?q=${encodeURIComponent(enterpriseName)}`, { token: adminToken }));
    assert.equal(enterprises.total, 1);
    const enterpriseDetail = ok(await call('GET', `/api/admin/enterprises/${enterprises.items[0].id}`, { token: adminToken }));
    assert.equal(enterpriseDetail.contacts[0].linkedUser.id, user.user.id);

    const manualName = uniq('手工企业');
    const manual = ok(await call('POST', '/api/admin/enterprises', {
      token: adminToken,
      body: { name: manualName, level: 'C', industry: '测试行业', tags: ['渠道测试'], remark: '手工创建企业' },
    }), 'create enterprise');
    const contactPhone2 = phone();
    const withContact = ok(await call('POST', `/api/admin/enterprises/${manual.enterprise.id}/contacts`, {
      token: adminToken,
      body: {
        name: '渠道联系人',
        title: '采购主管',
        phone: contactPhone2,
        email: 'channel@example.com',
        user_id: user.user.id,
        is_primary: true,
      },
    }), 'link contact to user');
    const linked = withContact.contacts.find((contact) => contact.phone === contactPhone2);
    assert.equal(linked.linkedUser.id, user.user.id);
    const meAgain = ok(await call('GET', '/api/me', { token: user.token }));
    assert.equal(meAgain.linkedEnterprises.length, 2, 'same person linked to retail and two enterprise contacts');
  });

  await t.test('重启后数据、会话与订单持久化', async () => {
    const saved = globalThis.__persist;
    await app.close();
    app = await startApp();

    const order = ok(await call('GET', `/api/orders/${saved.orderId}`, { token: saved.token }), 'order after restart');
    assert.equal(order.order.orderNo, saved.orderNo);
    assert.equal(order.order.userId, saved.userId);

    const me = ok(await call('GET', '/api/me', { token: saved.token }), 'session after restart');
    assert.equal(me.user.id, saved.userId);

    ok(await call('GET', '/api/admin/dashboard', { token: adminToken }), 'admin session after restart');
    const customer = ok(await call('GET', `/api/admin/customers/${saved.userId}`, { token: adminToken }), 'crm after restart');
    assert.equal(customer.user.nickname, saved.nickname);
    assert.ok(customer.user.tags.includes('测试标签'));
    assert.ok(customer.records.some((record) => record.content.includes('已寄样')));
  });
});
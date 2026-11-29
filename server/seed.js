import { nowIso, addDaysIso, tagsToDb } from './util.js';
import { hashPassword } from './crypto.js';
import { withTransaction } from './tx.js';
import {
  SEED_ADMIN_USERNAME,
  SEED_OPS_USERNAME,
  SEED_ADMIN_PASSWORD,
  SEED_OPS_PASSWORD,
} from './seed-credentials.js';
import {
  createOrder,
  payOrder,
  shipOrder,
  confirmOrder,
  cancelOrder,
  createAftersale,
  handleAftersale,
} from './services/orders.js';
import { submitInquiry, followUpInquiry, addCrmRecord } from './services/crm.js';

const SEED_VERSION = '2026-11-17.1';
// Bump when category artwork changes so the mini program / DevTools fetch the
// new file instead of a cached copy.
const CATEGORY_ASSET_VERSION = '20261117c';

const CATEGORIES = [
  { slug: 'shengpu', name: '生普', description: '云南古树生普，一山一味，越陈越香。', sort: 1 },
  { slug: 'shupu', name: '熟普', description: '离地发酵的古树熟普，温润醇厚。', sort: 2 },
  { slug: 'hongcha', name: '古树红茶', description: '凤庆与易武古树红茶，蜜香金红。', sort: 3 },
  { slug: 'baicha', name: '古树白茶', description: '月光萎凋，毫香蜜韵，清甜耐泡。', sort: 4 },
  { slug: 'chaju', name: '茶具', description: '鹤庆银器、建水紫陶与白瓷茶器。', sort: 5 },
  { slug: 'jieli', name: '节礼', description: '一份山野心意，支持企业定制。', sort: 6 },
];

const PRODUCTS = [
  {
    slug: 'bingdao-sheng', category: 'shengpu', name: '冰岛古树生普 2023',
    subtitle: '冰岛老寨 · 兰香冰糖韵', featured: 1, sort: 1,
    description: '取自临沧冰岛老寨古树春料，手工杀青、石磨压制。\n茶汤金黄透亮，兰香清雅，冰糖甜明显，回甘绵长。\n建议 100℃ 水温，盖碗冲泡，前五泡快出汤。',
    skus: [
      { name: '357g/饼', price: 1280, market: 1580, stock: 18, warn: 5 },
      { name: '100g/饼', price: 380, market: 468, stock: 30, warn: 5 },
      { name: '8g×10颗', price: 260, market: 320, stock: 40, warn: 8 },
    ],
  },
  {
    slug: 'xigui-sheng', category: 'shengpu', name: '昔归古树生普 2022',
    subtitle: '忙麓山 · 菌香岩韵', featured: 0, sort: 2,
    description: '昔归忙麓山古树春料，条索紧结，山野气足。\n入口菌香与岩韵交织，汤感厚实，喉韵深长。\n适合收藏与日常品饮。',
    skus: [
      { name: '357g/饼', price: 980, market: 1180, stock: 12, warn: 4 },
      { name: '200g/饼', price: 580, market: 698, stock: 20, warn: 5 },
    ],
  },
  {
    slug: 'yiwu-sheng', category: 'shengpu', name: '易武正山生普 2023',
    subtitle: '易武正山 · 花蜜柔甜', featured: 0, sort: 3,
    description: '易武正山古树料，传统石磨压制。\n花蜜香柔和，汤水细腻，甜润耐泡。\n一山一味，适合初识生普的茶友。',
    skus: [
      { name: '357g/饼', price: 680, market: 880, stock: 25, warn: 5 },
      { name: '200g/饼', price: 398, market: 498, stock: 20, warn: 5 },
    ],
  },
  {
    slug: 'laobanzhang-sheng', category: 'shengpu', name: '老班章古树生普 2021',
    subtitle: '布朗山 · 茶气磅礴', featured: 0, sort: 4,
    description: '布朗山老班章古树单株料，产量稀少。\n茶气强劲，苦底化甘快，山野韵足。\n限量发售，建议醒茶后冲泡。',
    skus: [
      { name: '357g/饼', price: 2680, market: 3280, stock: 2, warn: 5 },
      { name: '100g/饼', price: 880, market: 1080, stock: 8, warn: 4 },
    ],
  },
  {
    slug: 'menghai-shu', category: 'shupu', name: '勐海古树熟普 2022',
    subtitle: '勐海古树 · 枣香醇厚', featured: 0, sort: 5,
    description: '勐海古树熟料，离地发酵，堆味干净。\n汤色红浓，枣香与木香交融，入口醇厚顺滑。\n适合秋冬煮饮，也可搭配陈皮。',
    skus: [
      { name: '357g/饼', price: 420, market: 520, stock: 40, warn: 6 },
      { name: '100g/饼', price: 138, market: 168, stock: 50, warn: 8 },
    ],
  },
  {
    slug: 'gongting-shu', category: 'shupu', name: '宫廷金芽熟普',
    subtitle: '细嫩金芽 · 陈香绵滑', featured: 0, sort: 6,
    description: '宫廷级金芽熟普，细嫩芽头发酵。\n陈香馥郁，汤感绵滑，甜度突出。\n小罐锁鲜，办公室与差旅皆宜。',
    skus: [{ name: '250g/罐', price: 560, market: 680, stock: 20, warn: 5 }],
  },
  {
    slug: 'shu-longzhu', category: 'shupu', name: '古树熟普龙珠',
    subtitle: '一颗一泡 · 枣香温润', featured: 0, sort: 7,
    description: '手工揉制的熟普龙珠，一颗一泡。\n枣香温润，出汤稳定，适合新手。\n8g×20颗，分享与自饮都方便。',
    skus: [{ name: '8g×20颗', price: 198, market: 238, stock: 35, warn: 6 }],
  },
  {
    slug: 'fengqing-hong', category: 'hongcha', name: '凤庆千年古树红茶',
    subtitle: '凤庆千年 · 蜜香金红', featured: 1, sort: 8,
    description: '凤庆千年古树春料，传统滇红工艺。\n蜜香与花果香层次分明，汤色金红明亮。\n清饮或加奶皆宜。',
    skus: [
      { name: '100g/罐', price: 360, market: 428, stock: 26, warn: 5 },
      { name: '250g/罐', price: 780, market: 928, stock: 12, warn: 4 },
    ],
  },
  {
    slug: 'yeshuang-hong', category: 'hongcha', name: '荒野古树晒红',
    subtitle: '易武荒野 · 山野花香', featured: 0, sort: 9,
    description: '易武荒野古树晒红，日光萎凋。\n山野花香，入口甜柔，尾水清甜。\n一杯云南山野的暖意。',
    skus: [{ name: '100g/罐', price: 260, market: 318, stock: 30, warn: 5 }],
  },
  {
    slug: 'yueguangbai', category: 'baicha', name: '澜沧月光白',
    subtitle: '澜沧古树 · 毫香蜜韵', featured: 1, sort: 10,
    description: '澜沧江畔古树白茶，月光下自然萎凋。\n毫香蜜韵，汤色杏黄，清甜耐泡。\n可煮可泡，适合日常。',
    skus: [
      { name: '357g/饼', price: 320, market: 398, stock: 28, warn: 5 },
      { name: '100g/饼', price: 108, market: 138, stock: 45, warn: 8 },
    ],
  },
  {
    slug: 'yinzhen-bai', category: 'baicha', name: '古树白毫银针',
    subtitle: '单芽采摘 · 清雅柔甜', featured: 0, sort: 11,
    description: '云南古树白毫银针，单芽采摘。\n毫香清雅，汤水柔甜，回甘持久。\n建议 90℃ 水温，玻璃杯冲泡。',
    skus: [{ name: '100g/罐', price: 480, market: 568, stock: 15, warn: 4 }],
  },
  {
    slug: 'yinhu', category: 'chaju', name: '鹤庆手工银壶',
    subtitle: '鹤庆手作 · 一张银打出', featured: 0, sort: 12,
    description: '鹤庆白族手工银壶，一张银打出。\n壶身锤纹自然，出水爽利，煮水甜润。\n每把略有差异，附收藏证书。',
    skus: [{ name: '1把', price: 1680, market: 1980, stock: 3, warn: 5 }],
  },
  {
    slug: 'zitaohu', category: 'chaju', name: '建水紫陶西施壶',
    subtitle: '建水紫陶 · 越养越润', featured: 0, sort: 13,
    description: '建水紫陶西施壶，手工拉坯。\n壶型圆润，透气性好，适合冲泡熟普与红茶。\n开壶后使用，越养越润。',
    skus: [{ name: '1把', price: 560, market: 680, stock: 10, warn: 3 }],
  },
  {
    slug: 'gaiwan', category: 'chaju', name: '白瓷盖碗三才套装',
    subtitle: '德化白瓷 · 三才聚香', featured: 1, sort: 14,
    description: '德化白瓷三才盖碗，素雅百搭。\n盖为天、托为地、碗为人，聚香聚味。\n适合日常冲泡与茶席。',
    skus: [{ name: '1套', price: 198, market: 258, stock: 22, warn: 5 }],
  },
  {
    slug: 'mingbei', category: 'chaju', name: '手作品茗杯',
    subtitle: '手作白瓷 · 六只装', featured: 0, sort: 15,
    description: '手作白瓷品茗杯，六只装。\n杯壁薄透，聚香好，握感温润。\n自用或待客皆宜。',
    skus: [{ name: '6只/套', price: 128, market: 168, stock: 30, warn: 5 }],
  },
  {
    slug: 'siwei-lihe', category: 'jieli', name: '四味同馨礼盒',
    subtitle: '生熟红白 · 一盒四味', featured: 1, sort: 16,
    description: '一盒四味：生普、熟普、古树红茶、古树白茶。\n独立小罐，附品鉴卡与手提袋。\n适合送礼与初次尝试古树茶。',
    skus: [{ name: '礼盒装', price: 688, market: 828, stock: 16, warn: 4 }],
  },
  {
    slug: 'zhongqiu-lihe', category: 'jieli', name: '月满山林 · 中秋茶礼',
    subtitle: '中秋限定 · 可定制', featured: 0, sort: 17,
    description: '中秋限定茶礼，生普与白茶双拼。\n礼盒融入月满山林的插画，附贺卡。\n可定制企业腰封与祝福语。',
    skus: [{ name: '礼盒装', price: 888, market: 1088, stock: 4, warn: 5 }],
  },
  {
    slug: 'xinchun-lihe', category: 'jieli', name: '山野臻选 · 新春茶礼',
    subtitle: '红金礼盒 · 企业定制', featured: 0, sort: 18, status: 'off',
    description: '新春茶礼，四款古树茶组合。\n红金礼盒，寓意山野臻选、岁岁常新。\n支持企业批量定制。',
    skus: [{ name: '礼盒装', price: 1288, market: 1588, stock: 9, warn: 3 }],
  },
  {
    slug: 'longzhu-tiyan', category: 'shengpu', name: '古树龙珠体验装',
    subtitle: '一颗一泡 · 轻松入门', featured: 1, sort: 19,
    description: '古树生普龙珠体验装，一颗一泡。\n花蜜香清扬，甜润耐泡，轻松入门。\n8g×10颗，随身携带。',
    skus: [{ name: '体验装', price: 99, market: 128, stock: 60, warn: 10 }],
  },
];

function setMeta(db, key, value) {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

function getMeta(db, key) {
  return db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value || null;
}

function seedBase(db) {
  withTransaction(db, () => {
    const categoryIds = {};
    for (const category of CATEGORIES) {
      const iconUrl = `/static/images/categories/${category.slug}.png?v=${CATEGORY_ASSET_VERSION}`;
      let row = db.prepare('SELECT id, icon_url FROM categories WHERE slug = ?').get(category.slug);
      if (!row) {
        const info = db.prepare(`
          INSERT INTO categories (name, slug, description, icon_url, sort, is_active)
          VALUES (?, ?, ?, ?, ?, 1)
        `).run(category.name, category.slug, category.description, iconUrl, category.sort);
        row = { id: Number(info.lastInsertRowid) };
      } else if (row.icon_url !== iconUrl) {
        db.prepare('UPDATE categories SET icon_url = ? WHERE id = ?').run(iconUrl, row.id);
      }
      categoryIds[category.slug] = row.id;
    }

    const ts = nowIso();
    const productIds = {};
    for (const product of PRODUCTS) {
      const categoryId = categoryIds[product.category];
      let row = db.prepare('SELECT id FROM products WHERE slug = ?').get(product.slug);
      if (!row) {
        const cover = `/static/images/products/${product.slug}.jpg`;
        const images = JSON.stringify([cover, `/static/images/products/${product.slug}-detail.jpg`]);
        const info = db.prepare(`
          INSERT INTO products
            (category_id, slug, name, subtitle, description, cover_url, images, status,
             is_featured, sort, sales_count, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        `).run(
          categoryId, product.slug, product.name, product.subtitle, product.description,
          cover, images, product.status || 'on', product.featured || 0, product.sort || 0, ts, ts,
        );
        row = { id: Number(info.lastInsertRowid) };
        product.skus.forEach((sku, index) => {
          db.prepare(`
            INSERT INTO skus (product_id, name, sku_code, price_cents, market_price_cents, stock, stock_warn, status, sort)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'on', ?)
          `).run(
            row.id, sku.name, `${product.slug}-${index + 1}`, Math.round(sku.price * 100),
            sku.market ? Math.round(sku.market * 100) : null, sku.stock, sku.warn || 5, index,
          );
        });
      }
      productIds[product.slug] = row.id;
    }

    const bannerCount = db.prepare('SELECT COUNT(*) AS n FROM banners').get().n;
    if (bannerCount === 0) {
      const banners = [
        {
          title: '客来茶当酒', subtitle: '韵满山林古树茶', image: '/static/images/banners/banner-hero.jpg?v=20261117b',
          linkType: 'category', linkValue: '0', sort: 1,
        },
        {
          title: '山野晒红', subtitle: '古树红茶 · 暖意入喉', image: '/static/images/banners/banner-hong.jpg?v=20261117b',
          linkType: 'product', linkValue: String(productIds['fengqing-hong']), sort: 2,
        },
        {
          title: '企业节礼定制', subtitle: '批量采购 · 专属礼赠', image: '/static/images/banners/banner-gift.jpg?v=20261117b',
          linkType: 'inquiry', linkValue: null, sort: 3,
        },
      ];
      for (const banner of banners) {
        db.prepare(`
          INSERT INTO banners (title, subtitle, image_url, link_type, link_value, sort, enabled, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
        `).run(banner.title, banner.subtitle, banner.image, banner.linkType, banner.linkValue, banner.sort, ts, ts);
      }
    }

    const admins = [
      { username: SEED_ADMIN_USERNAME, password: SEED_ADMIN_PASSWORD, displayName: '山林掌柜', role: 'super' },
      { username: SEED_OPS_USERNAME, password: SEED_OPS_PASSWORD, displayName: '运营小茶', role: 'operator' },
    ];
    for (const admin of admins) {
      if (db.prepare('SELECT id FROM admin_users WHERE username = ?').get(admin.username)) continue;
      const { salt, hash } = hashPassword(admin.password);
      db.prepare(`
        INSERT INTO admin_users (username, password_hash, salt, display_name, role, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(admin.username, hash, salt, admin.displayName, admin.role, ts);
    }
  });
}

function skuId(db, productSlug, skuName) {
  const row = db.prepare(`
    SELECT s.id FROM skus s JOIN products p ON p.id = s.product_id
    WHERE p.slug = ? AND s.name = ?
  `).get(productSlug, skuName);
  if (!row) throw new Error(`Seed SKU not found: ${productSlug} / ${skuName}`);
  return row.id;
}

function shiftOrder(db, orderId, times) {
  db.prepare(`
    UPDATE orders SET created_at = ?, paid_at = ?, shipped_at = ?, completed_at = ?, cancelled_at = ?
    WHERE id = ?
  `).run(
    times.created || null, times.paid || null, times.shipped || null,
    times.completed || null, times.cancelled || null, orderId,
  );
  if (times.shipped) db.prepare('UPDATE shipments SET created_at = ? WHERE order_id = ?').run(times.shipped, orderId);
  if (times.aftersaleCreated) {
    db.prepare('UPDATE after_sales SET created_at = ?, updated_at = ?, handled_at = ? WHERE order_id = ?')
      .run(times.aftersaleCreated, times.aftersaleHandled || times.aftersaleCreated, times.aftersaleHandled || null, orderId);
  }
}

function daysAgo(days, hours = 0) {
  return new Date(Date.now() - days * 86400000 - hours * 3600000).toISOString();
}

function seedDemo(db) {
  const ts = nowIso();
  const existingDemo = getMeta(db, 'demo_seeded');
  if (existingDemo) return;

  const userIds = {};
  const demoUsers = [
    { key: 'linqing', nickname: '林清', phone: '13800001111', tags: ['高频客户', '节礼需求'], remark: '偏好生普与白茶，同时是云岭文旅的采购联系人。', days: 0, hours: 1 },
    { key: 'zhouyuan', nickname: '周远', phone: '13900002222', tags: ['新客', '熟普'], remark: '关注勐海熟普，适合秋冬煮饮。', days: 1 },
    { key: 'chenmo', nickname: '陈默', phone: '13700003333', tags: ['企业联系人', '渠道'], remark: '山间茶事采购主管，关注批量供货。', days: 2 },
  ];
  for (const user of demoUsers) {
    const found = db.prepare('SELECT id FROM users WHERE phone = ? AND source = ?').get(user.phone, 'seed');
    if (found) {
      userIds[user.key] = found.id;
      continue;
    }
    const info = db.prepare(`
      INSERT INTO users (nickname, phone, avatar_url, tags, remark, source, created_at, last_seen_at)
      VALUES (?, ?, '', ?, ?, 'seed', ?, ?)
    `).run(user.nickname, user.phone, tagsToDb(user.tags), user.remark, daysAgo(14), daysAgo(user.days, user.hours || 0));
    userIds[user.key] = Number(info.lastInsertRowid);
  }

  const demoAddresses = [
    { user: 'linqing', receiver: '林清', phone: '13800001111', province: '云南省', city: '昆明市', district: '盘龙区', detail: '北京路 1088 号云岭文旅 12 楼', isDefault: 1 },
    { user: 'zhouyuan', receiver: '周远', phone: '13900002222', province: '云南省', city: '昆明市', district: '五华区', detail: '翠湖东路 6 号 2 单元 501', isDefault: 1 },
    { user: 'chenmo', receiver: '陈默', phone: '13700003333', province: '云南省', city: '大理市', district: '大理镇', detail: '人民路 88 号山间茶事', isDefault: 1 },
  ];
  const addressIds = {};
  for (const address of demoAddresses) {
    const userId = userIds[address.user];
    let row = db.prepare('SELECT id FROM addresses WHERE user_id = ? ORDER BY id LIMIT 1').get(userId);
    if (!row) {
      const info = db.prepare(`
        INSERT INTO addresses (user_id, receiver, phone, province, city, district, detail, is_default, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(userId, address.receiver, address.phone, address.province, address.city, address.district, address.detail, address.isDefault, ts, ts);
      row = { id: Number(info.lastInsertRowid) };
    }
    addressIds[address.user] = row.id;
  }

  // Demo orders cover every fulfillment status.
  const order1 = createOrder(db, userIds.linqing, {
    source: 'buy_now',
    items: [
      { sku_id: skuId(db, 'bingdao-sheng', '100g/饼'), qty: 1 },
      { sku_id: skuId(db, 'siwei-lihe', '礼盒装'), qty: 1 },
    ],
    address_id: addressIds.linqing,
    remark: '演示订单：中秋礼赠',
    client_token: 'seed-order-1',
  }).order;
  payOrder(db, userIds.linqing, order1.id);
  shipOrder(db, order1.id, { company_code: 'SF', tracking_no: 'SF1234567890123', note: '顺丰标快' });
  confirmOrder(db, userIds.linqing, order1.id);
  createAftersale(db, userIds.linqing, order1.id, {
    type: 'refund',
    reason: '茶样与预期口感略有差异',
    description: '希望补发一份茶样与冲泡说明。',
  });
  const aftersale = db.prepare('SELECT id FROM after_sales WHERE order_id = ?').get(order1.id);
  handleAftersale(db, aftersale.id, { status: 'resolved', reply: '已为您补发茶样与冲泡说明，请注意查收。' });
  shiftOrder(db, order1.id, {
    created: daysAgo(5), paid: daysAgo(5), shipped: daysAgo(4), completed: daysAgo(2),
    aftersaleCreated: daysAgo(1, 20), aftersaleHandled: daysAgo(1, 8),
  });

  const order2 = createOrder(db, userIds.zhouyuan, {
    source: 'buy_now',
    items: [
      { sku_id: skuId(db, 'menghai-shu', '357g/饼'), qty: 1 },
      { sku_id: skuId(db, 'shu-longzhu', '8g×20颗'), qty: 1 },
    ],
    address_id: addressIds.zhouyuan,
    remark: '演示订单：熟普日常装',
    client_token: 'seed-order-2',
  }).order;
  payOrder(db, userIds.zhouyuan, order2.id);
  shipOrder(db, order2.id, { company_code: 'ZTO', tracking_no: 'ZTO9876543210', note: '中通快递' });
  createAftersale(db, userIds.zhouyuan, order2.id, {
    type: 'return',
    reason: '茶饼外包装有轻微压痕',
    description: '希望补发外包装或更换一饼。',
  });
  shiftOrder(db, order2.id, {
    created: daysAgo(1), paid: daysAgo(1), shipped: daysAgo(0, 4),
    aftersaleCreated: daysAgo(0, 5),
  });

  const order3 = createOrder(db, userIds.zhouyuan, {
    source: 'buy_now',
    items: [{ sku_id: skuId(db, 'yeshuang-hong', '100g/罐'), qty: 1 }],
    address_id: addressIds.zhouyuan,
    remark: '演示订单：待发货',
    client_token: 'seed-order-3',
  }).order;
  payOrder(db, userIds.zhouyuan, order3.id);
  shiftOrder(db, order3.id, { created: daysAgo(0, 3), paid: daysAgo(0, 3) });

  const order4 = createOrder(db, userIds.chenmo, {
    source: 'buy_now',
    items: [{ sku_id: skuId(db, 'yueguangbai', '357g/饼'), qty: 2 }],
    address_id: addressIds.chenmo,
    remark: '演示订单：待付款',
    client_token: 'seed-order-4',
  }).order;
  shiftOrder(db, order4.id, { created: daysAgo(0, 1) });

  const order5 = createOrder(db, userIds.chenmo, {
    source: 'buy_now',
    items: [{ sku_id: skuId(db, 'longzhu-tiyan', '体验装'), qty: 1 }],
    address_id: addressIds.chenmo,
    remark: '演示订单：已取消',
    client_token: 'seed-order-5',
  }).order;
  cancelOrder(db, userIds.chenmo, order5.id, { reason: '演示：改变购买计划' });
  shiftOrder(db, order5.id, { created: daysAgo(6), cancelled: daysAgo(6) });

  // Two enterprises, one contact explicitly linked to the retail customer 林清.
  const inquiry1 = submitInquiry(db, userIds.linqing, {
    enterprise_name: '昆明云岭文旅有限公司',
    contact_name: '林清',
    phone: '13800001111',
    email: 'linqing@yunling-demo.cn',
    type: 'gift',
    quantity_text: '200 份',
    budget_cents: 8000000,
    expected_date: addDaysIso(20).slice(0, 10),
    message: '中秋员工礼赠，希望定制企业腰封与祝福卡，分两批送至昆明与大理。',
    items: [{ product_id: skuIdProduct(db, 'siwei-lihe'), qty: 200, spec_text: '礼盒装' }],
    client_token: 'seed-inquiry-1',
  }).inquiry;
  followUpInquiry(db, inquiry1.id, {
    status: 'contacted',
    content: '已电话沟通，确认中秋前 20 天交付，腰封设计稿待客户确认。',
  });
  const enterprise1 = db.prepare(`
    SELECT e.* FROM enterprises e JOIN enterprise_contacts c ON c.enterprise_id = e.id WHERE c.phone = '13800001111'
  `).get();
  if (enterprise1) {
    db.prepare(`
      UPDATE enterprises SET level = 'A', industry = '文旅', address = '昆明市盘龙区北京路 1088 号',
        tags = ?, remark = '重点企业客户，节礼与员工福利需求稳定。', updated_at = ? WHERE id = ?
    `).run(tagsToDb(['文旅', '节礼', '重点客户']), ts, enterprise1.id);
    db.prepare("UPDATE enterprise_contacts SET title = '采购经理', updated_at = ? WHERE phone = '13800001111'").run(ts);
  }

  const inquiry2 = submitInquiry(db, userIds.chenmo, {
    enterprise_name: '云南山间茶事贸易有限公司',
    contact_name: '陈默',
    phone: '13700003333',
    email: 'chenmo@shanjian-demo.cn',
    type: 'bulk',
    quantity_text: '50 饼',
    budget_cents: 2000000,
    expected_date: addDaysIso(10).slice(0, 10),
    message: '长期渠道合作，首批希望先寄样，确认口感后签年度供货。',
    items: [{ product_id: skuIdProduct(db, 'menghai-shu'), qty: 50, spec_text: '357g/饼' }],
    client_token: 'seed-inquiry-2',
  }).inquiry;
  followUpInquiry(db, inquiry2.id, {
    status: 'quoted',
    content: '已发送首批 50 饼报价与寄样清单，等待客户确认。',
  });
  const enterprise2 = db.prepare(`
    SELECT e.* FROM enterprises e JOIN enterprise_contacts c ON c.enterprise_id = e.id WHERE c.phone = '13700003333'
  `).get();
  if (enterprise2) {
    db.prepare(`
      UPDATE enterprises SET level = 'B', industry = '茶叶贸易', address = '大理市大理镇人民路 88 号',
        tags = ?, remark = '渠道客户，关注批量供货与年度合作。', updated_at = ? WHERE id = ?
    `).run(tagsToDb(['渠道', '批发']), ts, enterprise2.id);
    db.prepare("UPDATE enterprise_contacts SET title = '采购主管', updated_at = ? WHERE phone = '13700003333'").run(ts);
  }

  addCrmRecord(db, 'personal', userIds.linqing, 'service', '已完成中秋礼盒需求首轮沟通，等待腰封设计确认。');
  addCrmRecord(db, 'personal', userIds.zhouyuan, 'note', '偏好勐海熟普与龙珠，建议秋冬推荐煮饮搭配。');
  addCrmRecord(db, 'personal', userIds.chenmo, 'follow_up', '询价后需安排寄样，关注年度供货价格。');
  addCrmRecord(db, 'enterprise', enterprise1.id, 'note', '中秋节点重点跟进，可提供定制腰封与两地址分送。');
  addCrmRecord(db, 'enterprise', enterprise2.id, 'note', '首批 50 饼报价已发出，等待寄样地址。');

  // Spread CRM record times so the timeline reads naturally.
  db.prepare(`
    UPDATE crm_records SET created_at = ? WHERE subject_type = 'personal' AND subject_id = ? AND type = 'service'
  `).run(daysAgo(1), userIds.linqing);
  db.prepare(`
    UPDATE inquiries SET created_at = ?, updated_at = ? WHERE id = ?
  `).run(daysAgo(3), daysAgo(2), inquiry1.id);
  db.prepare(`
    UPDATE inquiries SET created_at = ?, updated_at = ? WHERE id = ?
  `).run(daysAgo(2), daysAgo(1), inquiry2.id);

  setMeta(db, 'demo_seeded', '1');
}

function skuIdProduct(db, slug) {
  const row = db.prepare('SELECT id FROM products WHERE slug = ?').get(slug);
  if (!row) throw new Error(`Seed product not found: ${slug}`);
  return row.id;
}

export function seed(db) {
  const productCount = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (productCount === 0) {
    seedBase(db);
  }
  try {
    seedDemo(db);
  } catch (error) {
    console.warn('[seed] demo data skipped:', error.message);
  }
  setMeta(db, 'seed_version', SEED_VERSION);
}
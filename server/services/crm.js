import {
  errors,
  nowIso,
  inquiryNo,
  intValue,
  strValue,
  optionalStr,
  assertOneOf,
  pagination,
  escapeLike,
  normalizeName,
  parseTags,
  tagsToDb,
  tagsFromDb,
  startOfTodayIso,
  localDateKey,
  requirePhone,
} from '../util.js';
import { withTransaction } from '../tx.js';
import { listUserOrders } from './orders.js';

export const INQUIRY_TYPES = ['bulk', 'gift', 'other'];
export const INQUIRY_STATUSES = ['new', 'contacted', 'quoted', 'won', 'lost'];
export const CRM_RECORD_TYPES = ['note', 'service', 'follow_up', 'call', 'inquiry', 'system'];

function inquiryTypeLabel(type) {
  return { bulk: '批量采购', gift: '节礼定制', other: '其他需求' }[type] || type;
}

function enterpriseForInquiry(db, row) {
  return {
    id: row.enterprise_id,
    name: row.enterprise_name,
    level: row.enterprise_level,
    tags: tagsFromDb(row.enterprise_tags),
  };
}

function contactForInquiry(row) {
  return {
    id: row.contact_id,
    name: row.contact_name || row.contact_person_name,
    title: row.contact_title,
    phone: row.contact_phone || row.contact_person_phone,
    email: row.contact_email,
    userId: row.contact_user_id,
    currentName: row.contact_person_name,
    currentPhone: row.contact_person_phone,
  };
}

function publicInquiry(row) {
  return {
    id: row.id,
    inquiryNo: row.inquiry_no,
    type: row.type,
    typeLabel: inquiryTypeLabel(row.type),
    status: row.status,
    enterpriseName: row.enterprise_name,
    contactName: row.contact_name || row.contact_person_name,
    createdAt: row.created_at,
  };
}

// The customer-facing view of their own inquiry. Follow-up notes written by
// staff stay in the admin CRM; customers see status, their submitted details
// and the items they asked about.
function myInquiry(db, row) {
  return Object.assign({}, publicInquiry(row), {
    enterpriseId: row.enterprise_id,
    quantityText: row.quantity_text,
    budgetCents: row.budget_cents,
    expectedDate: row.expected_date,
    message: row.message,
    updatedAt: row.updated_at,
    items: db.prepare(`
      SELECT id, product_id, product_name, spec_text, qty
      FROM inquiry_items WHERE inquiry_id = ? ORDER BY id
    `).all(row.id).map((item) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      specText: item.spec_text,
      qty: item.qty,
    })),
  });
}

function inquiryDetail(db, row) {
  return {
    id: row.id,
    inquiryNo: row.inquiry_no,
    type: row.type,
    typeLabel: inquiryTypeLabel(row.type),
    status: row.status,
    quantityText: row.quantity_text,
    budgetCents: row.budget_cents,
    expectedDate: row.expected_date,
    message: row.message,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    enterprise: enterpriseForInquiry(db, row),
    contact: contactForInquiry(row),
    user: { id: row.user_id, nickname: row.user_nickname, phone: row.user_phone },
    items: db.prepare(`
      SELECT id, product_id, product_name, spec_text, qty
      FROM inquiry_items WHERE inquiry_id = ? ORDER BY id
    `).all(row.id).map((item) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      specText: item.spec_text,
      qty: item.qty,
    })),
    records: db.prepare(`
      SELECT id, type, content, created_at FROM crm_records
      WHERE subject_type = 'enterprise' AND subject_id = ?
      ORDER BY created_at DESC LIMIT 20
    `).all(row.enterprise_id).map((record) => ({
      id: record.id,
      type: record.type,
      content: record.content,
      createdAt: record.created_at,
    })),
  };
}

function inquiryRowById(db, id) {
  return db.prepare(`
    SELECT i.*, e.name AS enterprise_name, e.level AS enterprise_level, e.tags AS enterprise_tags,
           c.name AS contact_person_name, c.title AS contact_title, c.phone AS contact_person_phone,
           c.email AS contact_email, c.user_id AS contact_user_id,
           u.nickname AS user_nickname, u.phone AS user_phone
    FROM inquiries i
    JOIN enterprises e ON e.id = i.enterprise_id
    JOIN enterprise_contacts c ON c.id = i.contact_id
    JOIN users u ON u.id = i.user_id
    WHERE i.id = ?
  `).get(id);
}

function insertInquiryItems(db, inquiryId, rawItems) {
  if (!Array.isArray(rawItems) || !rawItems.length) return;
  if (rawItems.length > 20) throw errors.validation('意向商品最多选择 20 项');
  for (const item of rawItems) {
    let productName = optionalStr(item.product_name || item.productName, '商品名称', { max: 100 });
    let productId = null;
    if (item.product_id || item.productId) {
      productId = intValue(item.product_id || item.productId, '商品', { min: 1 });
      const product = db.prepare('SELECT id, name FROM products WHERE id = ?').get(productId);
      if (!product) throw errors.validation('意向商品不存在');
      productName = product.name;
    }
    if (!productName) continue;
    const specText = optionalStr(item.spec_text || item.specText, '规格说明', { max: 60 });
    let qty = null;
    if (item.qty !== undefined && item.qty !== null && item.qty !== '') {
      qty = intValue(item.qty, '意向数量', { min: 1, max: 1000000 });
    }
    db.prepare(`
      INSERT INTO inquiry_items (inquiry_id, product_id, product_name, spec_text, qty)
      VALUES (?, ?, ?, ?, ?)
    `).run(inquiryId, productId, productName, specText, qty);
  }
}

export function submitInquiry(db, userId, input) {
  const clientToken = strValue(input.client_token, '提交标识', { min: 8, max: 120 });
  const existing = db.prepare('SELECT id FROM inquiries WHERE client_token = ?').get(clientToken);
  if (existing) {
    const row = inquiryRowById(db, existing.id);
    if (row.user_id !== userId) throw errors.conflict('提交标识冲突');
    return { inquiry: publicInquiry(row), idempotent: true };
  }
  const enterpriseName = strValue(input.enterprise_name || input.enterpriseName, '企业名称', { min: 2, max: 100 });
  const contactName = strValue(input.contact_name || input.contactName, '联系人', { min: 2, max: 30 });
  const phone = requirePhone(input.phone, '联系电话');
  const email = optionalStr(input.email, '邮箱', { max: 100 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw errors.validation('邮箱格式不正确');
  const type = assertOneOf(input.type, INQUIRY_TYPES, '采购类型');
  const quantityText = optionalStr(input.quantity_text || input.quantityText, '采购数量', { max: 100 });
  const budgetRaw = input.budget_cents !== undefined ? input.budget_cents : input.budgetCents;
  const budgetCents = budgetRaw === undefined || budgetRaw === null || budgetRaw === ''
    ? null
    : intValue(budgetRaw, '预算', { min: 0, max: 100000000 });
  const expectedDate = optionalStr(input.expected_date || input.expectedDate, '期望交期', { max: 10 });
  if (expectedDate && !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)) throw errors.validation('期望交期格式应为 YYYY-MM-DD');
  const message = optionalStr(input.message, '需求说明', { max: 1000 });
  const nameKey = normalizeName(enterpriseName);

  try {
    return withTransaction(db, () => {
      const duplicate = db.prepare('SELECT id FROM inquiries WHERE client_token = ?').get(clientToken);
      if (duplicate) {
        const row = inquiryRowById(db, duplicate.id);
        return { inquiry: publicInquiry(row), idempotent: true };
      }
      const ts = nowIso();
      let enterprise = db.prepare('SELECT * FROM enterprises WHERE name_key = ?').get(nameKey);
      if (!enterprise) {
        const info = db.prepare(`
          INSERT INTO enterprises (name, name_key, level, industry, address, tags, remark, created_at, updated_at)
          VALUES (?, ?, 'B', '', '', '[]', '', ?, ?)
        `).run(enterpriseName, nameKey, ts, ts);
        enterprise = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(Number(info.lastInsertRowid));
      } else {
        db.prepare('UPDATE enterprises SET updated_at = ? WHERE id = ?').run(ts, enterprise.id);
      }

      let contact = db.prepare('SELECT * FROM enterprise_contacts WHERE enterprise_id = ? AND phone = ?')
        .get(enterprise.id, phone);
      if (!contact) {
        const count = db.prepare('SELECT COUNT(*) AS n FROM enterprise_contacts WHERE enterprise_id = ?').get(enterprise.id).n;
        const info = db.prepare(`
          INSERT INTO enterprise_contacts
            (enterprise_id, user_id, name, title, phone, email, wechat, is_primary, created_at, updated_at)
          VALUES (?, ?, ?, '', ?, ?, '', ?, ?, ?)
        `).run(enterprise.id, userId, contactName, phone, email, count === 0 ? 1 : 0, ts, ts);
        contact = db.prepare('SELECT * FROM enterprise_contacts WHERE id = ?').get(Number(info.lastInsertRowid));
      } else {
        const linkedUserId = contact.user_id || userId;
        db.prepare(`
          UPDATE enterprise_contacts SET name = ?, email = CASE WHEN ? <> '' THEN ? ELSE email END,
            user_id = ?, updated_at = ? WHERE id = ?
        `).run(contactName, email, email, linkedUserId, ts, contact.id);
      }

      const no = inquiryNo();
      const info = db.prepare(`
        INSERT INTO inquiries
          (inquiry_no, enterprise_id, contact_id, user_id, type, quantity_text, budget_cents, expected_date,
           message, contact_name, contact_phone, status, source, client_token, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'miniprogram', ?, ?, ?)
      `).run(
        no, enterprise.id, contact.id, userId, type, quantityText, budgetCents, expectedDate || null,
        message, contactName, phone, clientToken, ts, ts,
      );
      const inquiryId = Number(info.lastInsertRowid);
      insertInquiryItems(db, inquiryId, input.items);
      db.prepare(`
        INSERT INTO crm_records (subject_type, subject_id, type, content, admin_id, created_at)
        VALUES ('enterprise', ?, 'inquiry', ?, NULL, ?)
      `).run(enterprise.id, `小程序提交${inquiryTypeLabel(type)}询价，单号 ${no}`, ts);

      const row = inquiryRowById(db, inquiryId);
      return { inquiry: publicInquiry(row), idempotent: false };
    });
  } catch (err) {
    const duplicate = db.prepare('SELECT id FROM inquiries WHERE client_token = ?').get(clientToken);
    if (duplicate) {
      const row = inquiryRowById(db, duplicate.id);
      if (row.user_id === userId) return { inquiry: publicInquiry(row), idempotent: true };
    }
    throw err;
  }
}

export function listMyInquiries(db, userId) {
  return db.prepare(`
    SELECT i.*, e.name AS enterprise_name,
           c.name AS contact_person_name, c.phone AS contact_person_phone
    FROM inquiries i
    JOIN enterprises e ON e.id = i.enterprise_id
    JOIN enterprise_contacts c ON c.id = i.contact_id
    WHERE i.user_id = ? ORDER BY i.created_at DESC LIMIT 50
  `).all(userId).map((row) => myInquiry(db, row));
}

export function linkedEnterprisesForUser(db, userId) {
  return db.prepare(`
    SELECT c.id AS contact_id, c.name AS contact_name, c.title, c.phone,
           e.id AS enterprise_id, e.name AS enterprise_name, e.level
    FROM enterprise_contacts c
    JOIN enterprises e ON e.id = c.enterprise_id
    WHERE c.user_id = ?
    ORDER BY c.id DESC
  `).all(userId).map((row) => ({
    contactId: row.contact_id,
    contactName: row.contact_name,
    title: row.title,
    phone: row.phone,
    enterpriseId: row.enterprise_id,
    enterpriseName: row.enterprise_name,
    level: row.level,
  }));
}

export function addCrmRecord(db, subjectType, subjectId, type, content, adminId = null) {
  assertOneOf(subjectType, ['personal', 'enterprise'], '客户类型');
  const recordType = assertOneOf(type, CRM_RECORD_TYPES, '记录类型');
  const text = strValue(content, '记录内容', { min: 1, max: 1000 });
  if (subjectType === 'personal') {
    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(subjectId);
    if (!user) throw errors.notFound('个人客户不存在');
  } else {
    const enterprise = db.prepare('SELECT id FROM enterprises WHERE id = ?').get(subjectId);
    if (!enterprise) throw errors.notFound('企业客户不存在');
  }
  const ts = nowIso();
  db.prepare(`
    INSERT INTO crm_records (subject_type, subject_id, type, content, admin_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(subjectType, subjectId, recordType, text, adminId, ts);
  return { id: db.prepare('SELECT last_insert_rowid() AS id').get().id, type: recordType, content: text, createdAt: ts };
}

export function listPersonalCustomers(db, query = {}) {
  const { page, pageSize, limit, offset } = pagination(query);
  const where = [];
  const params = [];
  if (query.q) {
    const like = `%${escapeLike(String(query.q).trim())}%`;
    where.push(`(u.nickname LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\' OR u.remark LIKE ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  if (query.tag) {
    where.push(`u.tags LIKE ? ESCAPE '\\'`);
    params.push(`%"${escapeLike(query.tag)}"%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM users u ${whereSql}`).get(...params).n;
  const rows = db.prepare(`
    SELECT u.*,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
      (SELECT COALESCE(SUM(o.total_cents),0) FROM orders o
        WHERE o.user_id = u.id AND o.payment_status = 'paid' AND o.status <> 'cancelled') AS total_spend_cents,
      (SELECT MAX(o.created_at) FROM orders o WHERE o.user_id = u.id) AS last_order_at,
      (SELECT COUNT(*) FROM enterprise_contacts c WHERE c.user_id = u.id) AS linked_contact_count
    FROM users u
    ${whereSql}
    ORDER BY u.last_seen_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return {
    items: rows.map((row) => ({
      id: row.id,
      nickname: row.nickname,
      phone: row.phone,
      tags: tagsFromDb(row.tags),
      remark: row.remark,
      source: row.source,
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
      orderCount: Number(row.order_count || 0),
      totalSpendCents: Number(row.total_spend_cents || 0),
      lastOrderAt: row.last_order_at,
      linkedContactCount: Number(row.linked_contact_count || 0),
    })),
    total,
    page,
    pageSize,
  };
}

export function getPersonalCustomerDetail(db, userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw errors.notFound('个人客户不存在');
  const orders = listUserOrders(db, userId, { page: 1, page_size: 20, status: 'all' });
  const addresses = db.prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC').all(userId)
    .map((row) => ({
      id: row.id,
      receiver: row.receiver,
      phone: row.phone,
      province: row.province,
      city: row.city,
      district: row.district,
      detail: row.detail,
      isDefault: !!row.is_default,
      full: `${row.province}${row.city}${row.district}${row.detail}`,
    }));
  const spend = db.prepare(`
    SELECT COALESCE(SUM(total_cents),0) AS total FROM orders
    WHERE user_id = ? AND payment_status = 'paid' AND status <> 'cancelled'
  `).get(userId).total;
  const records = db.prepare(`
    SELECT id, type, content, created_at FROM crm_records
    WHERE subject_type = 'personal' AND subject_id = ?
    ORDER BY created_at DESC LIMIT 50
  `).all(userId).map((row) => ({ id: row.id, type: row.type, content: row.content, createdAt: row.created_at }));
  return {
    user: {
      id: user.id,
      nickname: user.nickname,
      phone: user.phone,
      tags: tagsFromDb(user.tags),
      remark: user.remark,
      source: user.source,
      createdAt: user.created_at,
      lastSeenAt: user.last_seen_at,
    },
    stats: { orderCount: orders.total, totalSpendCents: Number(spend || 0), linkedContacts: linkedEnterprisesForUser(db, userId).length },
    orders: orders.items,
    addresses,
    records,
    linkedEnterprises: linkedEnterprisesForUser(db, userId),
  };
}

export function updatePersonalCustomer(db, userId, input) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw errors.notFound('个人客户不存在');
  const nickname = input.nickname === undefined ? user.nickname : strValue(input.nickname, '昵称', { min: 1, max: 30 });
  let phone = user.phone;
  if (input.phone !== undefined) {
    const value = String(input.phone || '').trim();
    phone = value ? requirePhone(value) : '';
  }
  const tags = input.tags === undefined ? tagsFromDb(user.tags) : parseTags(input.tags);
  const remark = input.remark === undefined ? user.remark : optionalStr(input.remark, '备注', { max: 500 });
  db.prepare('UPDATE users SET nickname = ?, phone = ?, tags = ?, remark = ? WHERE id = ?')
    .run(nickname, phone, tagsToDb(tags), remark, userId);
  return getPersonalCustomerDetail(db, userId);
}

export function listAdminInquiries(db, query = {}) {
  const { page, pageSize, limit, offset } = pagination(query);
  const where = [];
  const params = [];
  const status = query.status || 'all';
  if (status !== 'all') {
    assertOneOf(status, INQUIRY_STATUSES, '询价状态');
    where.push('i.status = ?');
    params.push(status);
  }
  if (query.q) {
    const like = `%${escapeLike(String(query.q).trim())}%`;
    where.push(`(i.inquiry_no LIKE ? ESCAPE '\\' OR e.name LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\')`);
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`
    SELECT COUNT(*) AS n FROM inquiries i
    JOIN enterprises e ON e.id = i.enterprise_id
    JOIN enterprise_contacts c ON c.id = i.contact_id
    ${whereSql}
  `).get(...params).n;
  const rows = db.prepare(`
    SELECT i.*, e.name AS enterprise_name, e.level AS enterprise_level, e.tags AS enterprise_tags,
           c.name AS contact_person_name, c.title AS contact_title, c.phone AS contact_person_phone,
           c.email AS contact_email, c.user_id AS contact_user_id,
           u.nickname AS user_nickname, u.phone AS user_phone
    FROM inquiries i
    JOIN enterprises e ON e.id = i.enterprise_id
    JOIN enterprise_contacts c ON c.id = i.contact_id
    JOIN users u ON u.id = i.user_id
    ${whereSql}
    ORDER BY i.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return {
    items: rows.map((row) => ({
      id: row.id,
      inquiryNo: row.inquiry_no,
      type: row.type,
      typeLabel: inquiryTypeLabel(row.type),
      status: row.status,
      enterprise: { id: row.enterprise_id, name: row.enterprise_name, level: row.enterprise_level },
      contact: {
        id: row.contact_id,
        name: row.contact_person_name,
        phone: row.contact_person_phone,
        submittedName: row.contact_name,
        submittedPhone: row.contact_phone,
      },
      user: { id: row.user_id, nickname: row.user_nickname, phone: row.user_phone },
      quantityText: row.quantity_text,
      budgetCents: row.budget_cents,
      expectedDate: row.expected_date,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
    total,
    page,
    pageSize,
  };
}

export function getInquiryDetail(db, inquiryId) {
  const row = inquiryRowById(db, inquiryId);
  if (!row) throw errors.notFound('询价单不存在');
  return inquiryDetail(db, row);
}

export function followUpInquiry(db, inquiryId, input, adminId = null) {
  const row = inquiryRowById(db, inquiryId);
  if (!row) throw errors.notFound('询价单不存在');
  const status = input.status === undefined || input.status === '' ? null : assertOneOf(input.status, INQUIRY_STATUSES, '询价状态');
  const content = optionalStr(input.content, '跟进内容', { max: 500 });
  if (!status && !content) throw errors.validation('请填写跟进内容或选择新的状态');
  const ts = nowIso();
  withTransaction(db, () => {
    if (status) db.prepare('UPDATE inquiries SET status = ?, updated_at = ? WHERE id = ?').run(status, ts, inquiryId);
    else db.prepare('UPDATE inquiries SET updated_at = ? WHERE id = ?').run(ts, inquiryId);
    const parts = [];
    if (status) {
      const label = { new: '新询价', contacted: '已联系', quoted: '已报价', won: '已成交', lost: '已流失' }[status] || status;
      parts.push(`询价状态更新为「${label}」`);
    }
    if (content) parts.push(content);
    db.prepare(`
      INSERT INTO crm_records (subject_type, subject_id, type, content, admin_id, created_at)
      VALUES ('enterprise', ?, 'follow_up', ?, ?, ?)
    `).run(row.enterprise_id, `询价 ${row.inquiry_no}：${parts.join('；')}`, adminId, ts);
  });
  return getInquiryDetail(db, inquiryId);
}

export function listEnterprises(db, query = {}) {
  const { page, pageSize, limit, offset } = pagination(query);
  const where = [];
  const params = [];
  if (query.q) {
    const like = `%${escapeLike(String(query.q).trim())}%`;
    where.push(`(e.name LIKE ? ESCAPE '\\' OR EXISTS (
      SELECT 1 FROM enterprise_contacts c WHERE c.enterprise_id = e.id
      AND (c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\')
    ))`);
    params.push(like, like, like);
  }
  if (query.level) {
    assertOneOf(query.level, ['A', 'B', 'C'], '企业等级');
    where.push('e.level = ?');
    params.push(query.level);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM enterprises e ${whereSql}`).get(...params).n;
  const rows = db.prepare(`
    SELECT e.*,
      (SELECT COUNT(*) FROM enterprise_contacts c WHERE c.enterprise_id = e.id) AS contact_count,
      (SELECT COUNT(*) FROM inquiries i WHERE i.enterprise_id = e.id) AS inquiry_count,
      (SELECT MAX(created_at) FROM crm_records r WHERE r.subject_type = 'enterprise' AND r.subject_id = e.id) AS last_record_at,
      (SELECT status FROM inquiries i WHERE i.enterprise_id = e.id ORDER BY i.created_at DESC LIMIT 1) AS latest_inquiry_status
    FROM enterprises e
    ${whereSql}
    ORDER BY e.updated_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  return {
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      level: row.level,
      industry: row.industry,
      address: row.address,
      tags: tagsFromDb(row.tags),
      remark: row.remark,
      contactCount: Number(row.contact_count || 0),
      inquiryCount: Number(row.inquiry_count || 0),
      latestInquiryStatus: row.latest_inquiry_status,
      lastRecordAt: row.last_record_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
    total,
    page,
    pageSize,
  };
}

export function getEnterpriseDetail(db, enterpriseId) {
  const enterprise = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId);
  if (!enterprise) throw errors.notFound('企业客户不存在');
  const contacts = db.prepare(`
    SELECT c.*, u.nickname AS linked_nickname, u.phone AS linked_phone
    FROM enterprise_contacts c LEFT JOIN users u ON u.id = c.user_id
    WHERE c.enterprise_id = ? ORDER BY c.is_primary DESC, c.id
  `).all(enterpriseId).map((row) => ({
    id: row.id,
    enterpriseId: row.enterprise_id,
    userId: row.user_id,
    name: row.name,
    title: row.title,
    phone: row.phone,
    email: row.email,
    wechat: row.wechat,
    isPrimary: !!row.is_primary,
    createdAt: row.created_at,
    linkedUser: row.user_id ? { id: row.user_id, nickname: row.linked_nickname, phone: row.linked_phone } : null,
  }));
  const inquiries = db.prepare(`
    SELECT i.*, c.name AS contact_person_name, c.phone AS contact_person_phone
    FROM inquiries i JOIN enterprise_contacts c ON c.id = i.contact_id
    WHERE i.enterprise_id = ? ORDER BY i.created_at DESC LIMIT 50
  `).all(enterpriseId).map((row) => ({
    id: row.id,
    inquiryNo: row.inquiry_no,
    type: row.type,
    typeLabel: inquiryTypeLabel(row.type),
    status: row.status,
    quantityText: row.quantity_text,
    budgetCents: row.budget_cents,
    expectedDate: row.expected_date,
    message: row.message,
    contactName: row.contact_person_name,
    contactPhone: row.contact_person_phone,
    submittedContactName: row.contact_name,
    submittedContactPhone: row.contact_phone,
    createdAt: row.created_at,
  }));
  const records = db.prepare(`
    SELECT id, type, content, created_at FROM crm_records
    WHERE subject_type = 'enterprise' AND subject_id = ?
    ORDER BY created_at DESC LIMIT 50
  `).all(enterpriseId).map((row) => ({ id: row.id, type: row.type, content: row.content, createdAt: row.created_at }));
  return {
    enterprise: {
      id: enterprise.id,
      name: enterprise.name,
      level: enterprise.level,
      industry: enterprise.industry,
      address: enterprise.address,
      tags: tagsFromDb(enterprise.tags),
      remark: enterprise.remark,
      createdAt: enterprise.created_at,
      updatedAt: enterprise.updated_at,
    },
    contacts,
    inquiries,
    records,
    stats: {
      contactCount: contacts.length,
      inquiryCount: Number(db.prepare('SELECT COUNT(*) AS n FROM inquiries WHERE enterprise_id = ?').get(enterpriseId).n || 0),
      linkedCustomerCount: contacts.filter((contact) => contact.userId).length,
    },
  };
}

function enterpriseInput(db, input, existing = null) {
  const name = input.name === undefined && existing ? existing.name : strValue(input.name, '企业名称', { min: 2, max: 100 });
  const level = input.level === undefined && existing ? existing.level : assertOneOf(input.level || 'B', ['A', 'B', 'C'], '企业等级');
  const industry = input.industry === undefined && existing ? existing.industry : optionalStr(input.industry, '行业', { max: 100 });
  const address = input.address === undefined && existing ? existing.address : optionalStr(input.address, '企业地址', { max: 200 });
  const tags = input.tags === undefined && existing ? tagsFromDb(existing.tags) : parseTags(input.tags);
  const remark = input.remark === undefined && existing ? existing.remark : optionalStr(input.remark, '备注', { max: 500 });
  return { name, nameKey: normalizeName(name), level, industry, address, tags, remark };
}

export function createEnterprise(db, input) {
  const data = enterpriseInput(db, input);
  const ts = nowIso();
  try {
    const info = db.prepare(`
      INSERT INTO enterprises (name, name_key, level, industry, address, tags, remark, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(data.name, data.nameKey, data.level, data.industry, data.address, tagsToDb(data.tags), data.remark, ts, ts);
    return getEnterpriseDetail(db, Number(info.lastInsertRowid));
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) throw errors.conflict('同名企业已存在');
    throw err;
  }
}

export function updateEnterprise(db, enterpriseId, input) {
  const existing = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId);
  if (!existing) throw errors.notFound('企业客户不存在');
  const data = enterpriseInput(db, input, existing);
  try {
    db.prepare(`
      UPDATE enterprises SET name = ?, name_key = ?, level = ?, industry = ?, address = ?, tags = ?, remark = ?, updated_at = ?
      WHERE id = ?
    `).run(data.name, data.nameKey, data.level, data.industry, data.address, tagsToDb(data.tags), data.remark, nowIso(), enterpriseId);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) throw errors.conflict('同名企业已存在');
    throw err;
  }
  return getEnterpriseDetail(db, enterpriseId);
}

function contactInput(db, input, existing = null) {
  const name = input.name === undefined && existing ? existing.name : strValue(input.name, '联系人姓名', { min: 1, max: 30 });
  const phone = input.phone === undefined && existing ? existing.phone : requirePhone(input.phone, '联系人电话');
  const title = input.title === undefined && existing ? existing.title : optionalStr(input.title, '职位', { max: 50 });
  const email = input.email === undefined && existing ? existing.email : optionalStr(input.email, '邮箱', { max: 100 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw errors.validation('邮箱格式不正确');
  const wechat = input.wechat === undefined && existing ? existing.wechat : optionalStr(input.wechat, '微信', { max: 50 });
  let isPrimary = existing ? existing.is_primary : 0;
  if (input.is_primary !== undefined) isPrimary = input.is_primary ? 1 : 0;
  let userId = existing ? existing.user_id : null;
  if (input.user_id !== undefined) {
    if (input.user_id === null || input.user_id === '' || input.user_id === 0) userId = null;
    else {
      userId = intValue(input.user_id, '关联个人客户', { min: 1 });
      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
      if (!user) throw errors.validation('关联的个人客户不存在');
    }
  }
  return { name, phone, title, email, wechat, isPrimary, userId };
}

export function addContact(db, enterpriseId, input) {
  const enterprise = db.prepare('SELECT id FROM enterprises WHERE id = ?').get(enterpriseId);
  if (!enterprise) throw errors.notFound('企业客户不存在');
  const data = contactInput(db, input);
  const ts = nowIso();
  try {
    withTransaction(db, () => {
      if (data.isPrimary) db.prepare('UPDATE enterprise_contacts SET is_primary = 0 WHERE enterprise_id = ?').run(enterpriseId);
      db.prepare(`
        INSERT INTO enterprise_contacts
          (enterprise_id, user_id, name, title, phone, email, wechat, is_primary, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(enterpriseId, data.userId, data.name, data.title, data.phone, data.email, data.wechat, data.isPrimary, ts, ts);
      db.prepare('UPDATE enterprises SET updated_at = ? WHERE id = ?').run(ts, enterpriseId);
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) throw errors.conflict('该企业下已存在相同手机号的联系人');
    throw err;
  }
  return getEnterpriseDetail(db, enterpriseId);
}

export function updateContact(db, contactId, input) {
  const existing = db.prepare('SELECT * FROM enterprise_contacts WHERE id = ?').get(contactId);
  if (!existing) throw errors.notFound('联系人不存在');
  const data = contactInput(db, input, existing);
  try {
    withTransaction(db, () => {
      if (data.isPrimary) db.prepare('UPDATE enterprise_contacts SET is_primary = 0 WHERE enterprise_id = ?').run(existing.enterprise_id);
      db.prepare(`
        UPDATE enterprise_contacts
        SET user_id = ?, name = ?, title = ?, phone = ?, email = ?, wechat = ?, is_primary = ?, updated_at = ?
        WHERE id = ?
      `).run(data.userId, data.name, data.title, data.phone, data.email, data.wechat, data.isPrimary, nowIso(), contactId);
      db.prepare('UPDATE enterprises SET updated_at = ? WHERE id = ?').run(nowIso(), existing.enterprise_id);
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) throw errors.conflict('该企业下已存在相同手机号的联系人');
    throw err;
  }
  return getEnterpriseDetail(db, existing.enterprise_id);
}

export function deleteContact(db, contactId) {
  const existing = db.prepare('SELECT * FROM enterprise_contacts WHERE id = ?').get(contactId);
  if (!existing) throw errors.notFound('联系人不存在');
  const inquiryCount = db.prepare('SELECT COUNT(*) AS n FROM inquiries WHERE contact_id = ?').get(contactId).n;
  if (inquiryCount > 0) throw errors.conflict('该联系人有关联询价，不能删除，可将联系人改名或停用');
  withTransaction(db, () => {
    db.prepare('DELETE FROM enterprise_contacts WHERE id = ?').run(contactId);
    if (existing.is_primary) {
      const next = db.prepare('SELECT id FROM enterprise_contacts WHERE enterprise_id = ? ORDER BY id LIMIT 1').get(existing.enterprise_id);
      if (next) db.prepare('UPDATE enterprise_contacts SET is_primary = 1 WHERE id = ?').run(next.id);
    }
    db.prepare('UPDATE enterprises SET updated_at = ? WHERE id = ?').run(nowIso(), existing.enterprise_id);
  });
  return getEnterpriseDetail(db, existing.enterprise_id);
}

export function addEnterpriseRecord(db, enterpriseId, input, adminId) {
  return addCrmRecord(db, 'enterprise', enterpriseId, input.type || 'note', input.content, adminId);
}

export function addPersonalRecord(db, userId, input, adminId) {
  return addCrmRecord(db, 'personal', userId, input.type || 'service', input.content, adminId);
}

export function listCustomerOptions(db) {
  return db.prepare(`
    SELECT id, nickname, phone, tags FROM users ORDER BY last_seen_at DESC LIMIT 100
  `).all().map((row) => ({ id: row.id, nickname: row.nickname, phone: row.phone, tags: tagsFromDb(row.tags) }));
}

export function dashboardStats(db) {
  const today = startOfTodayIso();
  const count = (sql, ...params) => Number(db.prepare(sql).get(...params).n || 0);
  const todayOrders = count('SELECT COUNT(*) AS n FROM orders WHERE created_at >= ?', today);
  const todayRevenue = Number(db.prepare(`
    SELECT COALESCE(SUM(total_cents),0) AS n FROM orders
    WHERE paid_at >= ? AND payment_status = 'paid' AND status <> 'cancelled'
  `).get(today).n || 0);
  const pendingShipment = count("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending_shipment'");
  const pendingAftersales = count("SELECT COUNT(*) AS n FROM after_sales WHERE status IN ('pending','processing')");
  const openInquiries = count("SELECT COUNT(*) AS n FROM inquiries WHERE status IN ('new','contacted')");
  const lowStockCount = count(`
    SELECT COUNT(*) AS n FROM skus s JOIN products p ON p.id = s.product_id
    WHERE s.status = 'on' AND p.status = 'on' AND s.stock <= s.stock_warn
  `);
  const customers = count('SELECT COUNT(*) AS n FROM users');
  const enterprises = count('SELECT COUNT(*) AS n FROM enterprises');

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  const salesRows = db.prepare(`
    SELECT paid_at, total_cents FROM orders
    WHERE payment_status = 'paid' AND status <> 'cancelled' AND paid_at >= ?
  `).all(start.toISOString());
  const series = [];
  const index = new Map();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = localDateKey(d.toISOString());
    const item = { date: key, label: key.slice(5), revenueCents: 0, orders: 0 };
    series.push(item);
    index.set(key, item);
  }
  for (const row of salesRows) {
    const item = index.get(localDateKey(row.paid_at));
    if (item) {
      item.revenueCents += Number(row.total_cents);
      item.orders += 1;
    }
  }

  const recentOrders = db.prepare(`
    SELECT o.id, o.order_no, o.total_cents, o.status, o.created_at, u.nickname, u.phone
    FROM orders o JOIN users u ON u.id = o.user_id
    ORDER BY o.created_at DESC LIMIT 6
  `).all().map((row) => ({
    id: row.id,
    orderNo: row.order_no,
    totalCents: row.total_cents,
    status: row.status,
    createdAt: row.created_at,
    user: { nickname: row.nickname, phone: row.phone },
  }));

  const lowStock = db.prepare(`
    SELECT s.id AS sku_id, s.name AS sku_name, s.stock, s.stock_warn,
           p.id AS product_id, p.name AS product_name, p.cover_url
    FROM skus s JOIN products p ON p.id = s.product_id
    WHERE s.status = 'on' AND p.status = 'on' AND s.stock <= s.stock_warn
    ORDER BY s.stock ASC, s.id LIMIT 6
  `).all().map((row) => ({
    skuId: row.sku_id,
    skuName: row.sku_name,
    stock: row.stock,
    stockWarn: row.stock_warn,
    productId: row.product_id,
    productName: row.product_name,
    imageUrl: row.cover_url,
  }));

  return {
    todayOrders,
    todayRevenueCents: todayRevenue,
    pendingShipment,
    pendingAftersales,
    openInquiries,
    lowStockCount,
    customers,
    enterprises,
    salesSeries: series,
    recentOrders,
    lowStock,
  };
}

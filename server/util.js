import crypto from 'node:crypto';

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = {
  badRequest: (message = '请求参数有误', details = null) => new ApiError(400, 'BAD_REQUEST', message, details),
  validation: (message = '请求参数不合法', details = null) => new ApiError(400, 'VALIDATION', message, details),
  authRequired: () => new ApiError(401, 'AUTH_REQUIRED', '请先登录'),
  invalidCredentials: () => new ApiError(401, 'INVALID_CREDENTIALS', '账号或密码不正确'),
  forbidden: (message = '无权访问该资源') => new ApiError(403, 'FORBIDDEN', message),
  notFound: (message = '资源不存在') => new ApiError(404, 'NOT_FOUND', message),
  conflict: (message = '操作冲突', code = 'CONFLICT') => new ApiError(409, code, message),
  outOfStock: (message = '库存不足') => new ApiError(409, 'OUT_OF_STOCK', message),
  invalidState: (message = '当前订单状态不支持该操作') => new ApiError(409, 'INVALID_STATE', message),
  rateLimited: () => new ApiError(429, 'RATE_LIMITED', '操作过于频繁，请稍后再试'),
  internal: (message = '服务器内部错误') => new ApiError(500, 'INTERNAL', message),
};

export function nowIso() {
  return new Date().toISOString();
}

export function addDaysIso(days) {
  return new Date(Date.now() + days * 86400000).toISOString();
}

export function startOfTodayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export function localDateKey(iso) {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function intValue(value, label, { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (!required) return null;
    throw errors.validation(`${label}不能为空`);
  }
  const n = Number(value);
  if (!Number.isInteger(n)) throw errors.validation(`${label}必须是整数`);
  if (n < min || n > max) throw errors.validation(`${label}需在 ${min} 到 ${max} 之间`);
  return n;
}

export function strValue(value, label, { min = 1, max = 200, required = true, trim = true } = {}) {
  if (value === undefined || value === null) {
    if (!required) return '';
    throw errors.validation(`${label}不能为空`);
  }
  const s = trim ? String(value).trim() : String(value);
  if (required && s.length < min) throw errors.validation(`${label}至少 ${min} 个字符`);
  if (s.length > max) throw errors.validation(`${label}不能超过 ${max} 个字符`);
  return s;
}

export function optionalStr(value, label, { max = 200 } = {}) {
  if (value === undefined || value === null) return '';
  return strValue(value, label, { min: 0, max, required: false });
}

export function assertOneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw errors.validation(`${label}不合法`);
  return value;
}

export function isPhone(value) {
  return /^1[3-9]\d{9}$/.test(String(value || ''));
}

export function requirePhone(value, label = '手机号') {
  const s = strValue(value, label, { min: 11, max: 11 });
  if (!isPhone(s)) throw errors.validation(`${label}格式不正确`);
  return s;
}

export function parseTags(value) {
  let list = [];
  if (Array.isArray(value)) list = value;
  else if (typeof value === 'string') list = value.split(/[,，\s]+/);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const tag = String(item || '').trim();
    if (!tag) continue;
    if (tag.length > 12) throw errors.validation('单个标签不能超过 12 个字符');
    if (!seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
    if (out.length >= 20) break;
  }
  return out;
}

export function tagsToDb(tags) {
  return JSON.stringify(Array.isArray(tags) ? tags : []);
}

export function tagsFromDb(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function imagesFromDb(value) {
  return tagsFromDb(value);
}

export function pagination(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.page_size || query.pageSize, 10) || 20));
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

export function orderNo(prefix = 'CY') {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const rand = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  return `${prefix}${stamp}${rand}`;
}

export function inquiryNo() {
  return orderNo('INQ');
}

export function normalizeName(name) {
  return String(name).trim().replace(/\s+/g, '').toLowerCase();
}

export function boolInt(value, fallback = 0) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === 'true' || value === 1 || value === '1') return 1;
  if (value === 'false' || value === 0 || value === '0') return 0;
  return fallback;
}

export function yuanToCents(yuan) {
  const n = Number(yuan);
  if (!Number.isFinite(n) || n < 0) throw errors.validation('价格不合法');
  return Math.round(n * 100);
}

export function safeJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function distinctCount(db, sql, params = []) {
  const row = db.prepare(sql).get(...params);
  return row ? Number(Object.values(row)[0] || 0) : 0;
}

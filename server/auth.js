import { randomToken, sha256, verifyPassword, randomDigits } from './crypto.js';
import { errors, nowIso, addDaysIso, tagsFromDb } from './util.js';
import { withTransaction } from './tx.js';

const USER_SESSION_DAYS = 90;
const ADMIN_SESSION_DAYS = 7;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map();

function sessionToken(db, kind, id) {
  const token = randomToken(32);
  const hash = sha256(token);
  const ts = nowIso();
  db.prepare(`
    INSERT INTO sessions (token_hash, kind, user_id, admin_id, expires_at, created_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    hash, kind,
    kind === 'user' ? id : null,
    kind === 'admin' ? id : null,
    addDaysIso(kind === 'user' ? USER_SESSION_DAYS : ADMIN_SESSION_DAYS),
    ts, ts,
  );
  return token;
}

export function publicUser(user) {
  return {
    id: user.id,
    nickname: user.nickname,
    phone: user.phone,
    tags: tagsFromDb(user.tags),
    source: user.source,
    createdAt: user.created_at,
    lastSeenAt: user.last_seen_at,
  };
}

export function createGuest(db) {
  return withTransaction(db, () => {
    const ts = nowIso();
    const nickname = `茶友${randomDigits(1000, 9999)}`;
    const info = db.prepare(`
      INSERT INTO users (nickname, phone, avatar_url, tags, remark, source, created_at, last_seen_at)
      VALUES (?, NULL, '', '[]', '', 'guest', ?, ?)
    `).run(nickname, ts, ts);
    const userId = Number(info.lastInsertRowid);
    const token = sessionToken(db, 'user', userId);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    return { token, user: publicUser(user) };
  });
}

export function authenticate(ctx, req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  const tokenHash = sha256(match[1].trim());
  const row = ctx.db.prepare(`
    SELECT s.id AS session_id, s.kind, s.expires_at, s.user_id, s.admin_id,
           u.nickname, u.phone, u.tags, u.remark, u.source, u.created_at AS user_created_at, u.last_seen_at,
           a.username, a.display_name, a.role, a.created_at AS admin_created_at
    FROM sessions s
    LEFT JOIN users u ON u.id = s.user_id
    LEFT JOIN admin_users a ON a.id = s.admin_id
    WHERE s.token_hash = ?
  `).get(tokenHash);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    ctx.db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    return null;
  }
  const ts = nowIso();
  ctx.db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(ts, row.session_id);
  if (row.kind === 'user' && row.user_id) {
    ctx.db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(ts, row.user_id);
    return {
      kind: 'user',
      user: {
        id: row.user_id,
        nickname: row.nickname,
        phone: row.phone,
        tags: tagsFromDb(row.tags),
        remark: row.remark,
        source: row.source,
        created_at: row.user_created_at,
        last_seen_at: row.last_seen_at,
      },
    };
  }
  if (row.kind === 'admin' && row.admin_id) {
    return {
      kind: 'admin',
      admin: {
        id: row.admin_id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
        createdAt: row.admin_created_at,
      },
    };
  }
  return null;
}

export function userGuard(ctx, req) {
  const auth = authenticate(ctx, req);
  if (!auth || auth.kind !== 'user') throw errors.authRequired();
  req.auth = auth;
  return auth;
}

export function adminGuard(roles = ['super', 'operator']) {
  return (ctx, req) => {
    const auth = authenticate(ctx, req);
    if (!auth || auth.kind !== 'admin') throw errors.authRequired();
    if (!roles.includes(auth.admin.role)) throw errors.forbidden('当前角色无权访问该功能');
    req.auth = auth;
    return auth;
  };
}

function loginKey(ip, username) {
  return `${ip}::${String(username || '').toLowerCase()}`;
}

function assertLoginAllowed(ip, username) {
  const key = loginKey(ip, username);
  const entry = loginFailures.get(key);
  if (!entry) return;
  const recent = entry.filter((at) => Date.now() - at < LOGIN_WINDOW_MS);
  loginFailures.set(key, recent);
  if (recent.length >= LOGIN_MAX_FAILURES) throw errors.rateLimited();
}

function recordLoginFailure(ip, username) {
  const key = loginKey(ip, username);
  const entry = loginFailures.get(key) || [];
  entry.push(Date.now());
  loginFailures.set(key, entry.slice(-LOGIN_MAX_FAILURES - 2));
}

function clearLoginFailures(ip, username) {
  loginFailures.delete(loginKey(ip, username));
}

export function loginAdmin(db, username, password, ip = 'local') {
  assertLoginAllowed(ip, username);
  const row = db.prepare('SELECT * FROM admin_users WHERE username = ?').get(username);
  if (!row || !verifyPassword(password, row.salt, row.password_hash)) {
    recordLoginFailure(ip, username);
    throw errors.invalidCredentials();
  }
  clearLoginFailures(ip, username);
  const ts = nowIso();
  db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').run(ts, row.id);
  const token = sessionToken(db, 'admin', row.id);
  return {
    token,
    admin: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
    },
  };
}

export function logout(ctx, req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (match) ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(match[1].trim()));
}

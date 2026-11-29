import { createGuest, publicUser, userGuard, logout } from '../auth.js';
import { errors, strValue, requirePhone } from '../util.js';
import { linkedEnterprisesForUser } from '../services/crm.js';
import { orderSummary } from '../services/orders.js';

function userPayload(db, userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw errors.notFound('用户不存在');
  return {
    user: publicUser(user),
    linkedEnterprises: linkedEnterprisesForUser(db, userId),
    summary: orderSummary(db, userId),
  };
}

export function registerAuthRoutes(router) {
  router.post('/api/auth/guest', ({ ctx }) => createGuest(ctx.db));

  router.get('/api/me', ({ ctx, auth }) => userPayload(ctx.db, auth.user.id), { guard: userGuard });

  router.put('/api/me', ({ ctx, auth, body }) => {
    const user = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(auth.user.id);
    if (!user) throw errors.notFound('用户不存在');
    const nickname = body.nickname === undefined ? user.nickname : strValue(body.nickname, '昵称', { min: 1, max: 20 });
    let phone = user.phone;
    if (body.phone !== undefined) {
      const value = String(body.phone || '').trim();
      phone = value ? requirePhone(value) : '';
    }
    ctx.db.prepare('UPDATE users SET nickname = ?, phone = ? WHERE id = ?').run(nickname, phone, auth.user.id);
    return userPayload(ctx.db, auth.user.id);
  }, { guard: userGuard });

  router.get('/api/me/summary', ({ ctx, auth }) => ({
    ...orderSummary(ctx.db, auth.user.id),
    linkedEnterprises: linkedEnterprisesForUser(ctx.db, auth.user.id),
  }), { guard: userGuard });

  router.post('/api/auth/logout', ({ ctx, req }) => {
    logout(ctx, req);
    return { loggedOut: true };
  }, { guard: userGuard });
}

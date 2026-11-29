import { adminGuard, loginAdmin, logout } from '../auth.js';
import { clientIp } from '../crypto.js';
import { errors, strValue } from '../util.js';

export function registerAdminAuthRoutes(router) {
  router.post('/api/admin/auth/login', ({ ctx, req, body }) => {
    const username = strValue(body.username, '账号', { min: 2, max: 40 });
    const password = strValue(body.password, '密码', { min: 6, max: 100 });
    return loginAdmin(ctx.db, username, password, clientIp(req));
  });

  router.post('/api/admin/auth/logout', ({ ctx, req }) => {
    logout(ctx, req);
    return { loggedOut: true };
  }, { guard: adminGuard() });

  router.get('/api/admin/me', ({ auth }) => ({ admin: auth.admin }), { guard: adminGuard() });
}

import { userGuard } from '../auth.js';
import { submitInquiry, listMyInquiries } from '../services/crm.js';

export function registerInquiryRoutes(router) {
  router.post('/api/inquiries', ({ ctx, auth, body }) => submitInquiry(ctx.db, auth.user.id, body), { guard: userGuard });

  router.get('/api/inquiries/mine', ({ ctx, auth }) => ({
    items: listMyInquiries(ctx.db, auth.user.id),
  }), { guard: userGuard });
}

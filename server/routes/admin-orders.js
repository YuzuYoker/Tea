import { adminGuard } from '../auth.js';
import { intValue } from '../util.js';
import {
  listAdminOrders,
  getOrderDetail,
  shipOrder,
  listAdminAftersales,
  getAftersale,
  handleAftersale,
} from '../services/orders.js';

const guard = adminGuard();

export function registerAdminOrderRoutes(router) {
  router.get('/api/admin/orders', ({ ctx, query }) => listAdminOrders(ctx.db, query), { guard });

  router.get('/api/admin/orders/:id', ({ ctx, params }) => {
    const id = intValue(params.id, '订单', { min: 1 });
    return { order: getOrderDetail(ctx.db, id, { admin: true }) };
  }, { guard });

  router.post('/api/admin/orders/:id/ship', ({ ctx, params, body }) => {
    const id = intValue(params.id, '订单', { min: 1 });
    return { order: shipOrder(ctx.db, id, body) };
  }, { guard });

  router.get('/api/admin/aftersales', ({ ctx, query }) => listAdminAftersales(ctx.db, query), { guard });

  router.get('/api/admin/aftersales/:id', ({ ctx, params }) => {
    const id = intValue(params.id, '售后', { min: 1 });
    const row = getAftersale(ctx.db, id);
    return { order: getOrderDetail(ctx.db, row.order_id, { admin: true }) };
  }, { guard });

  router.post('/api/admin/aftersales/:id/handle', ({ ctx, params, body }) => {
    const id = intValue(params.id, '售后', { min: 1 });
    return { order: handleAftersale(ctx.db, id, body) };
  }, { guard });
}

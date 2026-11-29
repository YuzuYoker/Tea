import { userGuard } from '../auth.js';
import { intValue } from '../util.js';
import {
  previewOrder,
  createOrder,
  listUserOrders,
  getOrderDetail,
  payOrder,
  cancelOrder,
  confirmOrder,
  createAftersale,
} from '../services/orders.js';

export function registerOrderRoutes(router) {
  router.post('/api/orders/preview', ({ ctx, auth, body }) => previewOrder(ctx.db, auth.user.id, body), { guard: userGuard });

  router.post('/api/orders', ({ ctx, auth, body }) => createOrder(ctx.db, auth.user.id, body), { guard: userGuard });

  router.get('/api/orders', ({ ctx, auth, query }) => listUserOrders(ctx.db, auth.user.id, query), { guard: userGuard });

  router.get('/api/orders/:id', ({ ctx, auth, params }) => {
    const id = intValue(params.id, '订单', { min: 1 });
    return { order: getOrderDetail(ctx.db, id, { userId: auth.user.id }) };
  }, { guard: userGuard });

  router.post('/api/orders/:id/pay', ({ ctx, auth, params, body }) => {
    const id = intValue(params.id, '订单', { min: 1 });
    return { order: payOrder(ctx.db, auth.user.id, id, body) };
  }, { guard: userGuard });

  router.post('/api/orders/:id/cancel', ({ ctx, auth, params, body }) => {
    const id = intValue(params.id, '订单', { min: 1 });
    return { order: cancelOrder(ctx.db, auth.user.id, id, body) };
  }, { guard: userGuard });

  router.post('/api/orders/:id/confirm', ({ ctx, auth, params }) => {
    const id = intValue(params.id, '订单', { min: 1 });
    return { order: confirmOrder(ctx.db, auth.user.id, id) };
  }, { guard: userGuard });

  router.post('/api/orders/:id/aftersale', ({ ctx, auth, params, body }) => {
    const id = intValue(params.id, '订单', { min: 1 });
    return { order: createAftersale(ctx.db, auth.user.id, id, body) };
  }, { guard: userGuard });
}

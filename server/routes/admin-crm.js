import { adminGuard } from '../auth.js';
import { intValue } from '../util.js';
import {
  dashboardStats,
  listPersonalCustomers,
  getPersonalCustomerDetail,
  updatePersonalCustomer,
  addPersonalRecord,
  listEnterprises,
  getEnterpriseDetail,
  createEnterprise,
  updateEnterprise,
  addContact,
  updateContact,
  deleteContact,
  addEnterpriseRecord,
  listAdminInquiries,
  getInquiryDetail,
  followUpInquiry,
  listCustomerOptions,
} from '../services/crm.js';

const guard = adminGuard();
const superGuard = adminGuard(['super']);

export function registerAdminCrmRoutes(router) {
  router.get('/api/admin/dashboard', ({ ctx }) => dashboardStats(ctx.db), { guard });

  router.get('/api/admin/customers', ({ ctx, query }) => listPersonalCustomers(ctx.db, query), { guard: superGuard });
  router.get('/api/admin/customers/:id', ({ ctx, params }) => getPersonalCustomerDetail(ctx.db, intValue(params.id, '客户', { min: 1 })), { guard: superGuard });
  router.put('/api/admin/customers/:id', ({ ctx, params, body }) => updatePersonalCustomer(ctx.db, intValue(params.id, '客户', { min: 1 }), body), { guard: superGuard });
  router.post('/api/admin/customers/:id/records', ({ ctx, params, body, auth }) => {
    const id = intValue(params.id, '客户', { min: 1 });
    addPersonalRecord(ctx.db, id, body, auth.admin.id);
    return getPersonalCustomerDetail(ctx.db, id);
  }, { guard: superGuard });
  router.get('/api/admin/customer-options', ({ ctx }) => ({ items: listCustomerOptions(ctx.db) }), { guard: superGuard });

  router.get('/api/admin/enterprises', ({ ctx, query }) => listEnterprises(ctx.db, query), { guard: superGuard });
  router.post('/api/admin/enterprises', ({ ctx, body }) => createEnterprise(ctx.db, body), { guard: superGuard });
  router.get('/api/admin/enterprises/:id', ({ ctx, params }) => getEnterpriseDetail(ctx.db, intValue(params.id, '企业', { min: 1 })), { guard: superGuard });
  router.put('/api/admin/enterprises/:id', ({ ctx, params, body }) => updateEnterprise(ctx.db, intValue(params.id, '企业', { min: 1 }), body), { guard: superGuard });
  router.post('/api/admin/enterprises/:id/contacts', ({ ctx, params, body }) => addContact(ctx.db, intValue(params.id, '企业', { min: 1 }), body), { guard: superGuard });
  router.post('/api/admin/enterprises/:id/records', ({ ctx, params, body, auth }) => {
    const id = intValue(params.id, '企业', { min: 1 });
    addEnterpriseRecord(ctx.db, id, body, auth.admin.id);
    return getEnterpriseDetail(ctx.db, id);
  }, { guard: superGuard });
  router.put('/api/admin/contacts/:id', ({ ctx, params, body }) => updateContact(ctx.db, intValue(params.id, '联系人', { min: 1 }), body), { guard: superGuard });
  router.delete('/api/admin/contacts/:id', ({ ctx, params }) => deleteContact(ctx.db, intValue(params.id, '联系人', { min: 1 })), { guard: superGuard });

  router.get('/api/admin/inquiries', ({ ctx, query }) => listAdminInquiries(ctx.db, query), { guard });
  router.get('/api/admin/inquiries/:id', ({ ctx, params }) => getInquiryDetail(ctx.db, intValue(params.id, '询价单', { min: 1 })), { guard });
  router.post('/api/admin/inquiries/:id/follow-up', ({ ctx, params, body, auth }) => (
    followUpInquiry(ctx.db, intValue(params.id, '询价单', { min: 1 }), body, auth.admin.id)
  ), { guard });
}

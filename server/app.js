import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, closeDb } from './db.js';
import { Router, handleRequest, sendError } from './http.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerCatalogRoutes } from './routes/catalog.js';
import { registerAddressRoutes } from './routes/addresses.js';
import { registerCartRoutes } from './routes/cart.js';
import { registerOrderRoutes } from './routes/orders.js';
import { registerInquiryRoutes } from './routes/inquiries.js';
import { registerAdminAuthRoutes } from './routes/admin-auth.js';
import { registerAdminCatalogRoutes } from './routes/admin-catalog.js';
import { registerAdminOrderRoutes } from './routes/admin-orders.js';
import { registerAdminCrmRoutes } from './routes/admin-crm.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = path.join(HERE, '..', 'data', 'tea.db');
export const DEFAULT_PUBLIC_DIR = path.join(HERE, 'public');

export function createApp({ dbPath = DEFAULT_DB_PATH, publicDir = DEFAULT_PUBLIC_DIR } = {}) {
  const db = openDb(dbPath);
  const router = new Router();
  registerCatalogRoutes(router);
  registerAuthRoutes(router);
  registerAddressRoutes(router);
  registerCartRoutes(router);
  registerOrderRoutes(router);
  registerInquiryRoutes(router);
  registerAdminAuthRoutes(router);
  registerAdminCatalogRoutes(router);
  registerAdminOrderRoutes(router);
  registerAdminCrmRoutes(router);

  const ctx = {
    db,
    router,
    publicDir,
    docsDir: path.join(HERE, '..', 'docs'),
    dbPath,
    config: {
      freeShippingThresholdCents: 29900,
      freightCents: 1200,
    },
  };

  const server = http.createServer((req, res) => {
    handleRequest(ctx, req, res).catch((error) => {
      try {
        sendError(res, error);
      } catch {
        res.destroy();
      }
    });
  });

  let closed = false;
  return {
    server,
    db,
    router,
    ctx,
    async close() {
      if (closed) return;
      closed = true;
      await new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        server.close(() => resolve());
      });
      closeDb(db);
    },
  };
}

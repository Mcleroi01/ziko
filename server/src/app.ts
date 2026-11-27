import { resolve } from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Database } from './db/database';
import { isLoopbackRequest, productAdminAccess } from './http/access';
import { errorHandler, notFoundHandler } from './http/error-handler';
import { orderRoutes } from './modules/orders/order.routes';
import { OrderService } from './modules/orders/order.service';
import { adminOrderRoutes, OrderAudit } from './modules/orders/order-audit';
import { productRoutes } from './modules/products/product.routes';
import { SimulatedMobileMoneyGateway } from './modules/payments/mobile-money';
import { ProductService } from './modules/products/product.service';
import { SimulationJournal, simulationRoutes } from './modules/simulation/simulation';

export interface AppOptions {
  enableFailureSimulation?: boolean;
  adminToken?: string;
  allowLocalAdmin?: boolean;
  /** Durée simulée de la confirmation Mobile Money (0 dans les tests). */
  paymentProcessingDelayMs?: number;
}

/** Construit l'application Express. La base est injectée : les tests passent une base en mémoire. */
export function createApp(db: Database, options: AppOptions = {}): Express {
  const app = express();
  const api = express.Router();
  const products = new ProductService(db);
  const orders = new OrderService(db, new SimulatedMobileMoneyGateway(options.paymentProcessingDelayMs ?? 0));
  const audit = new OrderAudit(db);
  const admin = productAdminAccess(options.adminToken, options.allowLocalAdmin ?? false);
  const simulation = options.enableFailureSimulation ? new SimulationJournal(db) : undefined;
  const publicFiles = resolve(__dirname, '../public');
  app.disable('x-powered-by');
  app.use(helmet());
  if (simulation) app.use('/simulation', simulationRoutes(simulation, products));

  // Page de connexion séparée : avec ADMIN_TOKEN, la gestion n'est visible qu'après connexion.
  app.get('/connexion', (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin' });
    if (!admin.requiresToken || admin.status(req).canManage) {
      res.redirect(303, req.query.suivant === 'commandes' && admin.status(req).canManage ? '/commandes' : '/');
      return;
    }
    res.sendFile('login.html', { root: publicFiles });
  });
  app.post('/connexion', express.urlencoded({ extended: false, limit: '2kb' }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!admin.sameOrigin(req)) {
      res.sendStatus(403);
      return;
    }
    if (!admin.requiresToken) {
      res.redirect(303, '/');
      return;
    }
    const body = req.body as { code?: unknown; suivant?: unknown } | undefined;
    const ordersRequested = body?.suivant === 'commandes';
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!admin.checkCode(code)) {
      // Petit délai : rend les essais de codes à la chaîne plus lents.
      await new Promise((resolve) => setTimeout(resolve, 400));
      res.redirect(303, ordersRequested ? '/connexion?suivant=commandes&erreur=1' : '/connexion?erreur=1');
      return;
    }
    admin.startSession(req, res);
    res.redirect(303, ordersRequested ? '/commandes' : '/');
  });
  app.post('/deconnexion', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!admin.sameOrigin(req)) {
      res.sendStatus(403);
      return;
    }
    admin.endSession(req, res);
    res.redirect(303, '/connexion');
  });

  app.get('/', (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin' });
    if (admin.requiresToken && !admin.status(req).canManage) {
      res.redirect(303, '/connexion');
      return;
    }
    res.sendFile('index.html', { root: publicFiles });
  });
  app.get('/server.css', (_req, res) => res.sendFile('server.css', { root: publicFiles }));
  app.get('/server.js', (_req, res) => res.sendFile('server.js', { root: publicFiles }));
  app.get('/commandes', (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin' });
    if (admin.status(req).canManage) {
      res.sendFile('orders.html', { root: publicFiles });
    } else if (admin.requiresToken) {
      res.redirect(303, '/connexion?suivant=commandes');
    } else {
      res.sendStatus(403);
    }
  });
  app.get('/orders.js', (_req, res) => res.sendFile('orders.js', { root: publicFiles }));
  app.get('/login.js', (_req, res) => res.sendFile('login.js', { root: publicFiles }));

  app.get('/favicon.ico', (_req, res) => {
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile('favicon.png', { root: publicFiles });
  });

  api.use(cors());
  api.use(express.json({ limit: '10kb' }));
  api.get('/', (req, res) => {
    const dashboard = simulation && isLoopbackRequest(req) ? { simulation: '/simulation' } : {};
    res.set('Cache-Control', 'no-store');
    res.json({ api: 'Ziko Shop', health: '/api/health', products: '/api/products', ...dashboard });
  });
  api.get('/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'ok' });
  });
  api.get('/admin/session', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(admin.status(req));
  });

  api.use('/products', productRoutes(products, admin.requireWrite));
  api.use('/orders', orderRoutes(orders, { audit, simulation }));
  api.use('/admin/orders', admin.requireWrite, adminOrderRoutes(audit, orders));
  app.use('/api', api);
  // Les versions mobiles déjà distribuées et le contrôle Render utilisent encore les anciens chemins.
  app.use(api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

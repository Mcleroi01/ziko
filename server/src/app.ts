import { resolve } from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Database } from './db/database';
import { errorHandler, notFoundHandler } from './http/error-handler';
import { orderRoutes } from './modules/orders/order.routes';
import { OrderService } from './modules/orders/order.service';
import { productRoutes } from './modules/products/product.routes';
import { ProductService } from './modules/products/product.service';
import { isLocalSimulationRequest, SimulationJournal, simulationRoutes } from './modules/simulation/simulation';

export interface AppOptions {
  enableFailureSimulation?: boolean;
}

/** Construit l'application Express. La base est injectée : les tests passent une base en mémoire. */
export function createApp(db: Database, options: AppOptions = {}): Express {
  const app = express();
  const products = new ProductService(db);
  const simulation = options.enableFailureSimulation ? new SimulationJournal(db) : undefined;
  app.disable('x-powered-by');
  app.use(helmet());
  if (simulation) app.use('/simulation', simulationRoutes(simulation, products));
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  app.get('/', (req, res) => {
    const dashboard = simulation && isLocalSimulationRequest(req) ? { simulation: '/simulation' } : {};
    res.json({ api: 'Ziko Shop', health: '/health', products: '/products', ...dashboard });
  });

  app.get('/favicon.ico', (_req, res) => {
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(resolve(__dirname, '../public/favicon.png'));
  });

  app.get('/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/products', productRoutes(products));
  app.use('/orders', orderRoutes(new OrderService(db), { simulation }));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

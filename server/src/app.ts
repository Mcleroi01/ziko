import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Database } from './db/database';
import { errorHandler, notFoundHandler } from './http/error-handler';
import { orderRoutes } from './modules/orders/order.routes';
import { OrderService } from './modules/orders/order.service';
import { productRoutes } from './modules/products/product.routes';
import { ProductService } from './modules/products/product.service';

export interface AppOptions {
  enableFailureSimulation?: boolean;
}

/** Construit l'application Express. La base est injectée : les tests passent une base en mémoire. */
export function createApp(db: Database, options: AppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', async (_req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/products', productRoutes(new ProductService(db)));
  app.use(
    '/orders',
    orderRoutes(new OrderService(db), { enableFailureSimulation: options.enableFailureSimulation ?? false }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

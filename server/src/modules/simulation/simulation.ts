import { resolve } from 'node:path';
import { Router, type Request } from 'express';
import type { Database } from '../../db/database';
import type { ErrorCode } from '../../http/errors';
import { isUuid } from '../../http/ids';
import type { PaymentOutcome } from '../orders/order.types';
import type { ProductService } from '../products/product.service';

interface SimulationEvent {
  orderId: string;
  paymentId?: string;
  outcome: 'ORDER_CREATED' | PaymentOutcome | 'REJECTED';
  errorCode?: ErrorCode;
  responseLost?: boolean;
  unitsDebited?: number;
}

export class SimulationJournal {
  constructor(private readonly db: Database) {}

  async record(event: SimulationEvent): Promise<void> {
    if (!isUuid(event.orderId)) return;
    try {
      await this.db.query(
        `INSERT INTO simulation_events
           (order_id, payment_id, outcome, error_code, response_lost, units_debited)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [event.orderId, event.paymentId ?? null, event.outcome, event.errorCode ?? null,
          event.responseLost ?? false, event.unitsDebited ?? 0],
      );
    } catch (error) {
      // La transaction métier est indépendante du journal d'observation.
      console.error('Écriture du journal de simulation impossible', error);
    }
  }

  async read() {
    const [totals, events] = await Promise.all([
      this.db.query(
        `SELECT
           (SELECT count(*)::int FROM orders WHERE status = 'PENDING') AS "pendingOrders",
           (SELECT count(*)::int FROM payments) AS "payments",
           count(*) FILTER (WHERE outcome = 'ALREADY_PROCESSED')::int AS "replays",
           count(*) FILTER (WHERE response_lost)::int AS "lostResponses"
         FROM simulation_events`,
      ),
      this.db.query(
        `SELECT e.id::text, e.created_at AS "createdAt", e.order_id AS "orderId",
                e.payment_id AS "paymentId", e.outcome, e.error_code AS "errorCode",
                e.response_lost AS "responseLost", e.units_debited AS "unitsDebited",
                p.name AS "productName", o.quantity, o.total
         FROM simulation_events e
         LEFT JOIN orders o ON o.id = e.order_id
         LEFT JOIN products p ON p.id = o.product_id
         ORDER BY e.id DESC LIMIT 60`,
      ),
    ]);
    return { totals: totals.rows[0], events: events.rows };
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLocalSimulationRequest(req: Request): boolean {
  return LOOPBACK_HOSTS.has(req.hostname) && LOOPBACK_ADDRESSES.has(req.socket.remoteAddress ?? '');
}

export function simulationRoutes(journal: SimulationJournal, products: ProductService): Router {
  const router = Router();
  const assets = resolve(__dirname, '../../../public/simulation');

  router.use((req, res, next) => {
    if (!isLocalSimulationRequest(req)) {
      next('router');
      return;
    }
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', (_req, res) => res.sendFile('index.html', { root: assets }));
  router.get('/dashboard.css', (_req, res) => res.sendFile('dashboard.css', { root: assets }));
  router.get('/dashboard.js', (_req, res) => res.sendFile('dashboard.js', { root: assets }));
  router.get('/state', async (_req, res) => {
    const [activity, catalog] = await Promise.all([journal.read(), products.list()]);
    res.json({ ...activity, products: catalog });
  });
  return router;
}

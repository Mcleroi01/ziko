import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../db/database';
import { isUuid } from '../../http/ids';
import { parse } from '../../http/validate';
import type { OrderService } from './order.service';
import type { PaymentOutcome } from './order.types';

const PAGE_SIZE = 20;
const filtersSchema = z.object({
  search: z.string().trim().max(120).default(''),
  status: z.enum(['PENDING', 'PAID']).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});

export class OrderAudit {
  constructor(private readonly db: Database) {}

  async receive(orderId: string, paymentId: string): Promise<string | undefined> {
    if (!isUuid(orderId)) return undefined;
    try {
      const { rows } = await this.db.query<{ id: string }>(
        `INSERT INTO order_payment_attempts (order_id, payment_id)
         SELECT id, $2 FROM orders WHERE id = $1 RETURNING id::text`,
        [orderId, paymentId],
      );
      return rows[0]?.id;
    } catch (error) {
      console.error('Journal des paiements indisponible', error);
      return undefined;
    }
  }

  async complete(id: string | undefined, outcome: PaymentOutcome | 'REJECTED' | 'ERROR', errorCode?: string): Promise<void> {
    if (!id) return;
    try {
      await this.db.query(
        `UPDATE order_payment_attempts SET outcome = $2, error_code = $3, completed_at = clock_timestamp() WHERE id = $1`,
        [id, outcome, errorCode ?? null],
      );
    } catch (error) {
      console.error('Mise à jour du journal des paiements impossible', error);
    }
  }

  async connectionClosed(id: string): Promise<void> {
    try {
      await this.db.query(
        `UPDATE order_payment_attempts SET connection_closed_at = COALESCE(connection_closed_at, clock_timestamp()) WHERE id = $1`,
        [id],
      );
    } catch (error) {
      console.error('Écriture de la fermeture de connexion impossible', error);
    }
  }

  async list({ search, status, page }: z.infer<typeof filtersSchema>) {
    const { rows } = await this.db.query(
      `SELECT o.id, p.name AS "productName", o.status, o.quantity, o.total,
              o.created_at AS "createdAt", pay.payment_id AS "paymentId",
              stats.attempts, stats.replays, stats."rejectedAttempts",
              (pay.payment_id IS NOT NULL)::int AS "recordedPayments",
              CASE WHEN pay.payment_id IS NULL THEN 0 ELSE o.quantity END AS "unitsDebited"
       FROM orders o JOIN products p ON p.id = o.product_id
       LEFT JOIN payments pay ON pay.order_id = o.id
       CROSS JOIN LATERAL (
         SELECT count(*)::int AS attempts,
                count(*) FILTER (WHERE outcome = 'ALREADY_PROCESSED')::int AS replays,
                count(*) FILTER (WHERE outcome = 'REJECTED')::int AS "rejectedAttempts"
         FROM order_payment_attempts WHERE order_id = o.id
       ) stats
       WHERE ($1::text IS NULL OR o.status = $1)
         AND ($2 = '' OR strpos(lower(p.name), lower($2)) > 0 OR strpos(o.id::text, lower($2)) > 0
              OR strpos(lower(COALESCE(pay.payment_id, '')), lower($2)) > 0
              OR EXISTS (SELECT 1 FROM order_payment_attempts a WHERE a.order_id = o.id
                         AND strpos(lower(a.payment_id), lower($2)) > 0))
       ORDER BY o.created_at DESC, o.id DESC LIMIT $3 OFFSET $4`,
      [status ?? null, search, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE],
    );
    return { orders: rows.slice(0, PAGE_SIZE), page, hasNext: rows.length > PAGE_SIZE };
  }

  async attempts(orderId: string) {
    const { rows } = await this.db.query(
      `SELECT id::text, payment_id AS "paymentId", received_at AS "receivedAt", outcome,
              error_code AS "errorCode", completed_at AS "completedAt", connection_closed_at AS "connectionClosedAt"
       FROM order_payment_attempts WHERE order_id = $1 ORDER BY id DESC LIMIT 50`,
      [orderId],
    );
    return rows;
  }
}

export function adminOrderRoutes(audit: OrderAudit, orders: OrderService): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/', async (req, res) => res.json(await audit.list(parse(filtersSchema, req.query))));
  router.get('/:id', async (req, res) => {
    const order = await orders.getById(req.params.id);
    res.json({ order, attempts: await audit.attempts(order.id) });
  });
  return router;
}

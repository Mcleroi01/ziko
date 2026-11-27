import { Router, type Request } from 'express';
import { AppError } from '../../http/errors';
import { parse } from '../../http/validate';
import type { SimulationJournal } from '../simulation/simulation';
import type { OrderService } from './order.service';
import type { OrderAudit } from './order-audit';
import { createOrderSchema, payOrderSchema } from './order.types';

export interface OrderRoutesOptions {
  audit: OrderAudit;
  /** Présent uniquement en mode démo. */
  simulation?: SimulationJournal;
}

export function orderRoutes(orders: OrderService, options: OrderRoutesOptions): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const input = parse(createOrderSchema, req.body);
    const order = await orders.create(input);
    await options.simulation?.record({ orderId: order.id, outcome: 'ORDER_CREATED' });
    res.status(201).json(order);
  });

  router.get('/:id', async (req, res) => {
    res.json(await orders.getById(req.params.id));
  });

  router.post('/:id/pay', async (req, res) => {
    const input = parse(payOrderSchema, req.body);
    const orderId = req.params.id;
    const { paymentId } = input;
    let attemptId: string | undefined;
    let closedEarly = res.destroyed && !res.writableFinished;
    res.once('close', () => {
      if (res.writableFinished) return;
      closedEarly = true;
      if (attemptId) void options.audit.connectionClosed(attemptId);
    });
    attemptId = await options.audit.receive(orderId, paymentId);
    if (closedEarly && attemptId) void options.audit.connectionClosed(attemptId);
    const result = await orders.pay(orderId, input).catch(async (error: unknown) => {
      await options.audit.complete(attemptId, error instanceof AppError ? 'REJECTED' : 'ERROR',
        error instanceof AppError ? error.code : undefined);
      if (error instanceof AppError) {
        await options.simulation?.record({ orderId, paymentId, outcome: 'REJECTED', errorCode: error.code });
      }
      throw error;
    });

    const responseLost = Boolean(options.simulation && wantsLostResponse(req));
    await options.audit.complete(attemptId, result.outcome);
    await options.simulation?.record({
      orderId, paymentId, outcome: result.outcome, responseLost,
      unitsDebited: result.outcome === 'PAID' ? result.order.quantity : 0,
    });

    if (responseLost) {
      // Le paiement EST enregistré, mais on coupe la connexion avant de répondre :
      // c'est exactement le cas « le réseau a coupé » que l'app doit savoir gérer.
      req.socket.destroy();
      return;
    }

    // 200 dans les deux cas : le client a bien payé une seule fois. `outcome` dit si c'est
    // maintenant (PAID) ou lors d'un envoi précédent (ALREADY_PROCESSED).
    res.setHeader('Idempotent-Replayed', String(result.outcome === 'ALREADY_PROCESSED'));
    res.status(200).json(result);
  });

  return router;
}

function wantsLostResponse(req: Request): boolean {
  return req.header('X-Simulate-Network-Failure') === 'drop-response';
}

import { Router, type Request } from 'express';
import { parse } from '../../http/validate';
import type { OrderService } from './order.service';
import { createOrderSchema, payOrderSchema } from './order.types';

export interface OrderRoutesOptions {
  /** Démo uniquement : permet de simuler une réponse perdue après un paiement réussi. */
  enableFailureSimulation: boolean;
}

export function orderRoutes(orders: OrderService, options: OrderRoutesOptions): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const input = parse(createOrderSchema, req.body);
    res.status(201).json(await orders.create(input));
  });

  router.get('/:id', async (req, res) => {
    res.json(await orders.getById(req.params.id));
  });

  router.post('/:id/pay', async (req, res) => {
    const input = parse(payOrderSchema, req.body);
    const result = await orders.pay(req.params.id, input);

    if (options.enableFailureSimulation && wantsLostResponse(req)) {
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

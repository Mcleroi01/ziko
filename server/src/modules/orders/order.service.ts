import { isUniqueViolation, type Database, type Queryable } from '../../db/database';
import { AppError } from '../../http/errors';
import { isUuid } from '../../http/ids';
import { SimulatedMobileMoneyGateway, type MobileMoneyGateway } from '../payments/mobile-money';
import { productNotFound } from '../products/product.service';
import {
  toOrder,
  type CreateOrderInput,
  type Order,
  type OrderRow,
  type PayOrderInput,
  type PayOrderResult,
} from './order.types';

/** Commande + nom du produit + identifiant du paiement éventuel, en une requête. */
const ORDER_SELECT = `
  SELECT o.*, p.name AS product_name, pay.payment_id,
         pay.operator AS payment_operator, pay.phone AS payment_phone, pay.operator_reference
  FROM orders o
  JOIN products p ON p.id = o.product_id
  LEFT JOIN payments pay ON pay.order_id = o.id
`;

interface LockedOrderRow {
  id: string;
  product_id: string;
  quantity: number;
  total: number;
  status: string;
}

export class OrderService {
  constructor(
    private readonly db: Database,
    private readonly gateway: MobileMoneyGateway = new SimulatedMobileMoneyGateway(0),
  ) {}

  async create(input: CreateOrderInput): Promise<Order> {
    if (!isUuid(input.productId)) throw productNotFound(input.productId);

    const { rows } = await this.db.query<{ id: string; price: number; stock: number }>(
      `SELECT id, price, stock FROM products WHERE id = $1 AND archived_at IS NULL`,
      [input.productId],
    );
    const product = rows[0];
    if (!product) throw productNotFound(input.productId);
    if (product.stock < input.quantity) throw insufficientStock(product.stock, input.quantity, false);

    // Le prix est figé dans la commande : si le prix du produit change ensuite,
    // le client paie le montant qu'on lui a affiché.
    const inserted = await this.db.query<{ id: string }>(
      `INSERT INTO orders (product_id, quantity, unit_price, total)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [product.id, input.quantity, product.price, product.price * input.quantity],
    );
    return this.getById(inserted.rows[0]!.id);
  }

  async getById(id: string, tx: Queryable = this.db): Promise<Order> {
    if (!isUuid(id)) throw orderNotFound(id);
    const { rows } = await tx.query<OrderRow>(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
    if (!rows[0]) throw orderNotFound(id);
    return toOrder(rows[0]);
  }

  /**
   * Paie une commande, au plus une fois.
   *
   * Trois protections empilées :
   * 1. Verrou : `SELECT ... FOR UPDATE` sur la commande. Deux requêtes concurrentes
   *    pour la même commande sont traitées l'une APRÈS l'autre, jamais en même temps.
   * 2. Idempotence : si ce paymentId est déjà enregistré pour cette commande, on renvoie
   *    le résultat déjà connu (ALREADY_PROCESSED) sans rien refaire.
   * 3. Contraintes PostgreSQL : payment_id est la clé primaire de `payments` et order_id
   *    y est UNIQUE ; le stock a un CHECK >= 0. Si un bug laissait passer un double
   *    paiement, la transaction échouerait et serait entièrement annulée (ROLLBACK).
   *
   * Tout se passe dans UNE transaction : enregistrement du paiement, passage à « payée »
   * et baisse du stock réussissent ensemble ou échouent ensemble.
   */
  async pay(orderId: string, input: PayOrderInput): Promise<PayOrderResult> {
    if (!isUuid(orderId)) throw orderNotFound(orderId);
    const { paymentId, mobileMoney } = input;

    try {
      return await this.db.transaction(async (tx) => {
        const locked = await tx.query<LockedOrderRow>(
          `SELECT id, product_id, quantity, total, status FROM orders WHERE id = $1 FOR UPDATE`,
          [orderId],
        );
        const order = locked.rows[0];
        if (!order) throw orderNotFound(orderId);

        const previous = await tx.query<{ order_id: string }>(
          `SELECT order_id FROM payments WHERE payment_id = $1`,
          [paymentId],
        );
        const previousPayment = previous.rows[0];
        if (previousPayment) {
          if (previousPayment.order_id !== orderId) throw paymentIdAlreadyUsed(paymentId);
          // Même paiement renvoyé (coupure réseau, double appui...) : on confirme sans rien refaire.
          return { outcome: 'ALREADY_PROCESSED' as const, order: await this.getById(orderId, tx) };
        }

        if (order.status === 'PAID') {
          // Commande déjà payée avec un AUTRE identifiant : on refuse ce second paiement.
          throw orderAlreadyPaid(await this.getById(orderId, tx));
        }

        // Décompte atomique : la condition « stock >= quantité » est vérifiée et appliquée
        // dans la même instruction, donc deux commandes ne peuvent pas vendre le même article.
        const stockUpdate = await tx.query<{ stock: number }>(
          `UPDATE products SET stock = stock - $2, version = version + 1
           WHERE id = $1 AND stock >= $2 RETURNING stock`,
          [order.product_id, order.quantity],
        );
        if (stockUpdate.rowCount === 0) {
          const current = await tx.query<{ stock: number }>(`SELECT stock FROM products WHERE id = $1`, [
            order.product_id,
          ]);
          throw insufficientStock(current.rows[0]?.stock ?? 0, order.quantity, true);
        }

        // Débit chez l'opérateur, pendant que la commande est verrouillée : un nouvel essai
        // arrivé entre-temps attend la fin de celui-ci, puis voit le paiement déjà enregistré.
        // Si le client coupe internet pendant ce temps, le serveur termine quand même :
        // c'est le cas « payé, mais la réponse n'est jamais arrivée ».
        let operatorReference: string | null = null;
        if (mobileMoney) {
          const charge = await this.gateway.charge({ paymentId, amount: order.total, ...mobileMoney });
          if (charge.status === 'DECLINED') {
            // L'exception annule la transaction : le stock décompté plus haut est rendu.
            throw new AppError(402, 'PAYMENT_DECLINED', `${charge.reason} Vous n'avez pas été débité.`, {
              operator: mobileMoney.operator,
            });
          }
          operatorReference = charge.operatorReference;
        }

        await tx.query(
          `INSERT INTO payments (payment_id, order_id, amount, operator, phone, operator_reference)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [paymentId, orderId, order.total, mobileMoney?.operator ?? null, mobileMoney?.phone ?? null, operatorReference],
        );
        await tx.query(`UPDATE orders SET status = 'PAID', paid_at = now() WHERE id = $1`, [orderId]);

        return { outcome: 'PAID' as const, order: await this.getById(orderId, tx) };
      });
    } catch (error) {
      // Filet de sécurité : deux requêtes simultanées avec le même paymentId sur deux
      // commandes différentes. La seconde est bloquée par la clé primaire et annulée.
      if (isUniqueViolation(error, 'payments_pkey')) throw paymentIdAlreadyUsed(paymentId);
      if (isUniqueViolation(error, 'payments_order_id_key')) throw orderAlreadyPaid(await this.getById(orderId));
      throw error;
    }
  }
}

function orderNotFound(id: string): AppError {
  return new AppError(404, 'ORDER_NOT_FOUND', "Cette commande n'existe pas", { orderId: id });
}

function orderAlreadyPaid(order: Order): AppError {
  return new AppError(
    409,
    'ORDER_ALREADY_PAID',
    "Cette commande est déjà payée. Aucun nouveau paiement n'a été effectué.",
    { order },
  );
}

function paymentIdAlreadyUsed(paymentId: string): AppError {
  return new AppError(
    409,
    'PAYMENT_ID_ALREADY_USED',
    'Cet identifiant de paiement a déjà servi pour une autre commande.',
    { paymentId },
  );
}

function insufficientStock(available: number, requested: number, atPayment: boolean): AppError {
  const message = atPayment
    ? `Stock insuffisant : il ne reste que ${available} article(s). Le paiement n'a pas été effectué.`
    : `Stock insuffisant : il ne reste que ${available} article(s).`;
  return new AppError(409, 'INSUFFICIENT_STOCK', message, { available, requested });
}

import { z } from 'zod';
import {
  MOBILE_MONEY_OPERATORS,
  OPERATOR_LABELS,
  normalizeCongoPhone,
  operatorForPhone,
  maskPhone,
  type MobileMoneyOperator,
} from '../payments/mobile-money';

export const MAX_QUANTITY = 1_000;

export const createOrderSchema = z.object({
  productId: z.string({ error: 'productId est obligatoire' }).min(1, 'productId est obligatoire'),
  quantity: z
    .number({ error: 'La quantité doit être un nombre' })
    .int('La quantité doit être un nombre entier')
    .positive('La quantité doit être au moins 1')
    .max(MAX_QUANTITY, `La quantité ne doit pas dépasser ${MAX_QUANTITY}`),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

/**
 * L'identifiant de paiement est généré par l'app AVANT le premier envoi, puis réutilisé
 * tel quel à chaque nouvel essai. C'est la clé d'idempotence du paiement.
 */
export const payOrderSchema = z
  .object({
    paymentId: z
      .string({ error: 'paymentId est obligatoire' })
      .trim()
      .min(8, 'paymentId doit contenir au moins 8 caractères')
      .max(100, 'paymentId ne doit pas dépasser 100 caractères')
      .regex(/^[A-Za-z0-9_-]+$/, 'paymentId ne peut contenir que lettres, chiffres, - et _'),
    /** Facultatifs pour rester compatible avec les anciennes versions de l'app (paiement sans opérateur). */
    operator: z.enum(MOBILE_MONEY_OPERATORS, { error: 'Opérateur inconnu (MPESA, ORANGE_MONEY ou AIRTEL_MONEY)' }).optional(),
    phone: z.string().trim().max(30).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.operator === undefined && input.phone === undefined) return;
    if (!input.operator) {
      ctx.addIssue({ code: 'custom', path: ['operator'], message: "Choisissez l'opérateur Mobile Money" });
      return;
    }
    const phone = input.phone ? normalizeCongoPhone(input.phone) : null;
    if (!phone) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Numéro invalide : 10 chiffres, par exemple 081 234 5678' });
      return;
    }
    if (operatorForPhone(phone) !== input.operator) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message: `Ce numéro n'est pas un numéro ${OPERATOR_LABELS[input.operator]}`,
      });
    }
  })
  .transform((input) => ({
    paymentId: input.paymentId,
    mobileMoney:
      input.operator && input.phone
        ? { operator: input.operator, phone: normalizeCongoPhone(input.phone)! }
        : undefined,
  }));
export type PayOrderInput = z.infer<typeof payOrderSchema>;

export type OrderStatus = 'PENDING' | 'PAID';

export interface Order {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  status: OrderStatus;
  paymentId: string | null;
  /** Renseigné si le paiement est passé par un opérateur Mobile Money. */
  payment: { operator: MobileMoneyOperator; phone: string; operatorReference: string } | null;
  createdAt: string;
  paidAt: string | null;
}

export interface OrderRow {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  total: number;
  status: OrderStatus;
  payment_id: string | null;
  payment_operator: MobileMoneyOperator | null;
  payment_phone: string | null;
  operator_reference: string | null;
  created_at: Date;
  paid_at: Date | null;
}

export function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    total: row.total,
    status: row.status,
    paymentId: row.payment_id,
    payment:
      row.payment_operator && row.payment_phone && row.operator_reference
        ? { operator: row.payment_operator, phone: maskPhone(row.payment_phone), operatorReference: row.operator_reference }
        : null,
    createdAt: row.created_at.toISOString(),
    paidAt: row.paid_at ? row.paid_at.toISOString() : null,
  };
}

/**
 * Résultat d'un paiement accepté :
 * - PAID : ce paiement vient d'être enregistré (le stock a été décompté maintenant) ;
 * - ALREADY_PROCESSED : ce même paymentId avait déjà été traité pour cette commande
 *   (nouvel essai après une coupure) : rien n'a été débité ni décompté de nouveau.
 */
export type PaymentOutcome = 'PAID' | 'ALREADY_PROCESSED';

export interface PayOrderResult {
  outcome: PaymentOutcome;
  order: Order;
}

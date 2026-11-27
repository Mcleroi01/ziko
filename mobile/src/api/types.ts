/** Types renvoyés par l'API (miroir de server/src/modules/*). */

export interface Product {
  id: string;
  name: string;
  price: number;
  stock: number;
  createdAt: string;
}

export type OrderStatus = 'PENDING' | 'PAID';

export type MobileMoneyOperator = 'MPESA' | 'ORANGE_MONEY' | 'AIRTEL_MONEY';

export interface OrderPayment {
  operator: MobileMoneyOperator;
  /** Masqué par le serveur : « +243 81 •••• 678 ». */
  phone: string;
  operatorReference: string;
}

export interface Order {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  status: OrderStatus;
  paymentId: string | null;
  payment?: OrderPayment | null;
  createdAt: string;
  paidAt: string | null;
}

/** PAID : payé à l'instant. ALREADY_PROCESSED : ce paiement avait déjà été reçu, rien n'a été redébité. */
export type PaymentOutcome = 'PAID' | 'ALREADY_PROCESSED';

export interface PayOrderResult {
  outcome: PaymentOutcome;
  order: Order;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'PRODUCT_NOT_FOUND'
  | 'ORDER_NOT_FOUND'
  | 'INSUFFICIENT_STOCK'
  | 'ORDER_ALREADY_PAID'
  | 'PAYMENT_ID_ALREADY_USED'
  | 'PAYMENT_DECLINED'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; details?: unknown };
}

import { apiRequest } from './client';
import type { MobileMoneyOperator, Order, PayOrderResult, Product } from './types';

/** Le paiement attend la confirmation de l'opérateur (quelques secondes) : délai plus long. */
const PAYMENT_TIMEOUT_MS = 45_000;

export interface MobileMoneyDetails {
  operator: MobileMoneyOperator;
  phone: string;
}

export const shopApi = {
  listProducts: () => apiRequest<Product[]>('/products'),

  getProduct: (id: string) => apiRequest<Product>(`/products/${encodeURIComponent(id)}`),

  createOrder: (productId: string, quantity: number) =>
    apiRequest<Order>('/orders', { method: 'POST', body: { productId, quantity } }),

  getOrder: (id: string) => apiRequest<Order>(`/orders/${encodeURIComponent(id)}`),

  payOrder: (
    orderId: string,
    paymentId: string,
    mobileMoney: MobileMoneyDetails | undefined,
    signal?: AbortSignal,
  ) =>
    apiRequest<PayOrderResult>(`/orders/${encodeURIComponent(orderId)}/pay`, {
      method: 'POST',
      body: { paymentId, ...mobileMoney },
      signal,
      timeoutMs: PAYMENT_TIMEOUT_MS,
    }),
};

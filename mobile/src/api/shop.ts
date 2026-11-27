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

  /**
   * `simulateLostResponse` (démo) : le serveur enregistre le paiement puis coupe la
   * connexion sans répondre, comme si le réseau avait lâché au mauvais moment.
   */
  payOrder: (
    orderId: string,
    paymentId: string,
    mobileMoney: MobileMoneyDetails | undefined,
    options: { simulateLostResponse?: boolean; signal?: AbortSignal } = {},
  ) =>
    apiRequest<PayOrderResult>(`/orders/${encodeURIComponent(orderId)}/pay`, {
      method: 'POST',
      body: { paymentId, ...mobileMoney },
      headers: options.simulateLostResponse ? { 'X-Simulate-Network-Failure': 'drop-response' } : undefined,
      signal: options.signal,
      timeoutMs: PAYMENT_TIMEOUT_MS,
    }),
};

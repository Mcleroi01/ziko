import { apiRequest } from './client';
import type { Order, PayOrderResult, Product } from './types';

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
  payOrder: (orderId: string, paymentId: string, simulateLostResponse = false) =>
    apiRequest<PayOrderResult>(`/orders/${encodeURIComponent(orderId)}/pay`, {
      method: 'POST',
      body: { paymentId },
      headers: simulateLostResponse ? { 'X-Simulate-Network-Failure': 'drop-response' } : undefined,
    }),
};

/** Codes d'erreur stables : l'app s'appuie dessus, jamais sur le texte du message. */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_CHANGED'
  | 'PRODUCT_ADMIN_REQUIRED'
  | 'ORDER_NOT_FOUND'
  | 'INSUFFICIENT_STOCK'
  | 'ORDER_ALREADY_PAID'
  | 'PAYMENT_ID_ALREADY_USED'
  | 'PAYMENT_DECLINED'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

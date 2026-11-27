import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MobileMoneyDetails } from '@/api/shop';

/**
 * Tentative de paiement en cours, sauvegardée sur le téléphone AVANT l'envoi au serveur.
 *
 * Si l'app est fermée (ou plante) pendant un paiement, on retrouve au prochain passage
 * la commande et le MÊME identifiant de paiement : le nouvel essai reste sans risque.
 */
export interface PaymentAttempt {
  productId: string;
  orderId: string;
  paymentId: string;
  quantity: number;
  productName?: string;
  total?: number;
  /** Opérateur et numéro : renvoyés à l'identique à chaque nouvel essai. */
  mobileMoney?: MobileMoneyDetails;
}

const key = (productId: string) => `payment-attempt:${productId}`;

export async function loadAttempt(productId: string): Promise<PaymentAttempt | null> {
  try {
    const raw = await AsyncStorage.getItem(key(productId));
    return raw ? (JSON.parse(raw) as PaymentAttempt) : null;
  } catch {
    return null;
  }
}

export async function saveAttempt(attempt: PaymentAttempt): Promise<void> {
  await AsyncStorage.setItem(key(attempt.productId), JSON.stringify(attempt));
}

export async function clearAttempt(productId: string): Promise<void> {
  // Une confirmation serveur reste valable si le nettoyage local échoue.
  await AsyncStorage.removeItem(key(productId)).catch(() => {});
}

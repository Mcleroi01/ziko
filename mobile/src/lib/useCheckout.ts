import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, NetworkError, errorMessage } from '@/api/client';
import { shopApi, type MobileMoneyDetails } from '@/api/shop';
import type { Order } from '@/api/types';
import { currentOnlineStatus, watchConnectionLoss } from './connectivity';
import { clearAttempt, loadAttempt, saveAttempt, type PaymentAttempt } from './payment-attempts';

/**
 * Les états possibles de l'écran de paiement. Chaque état correspond à ce que l'app
 * SAIT réellement, et l'écran affiche un message différent pour chacun.
 */
export type CheckoutState =
  /** Le client choisit la quantité. `error` : la commande n'a pas pu être créée. */
  | { phase: 'editing'; error?: string }
  | { phase: 'restoring' }
  | { phase: 'creating-order' }
  /** En attente de l'opérateur : le client confirme sur son téléphone (quelques secondes). */
  | { phase: 'paying'; attempt: PaymentAttempt; startedAt: number }
  /**
   * Pas de réponse du serveur : le paiement est peut-être passé, peut-être pas.
   * Seule action proposée : réessayer avec le MÊME identifiant de paiement.
   */
  | { phase: 'uncertain'; attempt: PaymentAttempt; message: string; reason: UncertainReason }
  /**
   * La commande est payée. `confirmation` dit comment on le sait :
   * - 'now' : payé à l'instant ;
   * - 'replayed' : le paiement avait déjà été reçu lors d'un envoi précédent (aucun nouveau débit) ;
   * - 'already-paid' : la commande était déjà payée (aucun nouveau débit).
   */
  | { phase: 'paid'; order: Order; confirmation: 'now' | 'replayed' | 'already-paid' }
  /** Refus définitif du serveur (ex. stock épuisé entre-temps). Rien n'a été débité. */
  | { phase: 'rejected'; message: string; declined?: boolean };

/**
 * connection-lost : le téléphone a perdu internet pendant le paiement ;
 * no-response : le serveur n'a pas répondu (délai dépassé, réponse perdue, panne) ;
 * pending : tentative retrouvée au retour sur l'écran, jamais confirmée.
 */
export type UncertainReason = 'connection-lost' | 'no-response' | 'pending';

const CONNECTION_LOST_MESSAGE =
  "La connexion internet a été coupée pendant le paiement. Nous ne savons pas encore si l'opérateur a validé votre paiement.";

export function useCheckout(productId: string) {
  const [state, setState] = useState<CheckoutState>({ phase: 'restoring' });
  // Verrou contre le double appui : un seul envoi à la fois, même si l'écran n'a pas encore été redessiné.
  const inFlight = useRef(false);

  const sendPayment = useCallback(
    async (attempt: PaymentAttempt, simulateLostResponse: boolean) => {
      setState({ phase: 'paying', attempt, startedAt: Date.now() });
      // Dès que le téléphone perd internet, on abandonne l'attente : inutile de laisser le
      // client devant un sablier. Le serveur, lui, a peut-être déjà reçu la demande.
      const controller = new AbortController();
      let connectionLost = false;
      const stopWatching = watchConnectionLoss(() => {
        connectionLost = true;
        controller.abort();
      });
      try {
        const result = await shopApi.payOrder(attempt.orderId, attempt.paymentId, attempt.mobileMoney, {
          simulateLostResponse,
          signal: controller.signal,
        });
        await clearAttempt(productId);
        setState({
          phase: 'paid',
          order: result.order,
          confirmation: result.outcome === 'PAID' ? 'now' : 'replayed',
        });
      } catch (error) {
        if (error instanceof NetworkError) {
          // On garde la tentative (et son identifiant) pour le prochain essai.
          setState(
            connectionLost
              ? { phase: 'uncertain', attempt, reason: 'connection-lost', message: CONNECTION_LOST_MESSAGE }
              : { phase: 'uncertain', attempt, reason: 'no-response', message: error.message },
          );
          return;
        }
        if (error instanceof ApiError && error.code === 'PAYMENT_DECLINED') {
          // Refus de l'opérateur : définitif pour cet identifiant, un nouvel essai en créera un autre.
          await clearAttempt(productId);
          setState({ phase: 'rejected', message: error.message, declined: true });
          return;
        }
        if (error instanceof ApiError && error.code === 'ORDER_ALREADY_PAID') {
          await clearAttempt(productId);
          const order = extractOrder(error.details) ?? (await shopApi.getOrder(attempt.orderId).catch(() => null));
          if (order) {
            setState({ phase: 'paid', order, confirmation: 'already-paid' });
            return;
          }
        }
        await clearAttempt(productId);
        setState({ phase: 'rejected', message: errorMessage(error) });
      } finally {
        stopWatching();
      }
    },
    [productId],
  );

  /** Au retour sur l'écran : reprend un paiement resté sans réponse (app fermée, réseau coupé...). */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const attempt = await loadAttempt(productId);
      if (cancelled) return;
      if (!attempt) {
        setState({ phase: 'editing' });
        return;
      }
      try {
        const order = await shopApi.getOrder(attempt.orderId);
        if (cancelled) return;
        if (order.status === 'PAID') {
          await clearAttempt(productId);
          setState({ phase: 'paid', order, confirmation: 'replayed' });
        } else {
          setState({
            phase: 'uncertain',
            attempt: { ...attempt, productName: order.productName, total: order.total },
            reason: 'pending',
            message: 'Le serveur indique que cette commande est encore en attente.',
          });
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.code === 'ORDER_NOT_FOUND') {
          await clearAttempt(productId);
          setState({ phase: 'editing' });
        } else {
          setState({ phase: 'uncertain', attempt, reason: 'no-response', message: errorMessage(error) });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  /** Premier appui sur « Payer » : crée la commande, génère l'identifiant de paiement, l'envoie. */
  const pay = useCallback(
    async (quantity: number, mobileMoney: MobileMoneyDetails, simulateLostResponse: boolean) => {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        // Sans internet, on le SAIT avant d'envoyer quoi que ce soit : refus clair, aucun risque.
        if ((await currentOnlineStatus()) === false) {
          setState({
            phase: 'editing',
            error: "Pas de connexion internet. Aucune commande ni aucun paiement n'a été envoyé.",
          });
          return;
        }
        setState({ phase: 'creating-order' });
        let order: Order;
        try {
          order = await shopApi.createOrder(productId, quantity);
        } catch (error) {
          setState({ phase: 'editing', error: errorMessage(error) });
          return;
        }
        const attempt: PaymentAttempt = {
          productId,
          orderId: order.id,
          // Généré UNE fois, sauvegardé AVANT l'envoi, réutilisé à chaque nouvel essai.
          paymentId: Crypto.randomUUID(),
          quantity: order.quantity,
          productName: order.productName,
          total: order.total,
          mobileMoney,
        };
        try {
          await saveAttempt(attempt);
        } catch {
          setState({ phase: 'editing', error: "Impossible d'enregistrer la référence de paiement sur cet appareil. Aucun paiement n'a été envoyé." });
          return;
        }
        await sendPayment(attempt, simulateLostResponse);
      } finally {
        inFlight.current = false;
      }
    },
    [productId, sendPayment],
  );

  /** « Réessayer » : renvoie exactement le même paiement (même commande, même identifiant). */
  const retry = useCallback(
    async (simulateLostResponse: boolean) => {
      if (inFlight.current || state.phase !== 'uncertain') return;
      inFlight.current = true;
      try {
        if ((await currentOnlineStatus()) === false) {
          setState({
            ...state,
            reason: 'connection-lost',
            message: "Toujours pas de connexion internet. Réessayez dès que le réseau revient : rien n'a été renvoyé.",
          });
          return;
        }
        await sendPayment(state.attempt, simulateLostResponse);
      } finally {
        inFlight.current = false;
      }
    },
    [sendPayment, state],
  );

  const startOver = useCallback(() => setState({ phase: 'editing' }), []);

  return { state, pay, retry, startOver };
}

function extractOrder(details: unknown): Order | null {
  if (typeof details === 'object' && details !== null && 'order' in details) {
    return (details as { order: Order }).order;
  }
  return null;
}

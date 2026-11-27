import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { shopApi } from '@/api/shop';
import type { Product } from '@/api/types';
import { QuantityStepper } from '@/components/QuantityStepper';
import { Banner, Button, ErrorView, LoadingView } from '@/components/ui';
import { formatFC } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { useCheckout, type CheckoutState } from '@/lib/useCheckout';
import { colors, radius, spacing } from '@/theme';

const DEMO_TOOLS = process.env.EXPO_PUBLIC_DEMO_TOOLS !== 'false';

/** Écran 3 : la commande et son paiement. */
export default function CheckoutScreen() {
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const product = useAsync(() => shopApi.getProduct(productId), [productId]);
  const checkout = useCheckout(productId);

  if (product.state.status === 'loading' && !product.state.data) return <LoadingView />;
  if (product.state.status === 'error' && !product.state.data) {
    return <ErrorView message={product.state.error} onRetry={product.reload} />;
  }
  if (checkout.state.phase === 'restoring') return <LoadingView label="Vérification de vos paiements…" />;

  return <CheckoutContent product={product.state.data!} checkout={checkout} onReloadProduct={product.reload} />;
}

interface ContentProps {
  product: Product;
  checkout: ReturnType<typeof useCheckout>;
  onReloadProduct: () => Promise<void>;
}

function CheckoutContent({ product, checkout, onReloadProduct }: ContentProps) {
  const { state } = checkout;
  const [quantity, setQuantity] = useState(1);
  // Démo : le prochain envoi sera enregistré par le serveur, mais sa réponse sera « perdue ».
  const [simulateCut, setSimulateCut] = useState(false);

  // Une fois la commande créée, la quantité est celle de la commande, plus celle du sélecteur.
  const lockedQuantity = 'attempt' in state ? state.attempt.quantity : state.phase === 'paid' ? state.order.quantity : null;
  const shownQuantity = lockedQuantity ?? quantity;
  const total = state.phase === 'paid' ? state.order.total : product.price * shownQuantity;
  const busy = state.phase === 'creating-order' || state.phase === 'paying';
  const editable = state.phase === 'editing';
  const maxQuantity = Math.max(1, product.stock);

  const takeSimulateFlag = () => {
    const flag = simulateCut;
    setSimulateCut(false);
    return flag;
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.name}>{product.name}</Text>
        <Text style={styles.muted}>{formatFC(product.price)} l'unité</Text>

        <View style={styles.row}>
          <Text style={styles.label}>Quantité</Text>
          {editable ? (
            <QuantityStepper value={quantity} max={maxQuantity} onChange={setQuantity} />
          ) : (
            <Text style={styles.value}>{shownQuantity}</Text>
          )}
        </View>
        {editable ? <Text style={styles.muted}>{product.stock} disponible(s)</Text> : null}

        <View style={[styles.row, styles.totalRow]}>
          <Text style={styles.label}>Total</Text>
          <Text style={styles.total}>{formatFC(total)}</Text>
        </View>
      </View>

      <StatusMessage state={state} />

      <Actions
        state={state}
        busy={busy}
        soldOut={product.stock === 0}
        onPay={() => checkout.pay(quantity, takeSimulateFlag())}
        onRetry={() => checkout.retry(takeSimulateFlag())}
        onStartOver={() => {
          setQuantity(1);
          checkout.startOver();
          void onReloadProduct();
        }}
      />

      {DEMO_TOOLS && (state.phase === 'editing' || state.phase === 'uncertain') ? (
        <View style={styles.demo}>
          <View style={styles.demoText}>
            <Text style={styles.demoTitle}>Mode démo : simuler une coupure</Text>
            <Text style={styles.muted}>
              Le serveur enregistrera le paiement, mais sa réponse n'arrivera jamais au téléphone.
            </Text>
          </View>
          <Switch value={simulateCut} onValueChange={setSimulateCut} accessibilityLabel="Simuler une coupure réseau" />
        </View>
      ) : null}
    </ScrollView>
  );
}

function StatusMessage({ state }: { state: CheckoutState }) {
  switch (state.phase) {
    case 'editing':
      return state.error ? (
        <Banner tone="danger" title="Commande impossible">
          {state.error}
        </Banner>
      ) : null;
    case 'creating-order':
      return <Banner tone="info" title="Création de la commande…" />;
    case 'paying':
      return <Banner tone="info" title="Paiement en cours…">Merci de patienter, ne fermez pas l'application.</Banner>;
    case 'uncertain':
      return (
        <Banner tone="warning" title="Paiement non confirmé">
          {state.message}
          {'\n\n'}Nous ne savons pas encore si votre paiement est passé. Vous pouvez réessayer sans crainte : c'est le
          même paiement qui sera renvoyé, vous ne serez jamais débité deux fois.
          {'\n\n'}Réf. paiement : {shortRef(state.attempt.paymentId)}
        </Banner>
      );
    case 'paid':
      return (
        <Banner tone="success" title="Commande payée ✓">
          {state.confirmation === 'now'
            ? 'Votre paiement a bien été reçu.'
            : "Votre paiement avait déjà été reçu. Aucun nouveau débit n'a été effectué."}
          {'\n\n'}Commande n° {shortRef(state.order.id)} · {formatFC(state.order.total)}
          {state.order.paymentId ? `\nRéf. paiement : ${shortRef(state.order.paymentId)}` : ''}
        </Banner>
      );
    case 'rejected':
      return (
        <Banner tone="danger" title="Paiement refusé">
          {state.message}
          {'\n\n'}Vous n'avez pas été débité.
        </Banner>
      );
    case 'restoring':
      return null;
  }
}

interface ActionsProps {
  state: CheckoutState;
  busy: boolean;
  soldOut: boolean;
  onPay: () => void;
  onRetry: () => void;
  onStartOver: () => void;
}

function Actions({ state, busy, soldOut, onPay, onRetry, onStartOver }: ActionsProps) {
  switch (state.phase) {
    case 'editing':
    case 'creating-order':
    case 'paying':
      return <Button label="Payer" onPress={onPay} loading={busy} disabled={soldOut} />;
    case 'uncertain':
      return <Button label="Réessayer le paiement" onPress={onRetry} />;
    case 'paid':
      return <Button label="Retour à la boutique" onPress={goHome} />;
    case 'rejected':
      return (
        <View style={styles.actions}>
          <Button label="Recommencer" onPress={onStartOver} />
          <Button label="Retour à la boutique" variant="secondary" onPress={goHome} />
        </View>
      );
    case 'restoring':
      return null;
  }
}

/** Retour à la liste, même si l'écran a été ouvert directement (app relancée, lien). */
function goHome(): void {
  if (router.canDismiss()) router.dismissAll();
  else router.replace('/');
}

/** Les 8 premiers caractères suffisent pour qu'un client cite sa référence au service client. */
function shortRef(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

const styles = StyleSheet.create({
  container: { padding: spacing.md, gap: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  name: { fontSize: 20, fontWeight: '700', color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginTop: spacing.sm },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md, marginTop: spacing.md },
  label: { fontSize: 16, color: colors.text },
  value: { fontSize: 20, fontWeight: '700', color: colors.text },
  total: { fontSize: 22, fontWeight: '800', color: colors.text, flexShrink: 1, textAlign: 'right' },
  actions: { gap: spacing.sm },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  demoText: { flex: 1, gap: spacing.xs },
  demoTitle: { fontSize: 14, fontWeight: '600', color: colors.text },
});

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { shopApi, type MobileMoneyDetails } from '@/api/shop';
import type { MobileMoneyOperator, Order, Product } from '@/api/types';
import { MobileMoneyForm } from '@/components/MobileMoneyForm';
import { PaymentProgress } from '@/components/PaymentProgress';
import { ProductImage } from '@/components/ProductImage';
import { QuantityStepper } from '@/components/QuantityStepper';
import { ActionFooter, Banner, Button, ErrorView, LoadingView, StockBadge } from '@/components/ui';
import { useOnlineStatus } from '@/lib/connectivity';
import { formatFC } from '@/lib/format';
import { detectOperator, normalizeCongoPhone, operatorInfo, phoneError } from '@/lib/mobile-money';
import { useAsync } from '@/lib/useAsync';
import { useCheckout, type CheckoutState } from '@/lib/useCheckout';
import { colors, contentWidth, radius, spacing } from '@/theme';

const DEMO_TOOLS = process.env.EXPO_PUBLIC_DEMO_TOOLS !== 'false';
const MAX_ORDER_QUANTITY = 1_000;

/** Écran 3 : la commande et son paiement. */
export default function CheckoutScreen() {
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const product = useAsync(() => shopApi.getProduct(productId), [productId]);
  const checkout = useCheckout(productId);

  const { phase } = checkout.state;
  if (phase === 'restoring') return <LoadingView label="Vérification de vos paiements…" />;

  if (!product.state.data && (phase === 'editing' || phase === 'creating-order')) {
    return product.state.status === 'error'
      ? <ErrorView message={product.state.error} onRetry={product.reload} />
      : <LoadingView label="Chargement du produit…" />;
  }

  return <CheckoutContent product={product.state.data} checkout={checkout} onReloadProduct={product.reload} />;
}

interface ContentProps {
  product?: Product;
  checkout: ReturnType<typeof useCheckout>;
  onReloadProduct: () => Promise<void>;
}

function CheckoutContent({ product, checkout, onReloadProduct }: ContentProps) {
  const { state } = checkout;
  const [quantity, setQuantity] = useState(1);
  // Démo : le prochain envoi sera enregistré par le serveur, mais sa réponse sera « perdue ».
  const [simulateCut, setSimulateCut] = useState(false);
  const [operator, setOperator] = useState<MobileMoneyOperator | null>(null);
  const [phone, setPhone] = useState('');
  const online = useOnlineStatus();

  const normalizedPhone = normalizeCongoPhone(phone);
  const mobileMoney: MobileMoneyDetails | null =
    operator && normalizedPhone && !phoneError(phone, operator) ? { operator, phone: normalizedPhone } : null;
  const onPhoneChange = (value: string) => {
    setPhone(value);
    // Présélectionne l'opérateur d'après le numéro (081… → M-Pesa), sans écraser un choix cohérent.
    const detected = detectOperator(value);
    if (detected) setOperator(detected);
  };

  const attempt = 'attempt' in state ? state.attempt : null;
  const editable = state.phase === 'editing';
  const soldOut = !product?.stock;
  const maxQuantity = Math.max(1, Math.min(product?.stock ?? 0, MAX_ORDER_QUANTITY));
  const shownQuantity = attempt?.quantity ?? Math.min(quantity, maxQuantity);
  const productName = attempt?.productName ?? product?.name;
  const unitPrice = attempt
    ? (attempt.total === undefined ? null : attempt.total / attempt.quantity)
    : product?.price;
  const total = attempt?.total ?? ((editable || state.phase === 'creating-order') && product ? product.price * shownQuantity : null);

  const takeSimulateFlag = () => {
    const flag = simulateCut;
    setSimulateCut(false);
    return flag;
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.container}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        keyboardDismissMode={Platform.select({ ios: 'interactive', android: 'on-drag', default: 'none' })}
        keyboardShouldPersistTaps="handled"
      >
        {online === false && state.phase !== 'paid' ? (
          <Banner tone="danger" title="Pas de connexion internet">
            Vérifiez votre Wi-Fi ou vos données mobiles.
          </Banner>
        ) : null}
        {state.phase === 'paid' ? <Receipt order={state.order} confirmation={state.confirmation} /> : state.phase === 'paying' ? (
          <PaymentProgress
            mobileMoney={state.attempt.mobileMoney}
            total={state.attempt.total}
            startedAt={state.startedAt}
            online={online}
          />
        ) : (
          <>
            <StatusMessage state={state} />
            <View style={styles.card}>
              <Text style={styles.sectionTitle} accessibilityRole="header">Récapitulatif</Text>
              <View style={styles.productRow}>
                {productName ? <ProductImage name={productName} style={styles.thumbnail} /> : null}
                <View style={styles.productText}>
                  <Text style={styles.name}>{productName ?? 'Votre commande'}</Text>
                  {unitPrice != null ? <Text style={styles.muted}>{formatFC(unitPrice)} par unité</Text> : null}
                </View>
              </View>

              {state.phase !== 'rejected' ? (
                <>
                  <View style={styles.row}>
                    <View style={styles.quantityLabel}>
                      <Text style={styles.label}>Quantité</Text>
                      {editable && product ? <StockBadge stock={product.stock} /> : null}
                    </View>
                    {editable && product?.stock ? (
                      <QuantityStepper value={shownQuantity} max={maxQuantity} onChange={(value) => {
                        Keyboard.dismiss();
                        setQuantity(value);
                      }} />
                    ) : (
                      <Text style={styles.value}>{product?.stock === 0 && editable ? '—' : shownQuantity}</Text>
                    )}
                  </View>
                  <View style={[styles.row, styles.totalRow]}>
                    <Text style={styles.label}>Total</Text>
                    <Text style={styles.total} accessibilityLiveRegion="polite">
                      {editable && soldOut ? '—' : total != null ? formatFC(total) : 'À confirmer'}
                    </Text>
                  </View>
                </>
              ) : null}
            </View>

            {editable && !soldOut ? (
              <MobileMoneyForm
                operator={operator}
                phone={phone}
                onOperatorChange={setOperator}
                onPhoneChange={onPhoneChange}
                showTestHint={DEMO_TOOLS}
              />
            ) : null}

            {attempt ? <Reference label="Référence du paiement" value={attempt.paymentId} /> : null}

            {DEMO_TOOLS && ((editable && !soldOut) || state.phase === 'uncertain') ? (
              <View style={styles.demo}>
                <View style={styles.demoText}>
                  <Text style={styles.demoTitle}>Mode démo</Text>
                  <Text style={styles.muted}>Couper la réponse du serveur après le paiement.</Text>
                </View>
                <Switch
                  value={simulateCut}
                  onValueChange={(value) => {
                    Keyboard.dismiss();
                    setSimulateCut(value);
                  }}
                  accessibilityLabel="Simuler une coupure réseau"
                  trackColor={{ false: colors.border, true: colors.primary }}
                />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <ActionFooter>
        <Actions
          state={state}
          total={total}
          soldOut={soldOut}
          canPay={mobileMoney !== null}
          online={online}
          onPay={() => {
            Keyboard.dismiss();
            if (mobileMoney) void checkout.pay(shownQuantity, mobileMoney, takeSimulateFlag());
          }}
          onRetry={() => { void checkout.retry(takeSimulateFlag()); }}
          onStartOver={() => {
            setQuantity(1);
            checkout.startOver();
            void onReloadProduct();
          }}
        />
      </ActionFooter>
    </View>
  );
}

function StatusMessage({ state }: { state: Exclude<CheckoutState, { phase: 'paid' }> }) {
  switch (state.phase) {
    case 'editing':
      return state.error ? (
        <Banner tone="danger" title="Commande impossible">
          {state.error}
        </Banner>
      ) : null;
    case 'uncertain':
      return (
        <Banner tone="warning" title={state.reason === 'connection-lost' ? 'Connexion perdue pendant le paiement' : 'Paiement non confirmé'}>
          {state.message}
          {'\n\n'}Réessayez avec la même référence. Si le paiement est déjà passé, aucun montant ne sera prélevé à nouveau.
        </Banner>
      );
    case 'rejected':
      return (
        <Banner tone="danger" title={state.declined ? "Paiement refusé par l'opérateur" : 'Paiement refusé'}>
          {state.message}
          {/* Le message de refus de l'opérateur le dit déjà. */}
          {state.declined ? null : "\n\nVous n'avez pas été débité."}
        </Banner>
      );
    default:
      return null;
  }
}

function Receipt({ order, confirmation }: { order: Order; confirmation: Extract<CheckoutState, { phase: 'paid' }>['confirmation'] }) {
  return (
    <>
      <View style={styles.receipt} accessibilityLiveRegion="polite">
        <View style={styles.check} aria-hidden><Text style={styles.checkText}>✓</Text></View>
        <Text style={styles.receiptTitle} accessibilityRole="header">Commande payée</Text>
        <Text style={styles.receiptAmount}>{formatFC(order.total)}</Text>
        <Text style={styles.receiptMessage}>
          {confirmation === 'now' ? 'Votre paiement a bien été reçu.' : 'Votre paiement était déjà enregistré. Aucun nouveau débit.'}
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle} accessibilityRole="header">Détails de la commande</Text>
        <View style={styles.productRow}>
          <ProductImage name={order.productName} style={styles.thumbnail} />
          <View style={styles.productText}>
            <Text style={styles.name}>{order.productName}</Text>
            <Text style={styles.muted}>Quantité {order.quantity}</Text>
          </View>
        </View>
        <Reference label="Référence de la commande" value={order.id} />
        {order.payment ? (
          <Reference
            label={`Payé avec ${operatorInfo(order.payment.operator).label} · ${order.payment.phone}`}
            value={`Transaction ${order.payment.operatorReference}`}
          />
        ) : null}
        {order.paymentId ? <Reference label="Référence du paiement" value={order.paymentId} /> : null}
      </View>
    </>
  );
}

function Reference({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.reference}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.referenceValue} selectable>{value}</Text>
    </View>
  );
}

interface ActionsProps {
  state: CheckoutState;
  total: number | null;
  soldOut: boolean;
  canPay: boolean;
  online: boolean | null;
  onPay: () => void;
  onRetry: () => void;
  onStartOver: () => void;
}

function Actions({ state, total, soldOut, canPay, online, onPay, onRetry, onStartOver }: ActionsProps) {
  switch (state.phase) {
    case 'editing':
      if (soldOut || total == null) return <Button label="Indisponible" onPress={onPay} disabled />;
      return <Button label={canPay ? `Payer ${formatFC(total)}` : 'Saisissez votre numéro'} onPress={onPay} disabled={!canPay} />;
    case 'creating-order':
      return <Button label="Création de la commande…" onPress={onPay} loading />;
    case 'paying':
      return <Button label="En attente de l'opérateur…" onPress={onPay} loading />;
    case 'uncertain':
      return online === false
        ? <Button label="En attente du réseau…" onPress={onRetry} disabled />
        : <Button label="Réessayer le paiement" onPress={onRetry} />;
    case 'paid':
      return <Button label="Retour à la boutique" onPress={goHome} />;
    case 'rejected':
      return (
        <>
          <Button label="Recommencer" onPress={onStartOver} />
          <Button label="Retour à la boutique" variant="secondary" onPress={goHome} />
        </>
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

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { padding: spacing.md, gap: spacing.md, width: '100%', maxWidth: contentWidth, alignSelf: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: colors.text, letterSpacing: -0.35 },
  productRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  productText: { flex: 1, minWidth: 0, gap: spacing.xs },
  thumbnail: { width: 68, borderRadius: radius.md },
  name: { fontSize: 17, fontWeight: '700', color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  quantityLabel: { gap: spacing.xs, flexShrink: 1 },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  label: { fontSize: 16, fontWeight: '700', color: colors.text },
  value: { fontSize: 19, fontWeight: '700', color: colors.text },
  total: { fontSize: 24, fontWeight: '800', color: colors.primary, fontVariant: ['tabular-nums'], flexShrink: 1 },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  demoText: { flex: 1, gap: spacing.xs },
  demoTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  receipt: { alignItems: 'center', borderRadius: radius.xl, backgroundColor: colors.successBg, padding: spacing.lg, gap: spacing.sm },
  check: { alignItems: 'center', justifyContent: 'center', width: 50, height: 50, borderRadius: 25, backgroundColor: colors.primary },
  checkText: { color: colors.onPrimary, fontWeight: '800', fontSize: 25 },
  receiptTitle: { fontWeight: '800', fontSize: 25, textAlign: 'center', color: colors.primary },
  receiptAmount: { fontWeight: '800', fontSize: 33, color: colors.text, textAlign: 'center', fontVariant: ['tabular-nums'] },
  receiptMessage: { color: colors.success, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  reference: { backgroundColor: colors.tinted, borderRadius: radius.md, padding: 12, gap: spacing.xs },
  referenceValue: { fontSize: 13, lineHeight: 19, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
});

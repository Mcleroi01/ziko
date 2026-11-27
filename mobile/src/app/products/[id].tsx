import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { shopApi } from '@/api/shop';
import { ProductImage } from '@/components/ProductImage';
import { ActionFooter, Banner, Button, ErrorView, LoadingView, StockBadge } from '@/components/ui';
import { formatFC } from '@/lib/format';
import { loadAttempt } from '@/lib/payment-attempts';
import { useAsync } from '@/lib/useAsync';
import { colors, contentWidth, radius, spacing } from '@/theme';

/** Écran 2 : la fiche produit. */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, reload } = useAsync(() => shopApi.getProduct(id), [id]);
  const [pendingProduct, setPendingProduct] = useState<string | null>(null);

  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadAttempt(id).then((attempt) => {
        if (active) setPendingProduct(attempt ? id : null);
      });
      if (firstFocus.current) {
        firstFocus.current = false;
      } else {
        void reload();
      }
      return () => { active = false; };
    }, [id, reload]),
  );

  const hasPendingPayment = pendingProduct === id;
  const openCheckout = () => router.push({ pathname: '/checkout/[productId]', params: { productId: id } });
  if (state.status === 'loading' && !state.data) return <LoadingView />;
  if (state.status === 'error' && !state.data) {
    return (
      <View style={styles.screen}>
        <ErrorView message={state.error} onRetry={reload} />
        {hasPendingPayment ? (
          <ActionFooter><Button label="Reprendre le paiement" onPress={openCheckout} /></ActionFooter>
        ) : null}
      </View>
    );
  }

  const product = state.data!;
  const soldOut = product.stock === 0;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.container}>
        <ProductImage name={product.name} style={styles.photo} />
        <View style={styles.details}>
          <StockBadge stock={product.stock} />
          <Text style={styles.name} accessibilityRole="header">{product.name}</Text>
          <View style={styles.priceGroup}>
            <Text style={styles.price}>{formatFC(product.price)}</Text>
            <Text style={styles.unit}>par unité</Text>
          </View>
        </View>
        {hasPendingPayment ? (
          <Banner tone="warning" title="Paiement à vérifier">Reprenez votre commande pour vérifier son paiement.</Banner>
        ) : null}
        {state.status === 'error' ? (
          <Banner tone="warning" title="Stock non actualisé">{state.error}</Banner>
        ) : null}
      </ScrollView>
      <ActionFooter>
        <Button
          label={hasPendingPayment ? 'Reprendre le paiement' : soldOut ? 'Indisponible' : 'Commander'}
          disabled={soldOut && !hasPendingPayment}
          onPress={openCheckout}
        />
      </ActionFooter>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { padding: spacing.md, gap: spacing.md, width: '100%', maxWidth: contentWidth, alignSelf: 'center' },
  photo: { width: '100%', maxWidth: 490, aspectRatio: 1.22, borderRadius: radius.xl, alignSelf: 'center' },
  details: { gap: spacing.sm, paddingVertical: spacing.xs },
  name: { fontSize: 30, lineHeight: 36, fontWeight: '800', color: colors.text, letterSpacing: -0.6 },
  priceGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing.sm },
  price: { fontSize: 29, fontWeight: '800', color: colors.primary, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, color: colors.muted },
});

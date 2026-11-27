import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { shopApi } from '@/api/shop';
import { Button, ErrorView, LoadingView } from '@/components/ui';
import { formatFC, formatStock } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { colors, radius, spacing } from '@/theme';

/** Écran 2 : la fiche produit. */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, reload } = useAsync(() => shopApi.getProduct(id), [id]);

  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void reload();
    }, [reload]),
  );

  if (state.status === 'loading' && !state.data) return <LoadingView />;
  if (state.status === 'error' && !state.data) return <ErrorView message={state.error} onRetry={reload} />;

  const product = state.data!;
  const soldOut = product.stock === 0;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <Text style={styles.name}>{product.name}</Text>
        <Text style={styles.price}>{formatFC(product.price)}</Text>
        <Text style={[styles.stock, soldOut && styles.soldOut]}>{formatStock(product.stock)}</Text>
      </View>
      <Button
        label={soldOut ? 'Indisponible' : 'Commander'}
        disabled={soldOut}
        onPress={() => router.push({ pathname: '/checkout/[productId]', params: { productId: product.id } })}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.md, gap: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  name: { fontSize: 24, fontWeight: '700', color: colors.text },
  price: { fontSize: 28, fontWeight: '800', color: colors.text },
  stock: { fontSize: 16, color: colors.muted },
  soldOut: { color: colors.danger, fontWeight: '600' },
});

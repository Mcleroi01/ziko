import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { shopApi } from '@/api/shop';
import type { Product } from '@/api/types';
import { ErrorView, LoadingView } from '@/components/ui';
import { formatFC, formatStock } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { colors, radius, spacing } from '@/theme';

/** Écran 1 : la liste des produits. */
export default function ProductListScreen() {
  const { state, reload } = useAsync(() => shopApi.listProducts(), []);
  const [search, setSearch] = useState('');

  // Recharge en revenant sur l'écran (le stock a pu changer après un paiement).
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

  const products = useMemo(() => {
    const all = state.data ?? [];
    const q = normalize(search.trim());
    return q ? all.filter((p) => normalize(p.name).includes(q)) : all;
  }, [state.data, search]);

  if (state.status === 'loading' && !state.data) return <LoadingView label="Chargement des produits…" />;
  if (state.status === 'error' && !state.data) return <ErrorView message={state.error} onRetry={reload} />;

  return (
    <FlatList
      data={products}
      keyExtractor={(p) => p.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={state.status === 'loading'} onRefresh={reload} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Rechercher un produit"
            placeholderTextColor={colors.muted}
            style={styles.search}
            autoCorrect={false}
            clearButtonMode="while-editing"
            accessibilityLabel="Rechercher un produit par nom"
          />
          {state.status === 'error' ? (
            <Text style={styles.staleWarning}>{state.error} Tirez vers le bas pour réessayer.</Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <Text style={styles.empty}>
          {search ? `Aucun produit ne correspond à « ${search} ».` : "Aucun produit pour l'instant."}
        </Text>
      }
      renderItem={({ item }) => <ProductRow product={item} />}
    />
  );
}

function ProductRow({ product }: { product: Product }) {
  const soldOut = product.stock === 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatFC(product.price)}, ${formatStock(product.stock)}`}
      onPress={() => router.push({ pathname: '/products/[id]', params: { id: product.id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardText}>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={[styles.stock, soldOut && styles.soldOut]}>{formatStock(product.stock)}</Text>
      </View>
      <Text style={styles.price}>{formatFC(product.price)}</Text>
    </Pressable>
  );
}

/** Recherche insensible à la casse et aux accents (« cafe » trouve « Café »). */
function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const styles = StyleSheet.create({
  list: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
  header: { marginBottom: spacing.sm, gap: spacing.sm },
  search: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    fontSize: 16,
    color: colors.text,
  },
  staleWarning: { color: colors.danger, fontSize: 14 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pressed: { opacity: 0.7 },
  cardText: { flex: 1, gap: spacing.xs },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  stock: { fontSize: 14, color: colors.muted },
  soldOut: { color: colors.danger, fontWeight: '600' },
  price: { fontSize: 16, fontWeight: '700', color: colors.text },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl, fontSize: 16 },
});

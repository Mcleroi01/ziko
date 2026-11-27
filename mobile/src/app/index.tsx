import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { shopApi } from '@/api/shop';
import type { Product } from '@/api/types';
import { ProductImage } from '@/components/ProductImage';
import { Banner, Button, ErrorView, LoadingView, StockBadge } from '@/components/ui';
import { formatFC, formatStock } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { colors, contentWidth, radius, spacing } from '@/theme';

/** Écran 1 : la liste des produits. */
export default function ProductListScreen() {
  const { state, reload } = useAsync(() => shopApi.listProducts(), []);
  const [search, setSearch] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const columns = width >= 350 && fontScale < 1.3 ? 2 : 1;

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
    return all.filter((product) => (!availableOnly || product.stock > 0) && (!q || normalize(product.name).includes(q)));
  }, [state.data, search, availableOnly]);

  const hasQuery = search.trim().length > 0 || availableOnly;
  const initialLoading = state.status === 'loading' && !state.data;
  const initialError = state.status === 'error' && !state.data;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <FlatList
        key={columns}
        data={products}
        numColumns={columns}
        keyExtractor={(p) => p.id}
        columnWrapperStyle={columns === 2 ? styles.columns : undefined}
        contentContainerStyle={styles.list}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl tintColor={colors.primary} colors={[colors.primary]} refreshing={state.status === 'loading'} onRefresh={reload} />}
        ListHeaderComponent={
          <>
            <View style={styles.hero}>
              <View style={styles.identity}>
                <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Text style={styles.markText} allowFontScaling={false}>BK</Text>
                </View>
                <Text style={styles.brand} accessibilityRole="header">Boutique Kin</Text>
              </View>
              <View style={styles.search}>
                <View style={styles.searchIcon} aria-hidden>
                  <View style={styles.searchRing} />
                  <View style={styles.searchHandle} />
                </View>
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Rechercher un produit"
                  placeholderTextColor={colors.muted}
                  style={styles.searchInput}
                  autoCorrect={false}
                  returnKeyType="search"
                  accessibilityLabel="Rechercher un produit par nom"
                />
                {search.length > 0 ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Effacer la recherche" onPress={() => setSearch('')} style={styles.clear}>
                    <Text style={styles.clearText}>×</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle} accessibilityRole="header">Catalogue</Text>
                {state.data ? (
                  <Text style={styles.resultCount} accessibilityLiveRegion="polite">
                    {products.length} {products.length === 1 ? 'produit' : 'produits'}
                  </Text>
                ) : null}
              </View>
              {state.data?.length ? (
                <View style={styles.filters}>
                  <Filter label="Tous les produits" selected={!availableOnly} onPress={() => setAvailableOnly(false)} />
                  <Filter label="En stock" selected={availableOnly} onPress={() => setAvailableOnly(true)} />
                </View>
              ) : null}
              {state.status === 'error' && state.data ? (
                <Banner tone="warning" title="Catalogue non actualisé">{state.error}</Banner>
              ) : null}
            </View>
          </>
        }
        ListEmptyComponent={
          initialLoading ? <LoadingView label="Chargement des produits…" /> :
          initialError ? <ErrorView message={state.error} onRetry={reload} /> : (
            <View style={styles.empty}>
              <Text accessibilityRole="header" style={styles.emptyTitle}>{hasQuery ? 'Aucun résultat' : 'Catalogue vide'}</Text>
              <Text style={styles.emptyText}>
                {hasQuery ? 'Essayez un autre terme ou retirez le filtre de stock.' : 'Les nouveaux produits apparaîtront ici.'}
              </Text>
              {hasQuery ? <Button label="Réinitialiser la recherche" variant="secondary" onPress={() => {
                setSearch('');
                setAvailableOnly(false);
              }} /> : null}
            </View>
          )
        }
        renderItem={({ item }) => <ProductCard product={item} twoColumns={columns === 2} />}
      />
    </SafeAreaView>
  );
}

function Filter({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      aria-pressed={selected}
      onPress={onPress}
      style={({ pressed }) => [styles.filter, selected && styles.selectedFilter, pressed && styles.pressed]}
    >
      <Text style={[styles.filterText, selected && styles.selectedFilterText]}>{label}</Text>
    </Pressable>
  );
}

function ProductCard({ product, twoColumns }: { product: Product; twoColumns: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatFC(product.price)}, ${formatStock(product.stock)}`}
      onPress={() => router.push({ pathname: '/products/[id]', params: { id: product.id } })}
      style={({ pressed }) => [styles.card, twoColumns ? styles.half : styles.compactCard, pressed && styles.pressed]}
    >
      <ProductImage name={product.name} style={twoColumns ? styles.photo : styles.compactPhoto} />
      <View style={styles.cardText}>
        <Text style={styles.name}>{product.name}</Text>
        <Text style={styles.price}>{formatFC(product.price)}</Text>
        <StockBadge stock={product.stock} />
      </View>
    </Pressable>
  );
}

/** Recherche insensible à la casse et aux accents (« cafe » trouve « Café »). */
function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: 12, flexGrow: 1, width: '100%', maxWidth: contentWidth, alignSelf: 'center' },
  hero: { padding: spacing.md, gap: spacing.md, borderRadius: radius.xl, backgroundColor: colors.primary },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  markText: { color: colors.primary, fontSize: 14, fontWeight: '800' },
  brand: { color: colors.onPrimary, fontSize: 27, fontWeight: '800', letterSpacing: -0.6, flexShrink: 1 },
  search: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingStart: 13,
    minHeight: 49,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 49,
    paddingVertical: 8,
    paddingEnd: 6,
    fontSize: 16,
    color: colors.text,
  },
  searchIcon: { width: 18, height: 18 },
  searchRing: { height: 12, width: 12, borderWidth: 1.7, borderColor: colors.primary, borderRadius: 6, top: 1, left: 1 },
  searchHandle: { position: 'absolute', width: 6, height: 1.7, backgroundColor: colors.primary, top: 13, left: 11, transform: [{ rotate: '45deg' }] },
  clear: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  clearText: { fontSize: 23, color: colors.primary, lineHeight: 26 },
  section: { gap: 10, marginTop: spacing.lg },
  sectionHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  sectionTitle: { fontSize: 23, fontWeight: '800', color: colors.text, letterSpacing: -0.4 },
  resultCount: { fontSize: 14, color: colors.muted },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  filter: { minHeight: 44, justifyContent: 'center', borderRadius: radius.xl, paddingHorizontal: 13, paddingVertical: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  filterText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  selectedFilter: { backgroundColor: colors.tinted, borderColor: colors.primary },
  selectedFilterText: { fontWeight: '800' },
  columns: { gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    flex: 1,
    minWidth: 0,
  },
  half: { maxWidth: '49%' },
  compactCard: { flexDirection: 'row' },
  pressed: { opacity: 0.78 },
  photo: { width: '100%', aspectRatio: 1.12 },
  compactPhoto: { width: 98, margin: 8, marginEnd: 0, alignSelf: 'flex-start', borderRadius: radius.md },
  cardText: { padding: 11, flex: 1, minWidth: 0, gap: 5 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.text, flex: 1 },
  price: { fontSize: 17, fontWeight: '800', color: colors.primary },
  empty: { alignSelf: 'center', width: '100%', maxWidth: 360, padding: spacing.md, marginTop: spacing.lg, gap: spacing.md },
  emptyTitle: { textAlign: 'center', color: colors.text, fontWeight: '800', fontSize: 20 },
  emptyText: { textAlign: 'center', color: colors.muted, fontSize: 16 },
});

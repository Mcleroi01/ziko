import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '@/theme';

const catalogue = require('../../assets/catalogue-produits.jpg');
// La planche de démo contient trois colonnes et deux rangées de photographies.
const cells: Record<string, readonly [number, number]> = {
  'pagne wax 6 yards': [0, 0],
  'sac de riz 25 kg': [1, 0],
  'huile de palme 5 l': [2, 0],
  'chikwangue (lot de 5)': [0, 1],
  'café du kivu 500 g': [1, 1],
  'téléphone android 64 go': [2, 1],
};

export function ProductImage({ name, style }: { name: string; style?: StyleProp<ViewStyle> }) {
  const cell = cells[name.trim().toLocaleLowerCase('fr')];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.frame, style]}>
      <Text allowFontScaling={false} style={styles.initial}>{name.trim().charAt(0).toUpperCase()}</Text>
      {cell ? (
        <Image
          accessible={false}
          source={catalogue}
          resizeMode="stretch"
          fadeDuration={0}
          style={[styles.atlas, { left: `${-cell[0] * 100}%`, top: `${-cell[1] * 100}%` }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    aspectRatio: 1,
    overflow: 'hidden',
    backgroundColor: colors.tinted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  atlas: { position: 'absolute', width: '300%', height: '200%' },
  initial: { fontSize: 32, color: colors.primary, fontWeight: '700' },
});

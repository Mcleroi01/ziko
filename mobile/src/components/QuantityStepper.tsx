import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@/theme';

interface Props {
  value: number;
  min?: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function QuantityStepper({ value, min = 1, max, disabled, onChange }: Props) {
  const canDecrease = !disabled && value > min;
  const canIncrease = !disabled && value < max;
  return (
    <View style={styles.row}>
      <StepButton label="−" a11y="Diminuer la quantité" enabled={canDecrease} onPress={() => onChange(value - 1)} />
      <Text style={styles.value} accessibilityLabel={`Quantité ${value}`}>
        {value}
      </Text>
      <StepButton label="+" a11y="Augmenter la quantité" enabled={canIncrease} onPress={() => onChange(value + 1)} />
    </View>
  );
}

function StepButton({ label, a11y, enabled, onPress }: { label: string; a11y: string; enabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={onPress}
      style={({ pressed }) => [styles.step, !enabled && styles.disabled, pressed && styles.pressed]}
    >
      <Text style={styles.stepLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.tinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: { fontSize: 24, fontWeight: '600', color: colors.text },
  value: { minWidth: 30, textAlign: 'center', fontSize: 20, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  disabled: { opacity: 0.48 },
  pressed: { backgroundColor: colors.accent },
});

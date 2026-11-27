import { useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MobileMoneyOperator } from '@/api/types';
import { OPERATORS, phoneError } from '@/lib/mobile-money';
import { colors, radius, spacing } from '@/theme';

interface Props {
  operator: MobileMoneyOperator | null;
  phone: string;
  onOperatorChange: (operator: MobileMoneyOperator) => void;
  onPhoneChange: (phone: string) => void;
  showTestHint: boolean;
}

/** Choix de l'opérateur Mobile Money et saisie du numéro qui sera débité. */
export function MobileMoneyForm({ operator, phone, onOperatorChange, onPhoneChange, showTestHint }: Props) {
  const [focused, setFocused] = useState(false);
  const error = phoneError(phone, operator);
  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">Payer avec Mobile Money</Text>

      <View style={styles.operators} accessibilityRole="radiogroup">
        {OPERATORS.map((op) => {
          const selected = op.id === operator;
          return (
            <Pressable
              key={op.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={op.label}
              onPress={() => {
                Keyboard.dismiss();
                onOperatorChange(op.id);
              }}
              style={[styles.operator, selected && { borderColor: op.color, backgroundColor: `${op.color}14` }]}
            >
              <View style={[styles.dot, { backgroundColor: op.color }]} />
              <Text style={[styles.operatorLabel, selected && styles.operatorLabelSelected]} numberOfLines={1}>
                {op.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.field}>
        <View style={styles.fieldHeader}>
          <Text style={styles.label}>Numéro à débiter</Text>
          {Platform.OS !== 'ios' && (focused || phone.length > 0) ? (
            <Pressable accessibilityRole="button" onPress={Keyboard.dismiss} style={styles.done}>
              <Text style={styles.doneLabel}>Terminé</Text>
            </Pressable>
          ) : null}
        </View>
        <TextInput
          value={phone}
          onChangeText={onPhoneChange}
          placeholder="081 234 5678"
          placeholderTextColor={colors.muted}
          keyboardType="phone-pad"
          returnKeyType="done"
          inputAccessoryViewButtonLabel={Platform.OS === 'ios' ? 'Terminé' : undefined}
          submitBehavior="blurAndSubmit"
          onSubmitEditing={Keyboard.dismiss}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoComplete="tel"
          maxLength={18}
          style={[styles.input, error ? styles.inputError : null]}
          accessibilityLabel="Numéro Mobile Money"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {showTestHint ? (
          <Text style={styles.hint}>
            Paiement simulé : aucun argent réel. Un numéro qui finit par 0000 simule un solde insuffisant.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.text, letterSpacing: -0.35 },
  operators: { gap: spacing.sm },
  operator: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.border,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  operatorLabel: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  operatorLabelSelected: { fontWeight: '800' },
  field: { gap: spacing.xs },
  fieldHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 44 },
  label: { fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 1 },
  done: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  doneLabel: { fontSize: 15, fontWeight: '700', color: colors.primary },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 18,
    letterSpacing: 0.5,
    color: colors.text,
    backgroundColor: colors.background,
  },
  inputError: { borderColor: colors.danger },
  error: { fontSize: 14, color: colors.danger },
  hint: { fontSize: 13, lineHeight: 18, color: colors.muted },
});

import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '@/theme';

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary';
}

export function Button({ label, onPress, disabled, loading, variant = 'primary' }: ButtonProps) {
  const isPrimary = variant === 'primary';
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        isPrimary ? styles.primary : styles.secondary,
        inactive && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isPrimary ? colors.onPrimary : colors.text} />
      ) : (
        <Text style={[styles.buttonLabel, !isPrimary && styles.secondaryLabel]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function LoadingView({ label = 'Chargement…' }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.centerText}>{label}</Text>
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.errorTitle}>Oups</Text>
      <Text style={styles.centerText}>{message}</Text>
      <View style={styles.retry}>
        <Button label="Réessayer" onPress={onRetry} />
      </View>
    </View>
  );
}

type Tone = 'success' | 'warning' | 'danger' | 'info';

const toneStyles: Record<Tone, { backgroundColor: string; color: string }> = {
  success: { backgroundColor: colors.successBg, color: colors.success },
  warning: { backgroundColor: colors.warningBg, color: colors.warning },
  danger: { backgroundColor: colors.dangerBg, color: colors.danger },
  info: { backgroundColor: colors.surface, color: colors.text },
};

export function Banner({ tone, title, children }: { tone: Tone; title: string; children?: ReactNode }) {
  const t = toneStyles[tone];
  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: t.backgroundColor, borderColor: t.color }]}
    >
      <Text style={[styles.bannerTitle, { color: t.color }]}>{title}</Text>
      {children ? <Text style={styles.bannerBody}>{children}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  buttonLabel: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  secondaryLabel: { color: colors.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  centerText: { marginTop: spacing.md, fontSize: 16, color: colors.muted, textAlign: 'center' },
  errorTitle: { fontSize: 22, fontWeight: '700', color: colors.text },
  retry: { marginTop: spacing.lg, alignSelf: 'stretch' },
  banner: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  bannerTitle: { fontSize: 16, fontWeight: '700' },
  bannerBody: { fontSize: 15, color: colors.text, lineHeight: 21 },
});

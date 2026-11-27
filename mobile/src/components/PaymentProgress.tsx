import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { MobileMoneyDetails } from '@/api/shop';
import { formatFC } from '@/lib/format';
import { operatorInfo } from '@/lib/mobile-money';
import { colors, radius, spacing } from '@/theme';

interface Props {
  mobileMoney?: MobileMoneyDetails;
  total?: number;
  startedAt: number;
  online: boolean | null;
}

/** Écran d'attente pendant que l'opérateur traite le paiement. */
export function PaymentProgress({ mobileMoney, total, startedAt, online }: Props) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setElapsed(Date.now() - startedAt), 500);
    return () => clearInterval(timer);
  }, [startedAt]);

  const op = mobileMoney ? operatorInfo(mobileMoney.operator) : null;
  const sent = elapsed > 800;

  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={op?.color ?? colors.primary} />
      <Text style={styles.title} accessibilityRole="header">
        {op ? `Paiement ${op.label} en cours` : 'Paiement en cours'}
      </Text>
      {total !== undefined ? <Text style={styles.amount}>{formatFC(total)}</Text> : null}

      <View style={styles.steps}>
        <Step done label="Commande créée" />
        <Step done={sent} active={!sent} label={op ? `Demande envoyée à ${op.label}` : 'Demande envoyée'} />
        <Step
          active={sent}
          label={mobileMoney ? `Confirmation sur le ${formatPhone(mobileMoney.phone)}` : 'Confirmation du paiement'}
        />
      </View>

      {online === false ? (
        <Text style={styles.offline}>Connexion internet perdue…</Text>
      ) : (
        <Text style={styles.muted}>Ne fermez pas l'application. Cela peut prendre quelques secondes.</Text>
      )}
    </View>
  );
}

function Step({ label, done, active }: { label: string; done?: boolean; active?: boolean }) {
  return (
    <View style={styles.step}>
      <View style={[styles.bullet, done && styles.bulletDone, active && styles.bulletActive]}>
        <Text style={styles.bulletText}>{done ? '✓' : ''}</Text>
      </View>
      <Text style={[styles.stepLabel, !done && !active && styles.stepPending]}>{label}</Text>
    </View>
  );
}

function formatPhone(phone: string): string {
  // +243812345678 → 081 234 5678
  const national = `0${phone.slice(4)}`;
  return `${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`;
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.text, textAlign: 'center' },
  amount: { fontSize: 28, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  steps: { alignSelf: 'stretch', gap: 12 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bullet: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletDone: { backgroundColor: colors.success, borderColor: colors.success },
  bulletActive: { borderColor: colors.primary },
  bulletText: { color: colors.onPrimary, fontSize: 13, fontWeight: '800' },
  stepLabel: { flex: 1, fontSize: 15, color: colors.text },
  stepPending: { color: colors.muted },
  muted: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  offline: { fontSize: 15, fontWeight: '700', color: colors.danger, textAlign: 'center' },
});

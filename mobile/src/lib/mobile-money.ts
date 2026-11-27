import type { MobileMoneyOperator } from '@/api/types';

export interface OperatorInfo {
  id: MobileMoneyOperator;
  label: string;
  color: string;
  /** Préfixes congolais après +243 (mêmes règles que le serveur). */
  prefixes: readonly string[];
}

export const OPERATORS: readonly OperatorInfo[] = [
  { id: 'MPESA', label: 'M-Pesa', color: '#E60000', prefixes: ['81', '82', '83'] },
  { id: 'ORANGE_MONEY', label: 'Orange Money', color: '#FF7900', prefixes: ['80', '84', '85', '89'] },
  { id: 'AIRTEL_MONEY', label: 'Airtel Money', color: '#B5121B', prefixes: ['97', '98', '99'] },
];

export function operatorInfo(id: MobileMoneyOperator): OperatorInfo {
  return OPERATORS.find((op) => op.id === id)!;
}

/** « 081 234 5678 », « +243 81 234 5678 »… → « +243812345678 », sinon null. */
export function normalizeCongoPhone(raw: string): string | null {
  const digits = raw.replace(/[\s.\-()]/g, '').replace(/^\+/, '');
  if (/^243\d{9}$/.test(digits)) return `+${digits}`;
  if (/^0\d{9}$/.test(digits)) return `+243${digits.slice(1)}`;
  if (/^\d{9}$/.test(digits)) return `+243${digits}`;
  return null;
}

/** Devine l'opérateur à partir du numéro, pour le présélectionner. */
export function detectOperator(raw: string): MobileMoneyOperator | null {
  const phone = normalizeCongoPhone(raw);
  if (!phone) return null;
  const prefix = phone.slice(4, 6);
  return OPERATORS.find((op) => op.prefixes.includes(prefix))?.id ?? null;
}

/** Message d'erreur à afficher sous le champ, ou null si tout va bien. */
export function phoneError(raw: string, operator: MobileMoneyOperator | null): string | null {
  if (!raw.trim()) return null;
  const phone = normalizeCongoPhone(raw);
  if (!phone) return 'Numéro à 10 chiffres, par exemple 081 234 5678.';
  if (!operator) return "Choisissez l'opérateur.";
  if (detectOperator(phone) !== operator) return `Ce numéro n'est pas un numéro ${operatorInfo(operator).label}.`;
  return null;
}

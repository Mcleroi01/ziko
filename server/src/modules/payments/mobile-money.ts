/**
 * Simulation d'un opérateur Mobile Money (M-Pesa, Orange Money, Airtel Money).
 *
 * Le code métier ne dépend que de l'interface `MobileMoneyGateway` : brancher un vrai
 * opérateur revient à écrire une autre implémentation, sans toucher au paiement.
 */

export const MOBILE_MONEY_OPERATORS = ['MPESA', 'ORANGE_MONEY', 'AIRTEL_MONEY'] as const;
export type MobileMoneyOperator = (typeof MOBILE_MONEY_OPERATORS)[number];

export const OPERATOR_LABELS: Record<MobileMoneyOperator, string> = {
  MPESA: 'M-Pesa',
  ORANGE_MONEY: 'Orange Money',
  AIRTEL_MONEY: 'Airtel Money',
};

/** Préfixes des numéros congolais (après +243) par opérateur. */
export const OPERATOR_PREFIXES: Record<MobileMoneyOperator, readonly string[]> = {
  MPESA: ['81', '82', '83'],
  ORANGE_MONEY: ['80', '84', '85', '89'],
  AIRTEL_MONEY: ['97', '98', '99'],
};

/**
 * Numéro de test : un numéro qui se termine par 0000 simule un solde insuffisant,
 * comme les cartes de test des prestataires de paiement.
 */
export const DECLINED_TEST_SUFFIX = '0000';

/** « 081 234 5678 », « +243812345678 », « 243 81 234 5678 » → « +243812345678 ». Sinon null. */
export function normalizeCongoPhone(raw: string): string | null {
  const digits = raw.replace(/[\s.\-()]/g, '').replace(/^\+/, '');
  let national: string;
  if (/^243\d{9}$/.test(digits)) national = digits.slice(3);
  else if (/^0\d{9}$/.test(digits)) national = digits.slice(1);
  else if (/^\d{9}$/.test(digits)) national = digits;
  else return null;
  return `+243${national}`;
}

export function operatorForPhone(phone: string): MobileMoneyOperator | null {
  const prefix = phone.slice(4, 6);
  return MOBILE_MONEY_OPERATORS.find((op) => OPERATOR_PREFIXES[op].includes(prefix)) ?? null;
}

/** 35000 → « 35 000 FC » (espaces insécables, comme dans l'app). */
function formatFC(amount: number): string {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FC`;
}

/** « +243812345678 » → « +243 81 •••• 678 » : on ne renvoie jamais le numéro complet. */
export function maskPhone(phone: string): string {
  return `+243 ${phone.slice(4, 6)} •••• ${phone.slice(-3)}`;
}

export interface ChargeRequest {
  paymentId: string;
  operator: MobileMoneyOperator;
  phone: string;
  amount: number;
}

export type ChargeResult =
  | { status: 'APPROVED'; operatorReference: string }
  | { status: 'DECLINED'; reason: string };

export interface MobileMoneyGateway {
  /**
   * Débite le client. Doit être idempotent par `paymentId` : un vrai opérateur reçoit
   * cet identifiant comme référence de transaction et ne débite jamais deux fois la même.
   */
  charge(request: ChargeRequest): Promise<ChargeResult>;
}

export class SimulatedMobileMoneyGateway implements MobileMoneyGateway {
  /** `processingDelayMs` : temps pendant lequel le client « confirme sur son téléphone ». */
  constructor(private readonly processingDelayMs: number) {}

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    if (this.processingDelayMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, this.processingDelayMs));
    }
    if (request.phone.endsWith(DECLINED_TEST_SUFFIX)) {
      return {
        status: 'DECLINED',
        reason: `Solde ${OPERATOR_LABELS[request.operator]} insuffisant pour payer ${formatFC(request.amount)}.`,
      };
    }
    // Référence déterministe : rejouer le même paymentId donne la même transaction.
    return { status: 'APPROVED', operatorReference: `${request.operator}-${request.paymentId.slice(0, 8).toUpperCase()}` };
  }
}

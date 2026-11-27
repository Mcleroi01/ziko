/**
 * Petite abstraction au-dessus de PostgreSQL.
 *
 * Le code métier ne dépend que de cette interface : en production on branche
 * `pg` (vrai serveur PostgreSQL), dans les tests on branche PGlite (PostgreSQL
 * compilé en WebAssembly, en mémoire). Même SQL, même moteur, pas de mock.
 */
export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface Database extends Queryable {
  /** Exécute `fn` dans une transaction : COMMIT si elle réussit, ROLLBACK si elle lève une erreur. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /** Exécute un script SQL de plusieurs instructions (migrations). */
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/** Code d'erreur PostgreSQL « unique_violation ». */
export const PG_UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { code?: string; constraint?: string; message?: string };
  if (e.code !== PG_UNIQUE_VIOLATION) return false;
  if (!constraint) return true;
  return e.constraint === constraint || (e.message ?? '').includes(constraint);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Un identifiant mal formé ne peut correspondre à rien : on répond 404 plutôt que de laisser PostgreSQL planter. */
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

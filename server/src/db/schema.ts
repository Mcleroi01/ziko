/**
 * Schéma de la base. Idempotent (IF NOT EXISTS) : il est appliqué à chaque démarrage.
 *
 * Les règles métier critiques sont AUSSI écrites dans la base, pas seulement dans le code :
 * - le stock ne peut pas devenir négatif (CHECK) ;
 * - un identifiant de paiement n'est utilisable qu'une fois (PRIMARY KEY) ;
 * - une commande ne peut avoir qu'un seul paiement (UNIQUE order_id).
 * Même si un bug passait dans le code, PostgreSQL refuserait le double débit.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS products (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  price       INTEGER NOT NULL CHECK (price > 0),
  stock       INTEGER NOT NULL CHECK (stock >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE products ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS catalogue_seeds (
  name TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS orders (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  UUID NOT NULL REFERENCES products(id),
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  unit_price  INTEGER NOT NULL CHECK (unit_price > 0),
  total       INTEGER NOT NULL CHECK (total > 0),
  status      TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at     TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS payments (
  payment_id  TEXT PRIMARY KEY,
  order_id    UUID NOT NULL REFERENCES orders(id),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT payments_order_id_key UNIQUE (order_id)
);

ALTER TABLE payments ADD COLUMN IF NOT EXISTS operator TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS operator_reference TEXT;

CREATE TABLE IF NOT EXISTS order_payment_attempts (
  id                   BIGSERIAL PRIMARY KEY,
  order_id             UUID NOT NULL REFERENCES orders(id),
  payment_id           TEXT NOT NULL,
  received_at          TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  completed_at         TIMESTAMPTZ,
  connection_closed_at TIMESTAMPTZ,
  outcome              TEXT CHECK (outcome IN ('PAID', 'ALREADY_PROCESSED', 'REJECTED', 'ERROR')),
  error_code           TEXT
);

CREATE INDEX IF NOT EXISTS order_payment_attempts_order_idx ON order_payment_attempts (order_id, id DESC);
CREATE INDEX IF NOT EXISTS orders_recent_idx ON orders (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS simulation_events (
  id            BIGSERIAL PRIMARY KEY,
  order_id      UUID NOT NULL,
  payment_id    TEXT,
  outcome       TEXT NOT NULL CHECK (outcome IN ('ORDER_CREATED', 'PAID', 'ALREADY_PROCESSED', 'REJECTED')),
  error_code    TEXT,
  response_lost BOOLEAN NOT NULL DEFAULT false,
  units_debited INTEGER NOT NULL DEFAULT 0 CHECK (units_debited >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
`;

export async function migrate(db: { exec(sql: string): Promise<void> }): Promise<void> {
  await db.exec(SCHEMA_SQL);
}

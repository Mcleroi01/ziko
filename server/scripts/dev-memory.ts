/**
 * Lance l'API avec un PostgreSQL en mémoire (PGlite) et quelques produits.
 * Pratique pour essayer l'app sans installer PostgreSQL. Les données disparaissent à l'arrêt.
 */
import { createApp } from '../src/app';
import { createTestDatabase } from '../test/pglite-database';

const PRODUCTS: [string, number, number][] = [
  ['Pagne wax 6 yards', 35000, 20],
  ['Sac de riz 25 kg', 62000, 15],
  ['Huile de palme 5 L', 18500, 30],
  ['Café du Kivu 500 g', 12000, 2],
];

async function main(): Promise<void> {
  const db = await createTestDatabase();
  for (const [name, price, stock] of PRODUCTS) {
    await db.query('INSERT INTO products (name, price, stock) VALUES ($1, $2, $3)', [name, price, stock]);
  }
  const port = Number(process.env.PORT ?? 3000);
  createApp(db, {
    enableFailureSimulation: true,
    allowLocalAdmin: true,
    adminToken: process.env.ADMIN_TOKEN?.trim() || undefined,
    paymentProcessingDelayMs: 6000,
  }).listen(port, () => {
    console.log(`API (base en mémoire) prête sur http://localhost:${port}`);
  });
}

void main();

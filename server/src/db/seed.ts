import { loadConfig } from '../config';
import { createPgDatabase } from './pg-database';
import { migrate } from './schema';

/** Quelques produits de démonstration. N'ajoute rien si la boutique a déjà des produits. */
const PRODUCTS = [
  { name: 'Pagne wax 6 yards', price: 35000, stock: 20 },
  { name: 'Sac de riz 25 kg', price: 62000, stock: 15 },
  { name: 'Huile de palme 5 L', price: 18500, stock: 30 },
  { name: 'Chikwangue (lot de 5)', price: 5000, stock: 50 },
  { name: 'Téléphone Android 64 Go', price: 285000, stock: 5 },
  { name: 'Café du Kivu 500 g', price: 12000, stock: 2 },
];

async function seed(): Promise<void> {
  const config = loadConfig();
  const db = createPgDatabase(config.databaseUrl, config.databaseSsl);
  try {
    await migrate(db);
    const { rows } = await db.query<{ count: string }>('SELECT count(*) FROM products');
    if (Number(rows[0]?.count ?? 0) > 0) {
      console.log('Des produits existent déjà, rien à faire.');
      return;
    }
    for (const p of PRODUCTS) {
      await db.query('INSERT INTO products (name, price, stock) VALUES ($1, $2, $3)', [p.name, p.price, p.stock]);
    }
    console.log(`${PRODUCTS.length} produits ajoutés.`);
  } finally {
    await db.close();
  }
}

seed().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

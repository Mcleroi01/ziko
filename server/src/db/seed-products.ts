import type { Database } from './database';

const PRODUCTS = [
  { name: 'Pagne wax 6 yards', price: 35000, stock: 20 },
  { name: 'Sac de riz 25 kg', price: 62000, stock: 15 },
  { name: 'Huile de palme 5 L', price: 18500, stock: 30 },
  { name: 'Chikwangue (lot de 5)', price: 5000, stock: 50 },
  { name: 'Téléphone Android 64 Go', price: 285000, stock: 5 },
  { name: 'Café du Kivu 500 g', price: 12000, stock: 2 },
];

/** Ajoute les produits de démo manquants une seule fois pour cette base. */
export async function seedDemoProducts(db: Database): Promise<void> {
  const added = await db.transaction(async (tx) => {
    const run = await tx.query("INSERT INTO catalogue_seeds (name) VALUES ('demo-v1') ON CONFLICT DO NOTHING");
    if (!run.rowCount) return 0;
    await tx.query('LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE');

    let count = 0;
    for (const product of PRODUCTS) {
      const result = await tx.query(
        `INSERT INTO products (name, price, stock)
         SELECT $1, $2, $3
         WHERE NOT EXISTS (SELECT 1 FROM products WHERE lower(trim(name)) = lower($1))`,
        [product.name, product.price, product.stock],
      );
      count += result.rowCount;
    }
    return count;
  });
  console.log(added ? `${added} produit(s) de démo ajouté(s).` : 'Catalogue de démo déjà initialisé.');
}

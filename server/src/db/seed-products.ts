import type { Database } from './database';

const PRODUCTS = [
  { name: 'Pagne wax 6 yards', price: 35000, stock: 20 },
  { name: 'Sac de riz 25 kg', price: 62000, stock: 15 },
  { name: 'Huile de palme 5 L', price: 18500, stock: 30 },
  { name: 'Chikwangue (lot de 5)', price: 5000, stock: 50 },
  { name: 'Téléphone Android 64 Go', price: 285000, stock: 5 },
  { name: 'Café du Kivu 500 g', price: 12000, stock: 2 },
];

/** Initialise un catalogue neuf, une seule fois, même si deux démarrages se chevauchent. */
export async function seedDemoProducts(db: Database): Promise<void> {
  const added = await db.transaction(async (tx) => {
    await tx.query('LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE');
    const { rows } = await tx.query<{ present: boolean }>('SELECT EXISTS (SELECT 1 FROM products) AS present');
    if (rows[0]!.present) return 0;

    for (const product of PRODUCTS) {
      await tx.query('INSERT INTO products (name, price, stock) VALUES ($1, $2, $3)', [
        product.name, product.price, product.stock,
      ]);
    }
    return PRODUCTS.length;
  });
  console.log(added ? `${added} produits ajoutés.` : 'Des produits existent déjà, rien à faire.');
}

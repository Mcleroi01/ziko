import type { Database } from '../../db/database';
import { AppError } from '../../http/errors';
import { isUuid } from '../../http/ids';
import { toProduct, type CreateProductInput, type Product, type ProductRow, type UpdateProductInput } from './product.types';

export class ProductService {
  constructor(private readonly db: Database) {}

  async create(input: CreateProductInput): Promise<Product> {
    const { rows } = await this.db.query<ProductRow>(
      `INSERT INTO products (name, price, stock) VALUES ($1, $2, $3) RETURNING *`,
      [input.name, input.price, input.stock],
    );
    return toProduct(rows[0]!);
  }

  async list(search?: string): Promise<Product[]> {
    if (search) {
      // Les caractères spéciaux de LIKE (% et _) sont échappés : la recherche est littérale.
      const pattern = `%${search.replace(/[\%_]/g, (c) => `\${c}`)}%`;
      const { rows } = await this.db.query<ProductRow>(
        `SELECT * FROM products WHERE archived_at IS NULL AND name ILIKE $1 ORDER BY name ASC`,
        [pattern],
      );
      return rows.map(toProduct);
    }
    const { rows } = await this.db.query<ProductRow>(`SELECT * FROM products WHERE archived_at IS NULL ORDER BY name ASC`);
    return rows.map(toProduct);
  }

  async getById(id: string): Promise<Product> {
    if (!isUuid(id)) throw productNotFound(id);
    const { rows } = await this.db.query<ProductRow>(`SELECT * FROM products WHERE id = $1 AND archived_at IS NULL`, [id]);
    if (!rows[0]) throw productNotFound(id);
    return toProduct(rows[0]);
  }

  async update(id: string, input: UpdateProductInput): Promise<Product> {
    if (!isUuid(id)) throw productNotFound(id);
    const { rows } = await this.db.query<ProductRow>(
      `UPDATE products SET name = $2, price = $3, stock = $4, version = version + 1
       WHERE id = $1 AND version = $5 AND archived_at IS NULL RETURNING *`,
      [id, input.name, input.price, input.stock, input.version],
    );
    if (rows[0]) return toProduct(rows[0]);

    const current = await this.getById(id);
    throw new AppError(409, 'PRODUCT_CHANGED', 'Le produit ou son stock a changé. Vérifiez les valeurs actualisées.', { product: current });
  }

  async archive(id: string): Promise<void> {
    if (!isUuid(id)) throw productNotFound(id);
    const result = await this.db.query(
      `UPDATE products SET archived_at = now() WHERE id = $1 AND archived_at IS NULL`,
      [id],
    );
    if (!result.rowCount) throw productNotFound(id);
  }
}

export function productNotFound(id: string): AppError {
  return new AppError(404, 'PRODUCT_NOT_FOUND', "Ce produit n'existe pas", { productId: id });
}

import type { Database } from '../../db/database';
import { AppError } from '../../http/errors';
import { isUuid } from '../../http/ids';
import { toProduct, type CreateProductInput, type Product, type ProductRow } from './product.types';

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
        `SELECT * FROM products WHERE name ILIKE $1 ORDER BY name ASC`,
        [pattern],
      );
      return rows.map(toProduct);
    }
    const { rows } = await this.db.query<ProductRow>(`SELECT * FROM products ORDER BY name ASC`);
    return rows.map(toProduct);
  }

  async getById(id: string): Promise<Product> {
    if (!isUuid(id)) throw productNotFound(id);
    const { rows } = await this.db.query<ProductRow>(`SELECT * FROM products WHERE id = $1`, [id]);
    if (!rows[0]) throw productNotFound(id);
    return toProduct(rows[0]);
  }
}

export function productNotFound(id: string): AppError {
  return new AppError(404, 'PRODUCT_NOT_FOUND', "Ce produit n'existe pas", { productId: id });
}

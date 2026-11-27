import { z } from 'zod';

/** Plafonds raisonnables : ils gardent tous les montants dans un INTEGER PostgreSQL (max ~2,1 milliards). */
export const MAX_PRICE_FC = 100_000_000;
export const MAX_STOCK = 1_000_000;

export const createProductSchema = z.object({
  name: z
    .string({ error: 'Le nom est obligatoire' })
    .trim()
    .min(1, 'Le nom est obligatoire')
    .max(120, 'Le nom ne doit pas dépasser 120 caractères'),
  price: z
    .number({ error: 'Le prix doit être un nombre' })
    .int('Le prix doit être un nombre entier de francs congolais')
    .positive('Le prix doit être supérieur à 0')
    .max(MAX_PRICE_FC, `Le prix ne doit pas dépasser ${MAX_PRICE_FC} FC`),
  stock: z
    .number({ error: 'Le stock doit être un nombre' })
    .int('Le stock doit être un nombre entier')
    .min(0, 'Le stock ne peut pas être négatif')
    .max(MAX_STOCK, `Le stock ne doit pas dépasser ${MAX_STOCK}`),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export const updateProductSchema = createProductSchema.extend({
  version: z.number().int().min(1).max(2_147_483_647),
});
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const listProductsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
});

/** Ce que l'API renvoie (camelCase). */
export interface Product {
  id: string;
  name: string;
  price: number;
  stock: number;
  version: number;
  createdAt: string;
}

/** Ce que PostgreSQL renvoie (snake_case). */
export interface ProductRow {
  id: string;
  name: string;
  price: number;
  stock: number;
  version: number;
  created_at: Date;
}

export function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    stock: row.stock,
    version: row.version,
    createdAt: row.created_at.toISOString(),
  };
}

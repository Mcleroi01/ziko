import type { z } from 'zod';
import { AppError } from './errors';

/** Valide une entrée avec zod et transforme l'échec en erreur 400 lisible. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || '(body)',
      message: issue.message,
    }));
    throw new AppError(400, 'VALIDATION_ERROR', 'Données invalides', issues);
  }
  return result.data;
}

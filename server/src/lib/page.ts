import type { Page } from '@fps/shared';
import { z } from 'zod';

/** Taille de page du contrat : de 1 à 100, défaut 20. */
export const limitQuery = z.coerce.number().int().min(1).max(100).default(20);

/**
 * `offset` du contrat : chiffres uniquement, de 0 au plus grand entier exact de JavaScript.
 * `z.coerce.number()` lirait `offset=` comme 0 et `offset=1e3` comme 1000.
 */
export const offsetQuery = z
  .string()
  .regex(/^\d+$/, 'Entier attendu')
  .default('0')
  .transform((value) => Number(value))
  .refine((value) => Number.isSafeInteger(value));

/** Découpe une liste déjà triée en page `{ items, limit, offset, total }`. */
export function paginate<T>(items: T[], limit: number, offset: number): Page<T> {
  return { limit, offset, total: items.length, items: items.slice(offset, offset + limit) };
}

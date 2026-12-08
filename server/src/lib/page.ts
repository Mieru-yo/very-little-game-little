import type { Page } from '@fps/shared';
import { z } from 'zod';

/** Taille de page du contrat : de 1 à 100, défaut 20. */
export const limitQuery = z.coerce.number().int().min(1).max(100).default(20);

/**
 * `offset` du contrat : entier ≥ 0, sans maximum. Un entier plus grand que ce que JS
 * représente exactement est au-delà de toute liste : la page renvoyée est vide.
 */
export const offsetQuery = z
  .string()
  .regex(/^\d+$/)
  .default('0')
  .transform((value) => {
    const offset = Number(value);
    return Number.isSafeInteger(offset) ? offset : Number.MAX_SAFE_INTEGER;
  });

/** Découpe une liste déjà triée en page `{ items, limit, offset, total }`. */
export function paginate<T>(items: T[], limit: number, offset: number): Page<T> {
  return { limit, offset, total: items.length, items: items.slice(offset, offset + limit) };
}

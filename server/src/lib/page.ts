import type { Page } from '@fps/shared';
import { z } from 'zod';

/** Taille de page du contrat : de 1 à 100, défaut 20. */
export const limitQuery = z.coerce.number().int().min(1).max(100).default(20);

/** `offset` du contrat : entier ≥ 0, au plus le plus grand entier exact de JavaScript. */
export const offsetQuery = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0);

/** Découpe une liste déjà triée en page `{ items, limit, offset, total }`. */
export function paginate<T>(items: T[], limit: number, offset: number): Page<T> {
  return { limit, offset, total: items.length, items: items.slice(offset, offset + limit) };
}

import { z } from 'zod';
import { badRequest } from './errors.js';

/** Valide une entrée avec Zod ; lève une 422 détaillée en cas d'échec. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw badRequest('Requête invalide', details);
  }
  return result.data;
}

const nothing = z.strictObject({});

/**
 * Liste blanche vide : aucune propriété acceptée.
 * `undefined` (pas de corps, query absente) compte comme un objet vide.
 */
export function parseNothing(data: unknown): void {
  parse(nothing, data === undefined ? {} : data);
}

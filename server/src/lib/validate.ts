import type { Request } from 'express';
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

/**
 * Route sans corps déclaré. `express.json` ignore tout ce qui n'est pas du JSON :
 * un `Content-Length` non nul dans un autre type est quand même un corps, et il est refusé.
 */
export function parseNoBody(req: Request): void {
  const length = req.get('content-length');
  const sized = length !== undefined && length.trim() !== '0';
  const chunked = req.get('transfer-encoding')?.toLowerCase().includes('chunked') ?? false;
  if (!req.is('json') && (sized || chunked)) {
    throw badRequest('Requête invalide', [{ path: 'body', message: 'Aucun corps accepté' }]);
  }
  parseNothing(req.body);
}

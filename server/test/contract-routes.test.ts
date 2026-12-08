import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { contractRoutes } from '../src/middlewares/methods.js';

const HTTP = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace']);

/** Les méthodes du contrat et celles du middleware 405 doivent rester les mêmes. */
describe('routes du contrat', () => {
  it('reprend chaque chemin et chaque méthode de openapi.yaml', () => {
    const spec = parse(readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8')) as {
      paths: Record<string, Record<string, unknown>>;
    };
    const fromSpec = Object.entries(spec.paths)
      .map(([path, item]) => ({
        path,
        methods: Object.keys(item)
          .filter((key) => HTTP.has(key))
          .map((method) => method.toUpperCase())
          .sort(),
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
    const fromCode = contractRoutes
      .map((route) => ({ path: route.path, methods: [...route.methods].sort() }))
      .sort((a, b) => a.path.localeCompare(b.path));
    expect(fromCode).toEqual(fromSpec);
  });
});

import type { RequestHandler } from 'express';

/** Chemins et méthodes de `contracts/openapi.yaml`. Comparés par `contract-routes.test.ts`. */
export const contractRoutes: { path: string; methods: string[] }[] = [
  { path: '/health', methods: ['GET'] },
  { path: '/auth/register', methods: ['POST'] },
  { path: '/auth/login', methods: ['POST'] },
  { path: '/auth/refresh', methods: ['POST'] },
  { path: '/auth/logout', methods: ['POST'] },
  { path: '/themes', methods: ['GET'] },
  { path: '/leaderboard', methods: ['GET'] },
  { path: '/sessions', methods: ['GET', 'POST'] },
  { path: '/sessions/{id}', methods: ['GET'] },
  { path: '/sessions/{id}/summary', methods: ['GET'] },
  { path: '/sessions/{id}/shots', methods: ['POST'] },
  { path: '/sessions/{id}/timeout', methods: ['POST'] },
  { path: '/sessions/{id}/pause', methods: ['POST'] },
  { path: '/sessions/{id}/resume', methods: ['POST'] },
  { path: '/sessions/{id}/end', methods: ['POST'] },
  { path: '/hub/link', methods: ['POST'] },
  { path: '/hub/me', methods: ['GET'] },
  { path: '/admin/questions', methods: ['GET', 'POST'] },
  { path: '/admin/questions/{id}', methods: ['GET', 'PUT', 'DELETE'] },
  { path: '/stats/questions', methods: ['GET'] },
];

/** Le manifeste du hub n'est pas dans le contrat d'API. */
const extraRoutes = [{ path: '/fsq-manifest.json', methods: ['GET'] }];

function pattern(path: string): RegExp {
  const source = path
    .split('/')
    .map((segment) =>
      segment.startsWith('{') && segment.endsWith('}') ? '[^/]+' : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('/');
  return new RegExp(`^${source}$`);
}

const routes = [...contractRoutes, ...extraRoutes].map((route) => ({
  pattern: pattern(route.path),
  methods: route.methods,
}));

/** Une route connue appelée avec une autre méthode : 405, pas 404. */
export const rejectUnknownMethod: RequestHandler = (req, res, next) => {
  const route = routes.find((candidate) => candidate.pattern.test(req.path));
  if (route && !route.methods.includes(req.method)) {
    res.set('Allow', route.methods.join(', '));
    res.status(405).json({
      error: { code: 'METHOD_NOT_ALLOWED', message: 'Méthode non autorisée' },
    });
    return;
  }
  next();
};

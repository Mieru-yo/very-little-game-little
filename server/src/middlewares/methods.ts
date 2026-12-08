import type { RequestHandler } from 'express';

/** Méthodes déclarées par le contrat, pour répondre 405 au lieu de 404. */
const routes: { pattern: RegExp; methods: string[] }[] = [
  { pattern: /^\/health$/, methods: ['GET'] },
  { pattern: /^\/fsq-manifest\.json$/, methods: ['GET'] },
  { pattern: /^\/auth\/register$/, methods: ['POST'] },
  { pattern: /^\/auth\/login$/, methods: ['POST'] },
  { pattern: /^\/auth\/refresh$/, methods: ['POST'] },
  { pattern: /^\/auth\/logout$/, methods: ['POST'] },
  { pattern: /^\/themes$/, methods: ['GET'] },
  { pattern: /^\/leaderboard$/, methods: ['GET'] },
  { pattern: /^\/sessions$/, methods: ['GET', 'POST'] },
  { pattern: /^\/sessions\/[^/]+$/, methods: ['GET'] },
  { pattern: /^\/sessions\/[^/]+\/summary$/, methods: ['GET'] },
  { pattern: /^\/sessions\/[^/]+\/shots$/, methods: ['POST'] },
  { pattern: /^\/sessions\/[^/]+\/timeout$/, methods: ['POST'] },
  { pattern: /^\/sessions\/[^/]+\/pause$/, methods: ['POST'] },
  { pattern: /^\/sessions\/[^/]+\/resume$/, methods: ['POST'] },
  { pattern: /^\/sessions\/[^/]+\/end$/, methods: ['POST'] },
  { pattern: /^\/hub\/link$/, methods: ['POST'] },
  { pattern: /^\/hub\/me$/, methods: ['GET'] },
  { pattern: /^\/admin\/questions$/, methods: ['GET', 'POST'] },
  { pattern: /^\/admin\/questions\/[^/]+$/, methods: ['GET', 'PUT', 'DELETE'] },
  { pattern: /^\/stats\/questions$/, methods: ['GET'] },
];

/** Une route connue appelée avec une autre méthode : 405, pas 404. */
export const rejectUnknownMethod: RequestHandler = (req, res, next) => {
  const route = routes.find((candidate) => candidate.pattern.test(req.path));
  if (route && !route.methods.includes(req.method)) {
    res.set('Allow', route.methods.join(', '));
    res.status(405).json({ error: { code: 'NOT_FOUND', message: 'Méthode non autorisée' } });
    return;
  }
  next();
};

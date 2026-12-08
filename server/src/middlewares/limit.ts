import { rateLimit } from 'express-rate-limit';
import { env } from '../env.js';

/** 429 au format du contrat. Coupé en test pour ne pas faire échouer la suite ni Schemathesis. */
export function limitRequests(windowMs: number, limit: number, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message } });
    },
  });
}

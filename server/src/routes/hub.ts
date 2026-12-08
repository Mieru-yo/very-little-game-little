import { Router } from 'express';
import { z } from 'zod';
import { parse, parseNoBody, parseNothing } from '../lib/validate.js';
import { currentUser, requireAuth } from '../middlewares/auth.js';
import * as hub from '../services/hub.js';

const linkSchema = z.strictObject({
  fsqToken: z
    .string()
    .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/, 'Jeton du hub illisible')
    .max(4096),
});

export const hubRouter = Router();

hubRouter.use(requireAuth, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

hubRouter.post('/link', async (req, res) => {
  parseNothing(req.query);
  const { fsqToken } = parse(linkSchema, req.body);
  res.json(await hub.linkHubPlayer(currentUser(req).sub, fsqToken));
});

hubRouter.get('/me', async (req, res) => {
  parseNothing(req.query);
  parseNoBody(req);
  res.json(await hub.getHubPlayer(currentUser(req).sub));
});

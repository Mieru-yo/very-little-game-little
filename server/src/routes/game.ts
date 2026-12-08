import { Router } from 'express';
import { z } from 'zod';
import type { GameMode, ThemeDTO } from '@fps/shared';
import { prisma } from '../db.js';
import { parse, parseNothing } from '../lib/validate.js';
import { currentUser, requireAuth } from '../middlewares/auth.js';
import * as game from '../services/game.js';
import { limitQuery, offsetQuery, paginate } from '../lib/page.js';
import { leaderboard } from '../services/leaderboard.js';

const idParam = z.strictObject({ id: z.string().min(1).max(64) });
const createSchema = z.strictObject({ mode: z.enum(['NORMAL', 'TRAINING', 'ASSISTED']).default('NORMAL') });
const shotSchema = z.strictObject({ answerId: z.string().min(1).max(64) });
const pageQuery = z.strictObject({ limit: limitQuery, offset: offsetQuery });

/**
 * Migration vers le mode assisté (ADR 0003) : le back sert l'ancien et le nouveau comportement
 * et journalise qui envoie encore l'ancien, pour savoir quand retirer TRAINING.
 */
function logModeCompat(userId: string, requested: unknown, mode: GameMode): void {
  if (requested === undefined) {
    console.info(`[compat] POST /sessions ancien : mode absent, NORMAL par défaut (user=${userId})`);
  } else if (mode === 'TRAINING') {
    console.info(`[compat] POST /sessions ancien : mode TRAINING (user=${userId})`);
  } else if (mode === 'ASSISTED') {
    console.info(`[compat] POST /sessions nouveau : mode ASSISTED (user=${userId})`);
  } else {
    console.info(`[compat] POST /sessions commun : mode NORMAL (user=${userId})`);
  }
}

export const gameRouter = Router();

gameRouter.get('/themes', async (req, res) => {
  parseNothing(req.body);
  const { limit, offset } = parse(pageQuery, req.query);
  const themes = await prisma.theme.findMany({ orderBy: { order: 'asc' } });
  const body: ThemeDTO[] = themes.map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    scenery: t.scenery,
    order: t.order,
    intro: t.intro,
  }));
  res.set('Cache-Control', 'public, max-age=300').json(paginate(body, limit, offset));
});

gameRouter.get('/leaderboard', async (req, res) => {
  parseNothing(req.body);
  const { limit, offset } = parse(pageQuery, req.query);
  res.set('Cache-Control', 'no-cache').json(await leaderboard(limit, offset));
});

// Toutes les routes de partie sont privées et jamais mises en cache.
const sessions = Router();
sessions.use(requireAuth, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

sessions.get('/', async (req, res) => {
  parseNothing(req.body);
  const { limit, offset } = parse(pageQuery, req.query);
  res.json(await game.listSessions(currentUser(req).sub, limit, offset));
});

sessions.post('/', async (req, res) => {
  parseNothing(req.query);
  const requested = (req.body as { mode?: unknown } | undefined)?.mode;
  const { mode } = parse(createSchema, req.body ?? {});
  const userId = currentUser(req).sub;
  logModeCompat(userId, requested, mode);
  res.status(201).json(await game.createSession(userId, mode));
});

sessions.get('/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  parseNothing(req.query);
  parseNothing(req.body);
  res.json(await game.getSession(currentUser(req).sub, id));
});

sessions.get('/:id/summary', async (req, res) => {
  const { id } = parse(idParam, req.params);
  parseNothing(req.query);
  parseNothing(req.body);
  res.json(await game.getSummary(currentUser(req).sub, id));
});

sessions.post('/:id/shots', async (req, res) => {
  const { id } = parse(idParam, req.params);
  parseNothing(req.query);
  const { answerId } = parse(shotSchema, req.body);
  res.json(await game.shoot(currentUser(req).sub, id, answerId));
});

sessions.post('/:id/timeout', async (req, res) => {
  const { id } = parse(idParam, req.params);
  parseNothing(req.query);
  parseNothing(req.body);
  res.json(await game.timeout(currentUser(req).sub, id));
});

sessions.post('/:id/pause', async (req, res) => {
  const { id } = parse(idParam, req.params);
  parseNothing(req.query);
  parseNothing(req.body);
  res.json(await game.pauseSession(currentUser(req).sub, id));
});

sessions.post('/:id/resume', async (req, res) => {
  const { id } = parse(idParam, req.params);
  parseNothing(req.query);
  parseNothing(req.body);
  res.json(await game.resumeSession(currentUser(req).sub, id));
});

sessions.post('/:id/end', async (req, res) => {
  const { id } = parse(idParam, req.params);
  parseNothing(req.query);
  parseNothing(req.body);
  res.json(await game.endSession(currentUser(req).sub, id));
});

gameRouter.use('/sessions', sessions);

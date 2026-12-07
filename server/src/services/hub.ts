/**
 * Relais du hub Full-Stack Quest (contracts/integration-v1.yaml). Seul ce module appelle le hub.
 * Ni `X-Game-Key` ni le `fsq_token` ne repartent vers le client.
 */
import type { GameSession, HubLink } from '@prisma/client';
import { decodeJwt } from 'jose';
import { z } from 'zod';
import type { HubLinkDTO, HubPlayer, HubScore } from '@fps/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { clock } from '../lib/clock.js';
import { HttpError, notFound } from '../lib/errors.js';
import { manifest } from '../lib/manifest.js';

const TOKEN_TTL_MS = 2 * 3_600_000;
/** Au-delà, l'envoi vaut FAILED : le tir qui termine la partie ne doit pas rester bloqué. */
const HUB_TIMEOUT_MS = 3000;
/** Une partie complète compte comme un niveau du hub. */
const HUB_LEVEL = 1;

const playerSchema = z.object({
  playerId: z
    .string()
    .regex(/^p_[0-9]+$/)
    .max(64),
  pseudo: z.string(),
  level: z.number().int().min(1),
});
const scoreResponseSchema = z.object({ accepted: z.boolean(), xpGained: z.number().int().min(0) });

const hubUnavailable = () => new HttpError(502, 'HUB_UNAVAILABLE', 'Hub Full-Stack Quest injoignable');

function callHub(path: string, init: RequestInit): Promise<Response> {
  return fetch(`${env.FSQ_HUB_URL.replace(/\/+$/, '')}${path}`, {
    ...init,
    signal: AbortSignal.timeout(HUB_TIMEOUT_MS),
  });
}

/** Le hub seul vérifie la signature ; `exp` ne sert qu'à savoir quand le lien devient inutile. */
function tokenExpiry(token: string, now: Date): Date {
  const max = now.getTime() + TOKEN_TTL_MS;
  try {
    const { exp } = decodeJwt(token);
    if (typeof exp === 'number') return new Date(Math.min(exp * 1000, max));
  } catch {
    // jeton opaque : on retient la durée maximale annoncée par le hub
  }
  return new Date(max);
}

const toPlayer = (link: HubLink): HubPlayer => ({ playerId: link.playerId, pseudo: link.pseudo, level: link.level });

async function activeLink(userId: string): Promise<HubLink | null> {
  const link = await prisma.hubLink.findUnique({ where: { userId } });
  return link && link.expiresAt > clock.now() ? link : null;
}

/** POST /hub/link : GET /api/v1/me du hub, puis association au compte. */
export async function linkHubPlayer(userId: string, fsqToken: string): Promise<HubLinkDTO> {
  let res: Response;
  try {
    res = await callHub('/api/v1/me', { headers: { Authorization: `Bearer ${fsqToken}` } });
  } catch {
    throw hubUnavailable();
  }
  if (res.status === 401) {
    throw new HttpError(422, 'VALIDATION', 'Le jeton du hub est invalide ou a expiré', [
      { path: 'fsqToken', message: 'Jeton refusé par le hub' },
    ]);
  }
  if (!res.ok) {
    console.warn(`Hub : GET /api/v1/me a répondu ${res.status}`);
    throw hubUnavailable();
  }
  const parsed = playerSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw hubUnavailable();

  const player = parsed.data;
  const now = clock.now();
  const data = { ...player, token: fsqToken, expiresAt: tokenExpiry(fsqToken, now), linkedAt: now };
  await prisma.hubLink.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return { player };
}

/** GET /hub/me */
export async function getHubPlayer(userId: string): Promise<HubLinkDTO> {
  const link = await activeLink(userId);
  if (!link) throw notFound('Aucun joueur du hub associé');
  return { player: toPlayer(link) };
}

async function sendScore(session: GameSession): Promise<HubScore> {
  if (session.mode !== 'NORMAL' || (session.status !== 'WON' && session.status !== 'LOST')) {
    return { status: 'NOT_RANKED', result: null };
  }
  const link = await prisma.hubLink.findUnique({ where: { userId: session.userId } });
  // Seul le lien en place au début de la partie compte : un lien posé ensuite peut viser un autre joueur.
  if (!link || link.linkedAt > session.startedAt || link.expiresAt <= session.startedAt) {
    return { status: 'NOT_LINKED', result: null };
  }
  // Lien expiré pendant la partie : le hub répondrait 401.
  if (link.expiresAt <= clock.now()) return { status: 'FAILED', result: null };
  if (!env.FSQ_GAME_KEY) {
    console.warn('FSQ_GAME_KEY absente : score non envoyé au hub');
    return { status: 'FAILED', result: null };
  }

  const body = {
    gameId: manifest.id,
    level: HUB_LEVEL,
    score: Math.min(session.score, env.FSQ_SCORE_MAX),
    durationMs: Math.max(0, (session.endedAt ?? clock.now()).getTime() - session.startedAt.getTime()),
  };
  try {
    const res = await callHub('/api/v1/scores', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${link.token}`,
        'X-Game-Key': env.FSQ_GAME_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn(`Hub : POST /api/v1/scores a répondu ${res.status}`);
      return { status: 'FAILED', result: null };
    }
    const parsed = scoreResponseSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) return { status: 'FAILED', result: null };
    return { status: parsed.data.accepted ? 'SENT' : 'FAILED', result: parsed.data };
  } catch {
    return { status: 'FAILED', result: null };
  }
}

/** Fin de partie : envoie le score au hub et retient le résultat pour le bilan. Ne lève jamais. */
export async function reportScore(sessionId: string): Promise<void> {
  try {
    const session = await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    const { status, result } = await sendScore(session);
    await prisma.gameSession.update({
      where: { id: sessionId },
      data: { hubStatus: status, hubAccepted: result?.accepted ?? null, hubXpGained: result?.xpGained ?? null },
    });
  } catch (err) {
    console.error('Envoi du score au hub impossible :', err);
  }
}

/** Champ `hub` du bilan. */
export function hubScoreOf(session: GameSession): HubScore | null {
  if (session.status === 'IN_PROGRESS') return null;
  // Abandon, ou partie terminée avant l'ajout du relais.
  if (session.hubStatus === null) {
    const ranked = session.mode === 'NORMAL' && session.status !== 'ABANDONED';
    return { status: ranked ? 'NOT_LINKED' : 'NOT_RANKED', result: null };
  }
  const result =
    session.hubAccepted === null ? null : { accepted: session.hubAccepted, xpGained: session.hubXpGained ?? 0 };
  return { status: session.hubStatus, result };
}

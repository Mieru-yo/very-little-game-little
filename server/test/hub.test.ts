import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreateSessionResponse, PublicQuestion, SessionSummaryDTO, ShotResponse } from '@fps/shared';
import { app, bearer, freezeTime, prisma, registerPlayer, splitAnswers } from './helpers.js';

const HUB = 'http://hub.test';
const PLAYER = { playerId: 'p_42', pseudo: 'Neo', level: 7 };
const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
/** JWT non signé, construit à l'exécution : le back ne lit que `exp`, la vérification revient au hub. */
const tokenExpiringIn = (seconds: number) =>
  `${base64url({ alg: 'none' })}.${base64url({ sub: '42', exp: Math.floor(Date.now() / 1000) + seconds })}.`;
const FSQ_TOKEN = tokenExpiringIn(3600);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Faux hub : répond à GET /api/v1/me et POST /api/v1/scores selon `replies`. */
function fakeHub(replies: { me?: () => Response; scores?: () => Response } = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url === `${HUB}/api/v1/me`) return (replies.me ?? (() => json(200, PLAYER)))();
    if (url === `${HUB}/api/v1/scores`) {
      return (replies.scores ?? (() => json(201, { accepted: true, xpGained: 120 })))();
    }
    throw new Error(`appel inattendu : ${url}`);
  });
}

async function link(token: string, fsqToken = FSQ_TOKEN, status = 200) {
  return request(app).post('/hub/link').set(bearer(token)).send({ fsqToken }).expect(status);
}

/** Perd une partie NORMAL en touchant 4 fois la bonne réponse ; renvoie le dernier tir et le bilan. */
async function loseGame(token: string, afterStart?: (time: ReturnType<typeof freezeTime>) => Promise<void>) {
  const time = freezeTime();
  const created = (await request(app).post('/sessions').set(bearer(token)).send({ mode: 'NORMAL' }).expect(201))
    .body as CreateSessionResponse;
  await afterStart?.(time);
  let q: PublicQuestion | null = created.question;
  let last!: ShotResponse;
  while (q) {
    time.at(q, 100);
    const { correct } = await splitAnswers(q);
    last = (
      await request(app)
        .post(`/sessions/${created.session.id}/shots`)
        .set(bearer(token))
        .send({ answerId: correct })
        .expect(200)
    ).body as ShotResponse;
    q = last.nextQuestion;
  }
  const summary = (await request(app).get(`/sessions/${created.session.id}/summary`).set(bearer(token)).expect(200))
    .body as SessionSummaryDTO;
  return { created, last, summary };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /hub/link', () => {
  it('vérifie le jeton auprès du hub et associe le joueur, sans renvoyer le jeton', async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    const res = await link(player.accessToken);

    expect(res.body).toEqual({ player: PLAYER });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(res.body)).not.toContain(FSQ_TOKEN);
    const [, init] = fetch.mock.calls[0]!;
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${FSQ_TOKEN}`);
    expect(new Headers(init?.headers).has('x-game-key')).toBe(false);

    const me = await request(app).get('/hub/me').set(bearer(player.accessToken)).expect(200);
    expect(me.body).toEqual({ player: PLAYER });
  });

  it('répond 422 quand le hub refuse le jeton', async () => {
    fakeHub({
      me: () => json(401, { error: { code: 'INVALID_TOKEN', message: 'Le jeton est invalide ou a expiré' } }),
    });
    const player = await registerPlayer();
    const res = await link(player.accessToken, 'jeton-expire', 422);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION', details: [{ path: 'fsqToken' }] });
    await request(app).get('/hub/me').set(bearer(player.accessToken)).expect(404);
  });

  it('répond 502 quand le hub renvoie un joueur hors contrat', async () => {
    fakeHub({ me: () => json(200, { ...PLAYER, playerId: '20' }) });
    const player = await registerPlayer();
    const res = await link(player.accessToken, FSQ_TOKEN, 502);
    expect(res.body.error.code).toBe('HUB_UNAVAILABLE');
  });

  it('répond 502 quand le hub est injoignable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const player = await registerPlayer();
    const res = await link(player.accessToken, FSQ_TOKEN, 502);
    expect(res.body.error.code).toBe('HUB_UNAVAILABLE');
  });

  it('refuse une propriété inconnue et un appel sans compte', async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    const res = await request(app)
      .post('/hub/link')
      .set(bearer(player.accessToken))
      .send({ fsqToken: FSQ_TOKEN, gameKey: 'x' });
    expect(res.body.error.code).toBe('VALIDATION');
    await request(app).post('/hub/link').send({ fsqToken: FSQ_TOKEN }).expect(401);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('GET /hub/me', () => {
  it('répond 404 sans joueur associé', async () => {
    const player = await registerPlayer();
    const res = await request(app).get('/hub/me').set(bearer(player.accessToken)).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('envoi du score en fin de partie', () => {
  it('envoie le score avec X-Game-Key et le reporte dans le bilan', async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    await link(player.accessToken);
    const { last, summary } = await loseGame(player.accessToken);

    expect(last.session.status).toBe('LOST');
    expect(summary.hub).toEqual({ status: 'SENT', result: { accepted: true, xpGained: 120 } });

    const scoreCall = fetch.mock.calls.find(([url]) => String(url) === `${HUB}/api/v1/scores`)!;
    const headers = new Headers(scoreCall[1]?.headers);
    expect(headers.get('x-game-key')).toBe('test-game-key');
    expect(headers.get('authorization')).toBe(`Bearer ${FSQ_TOKEN}`);
    expect(JSON.parse(String(scoreCall[1]?.body))).toMatchObject({
      gameId: 'pan-mauvaise-reponse',
      level: 1,
      score: last.session.score,
      durationMs: summary.durationMs,
    });
    expect(JSON.stringify(summary)).not.toContain('test-game-key');
  });

  it('ne contacte pas le hub pour une partie lancée hors du hub', async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    const { summary } = await loseGame(player.accessToken);
    expect(summary.hub).toEqual({ status: 'NOT_LINKED', result: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('termine la partie même si le hub refuse le score', async () => {
    fakeHub({ scores: () => json(403, { error: { code: 'INVALID_GAME_KEY', message: 'Clé de jeu invalide' } }) });
    const player = await registerPlayer();
    await link(player.accessToken);
    const { last, summary } = await loseGame(player.accessToken);
    expect(last.session.status).toBe('LOST');
    expect(summary.hub).toEqual({ status: 'FAILED', result: null });
  });

  it('garde la réponse du hub quand il répond accepted: false', async () => {
    fakeHub({ scores: () => json(201, { accepted: false, xpGained: 0 }) });
    const player = await registerPlayer();
    await link(player.accessToken);
    const { summary } = await loseGame(player.accessToken);
    expect(summary.hub).toEqual({ status: 'FAILED', result: { accepted: false, xpGained: 0 } });
  });

  it('traite un lien expiré avant la partie comme une partie hors du hub', async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    await link(player.accessToken, tokenExpiringIn(-60));
    const { summary } = await loseGame(player.accessToken);
    expect(summary.hub).toEqual({ status: 'NOT_LINKED', result: null });
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/api/v1/scores'))).toBe(false);
  });

  it("n'appelle pas le hub quand le lien expire pendant la partie", async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    // La partie perdue dure plus de 20 s : 3 s d'entrée, puis 6 s entre chaque question.
    await link(player.accessToken, tokenExpiringIn(10));
    const { summary } = await loseGame(player.accessToken);
    expect(summary.hub).toEqual({ status: 'FAILED', result: null });
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/api/v1/scores'))).toBe(false);
  });

  it("n'envoie pas le score au joueur lié après le début de la partie", async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    const { summary } = await loseGame(player.accessToken, async (time) => {
      time.advance(1000);
      await link(player.accessToken);
    });
    expect(summary.hub).toEqual({ status: 'NOT_LINKED', result: null });
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/api/v1/scores'))).toBe(false);
  });

  it("affiche FAILED quand l'envoi n'aboutit pas, même lié", async () => {
    fakeHub();
    const player = await registerPlayer();
    await link(player.accessToken);
    vi.spyOn(prisma.hubLink, 'findUnique').mockRejectedValue(new Error('base indisponible'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { last, summary } = await loseGame(player.accessToken);
    expect(last.session.status).toBe('LOST');
    expect(summary.hub).toEqual({ status: 'FAILED', result: null });
  });

  it("n'envoie pas une partie assistée, même gagnée", async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    await link(player.accessToken);
    const time = freezeTime();
    const created = (
      await request(app).post('/sessions').set(bearer(player.accessToken)).send({ mode: 'ASSISTED' }).expect(201)
    ).body as CreateSessionResponse;
    let q: PublicQuestion | null = created.question;
    let last!: ShotResponse;
    while (q) {
      time.at(q, 100);
      const { correct } = await splitAnswers(q);
      last = (
        await request(app)
          .post(`/sessions/${created.session.id}/shots`)
          .set(bearer(player.accessToken))
          .send({ answerId: correct })
          .expect(200)
      ).body as ShotResponse;
      q = last.nextQuestion;
    }
    expect(last.session).toMatchObject({ status: 'WON', hp: 100 });
    const summary = await request(app)
      .get(`/sessions/${created.session.id}/summary`)
      .set(bearer(player.accessToken))
      .expect(200);
    expect(summary.body.hub).toEqual({ status: 'NOT_RANKED', result: null });
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/api/v1/scores'))).toBe(false);
  });

  it('ne classe ni une partie en cours ni un abandon', async () => {
    const fetch = fakeHub();
    const player = await registerPlayer();
    await link(player.accessToken);
    const created = (await request(app).post('/sessions').set(bearer(player.accessToken)).send({}).expect(201))
      .body as CreateSessionResponse;
    const path = `/sessions/${created.session.id}`;

    const ongoing = await request(app).get(`${path}/summary`).set(bearer(player.accessToken)).expect(200);
    expect(ongoing.body.hub).toBeNull();

    await request(app).post(`${path}/end`).set(bearer(player.accessToken)).expect(200);
    const ended = await request(app).get(`${path}/summary`).set(bearer(player.accessToken)).expect(200);
    expect(ended.body.hub).toEqual({ status: 'NOT_RANKED', result: null });
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/api/v1/scores'))).toBe(false);
  });
});

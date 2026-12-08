import type { Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../src/middlewares/errors.js';
import { app, bearer, registerPlayer } from './helpers.js';

const ORIGIN = 'http://localhost:43123';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('durcissement', () => {
  it('envoie CSP, Referrer-Policy et refuse une autre origine', async () => {
    const res = await request(app).get('/health').set('Origin', ORIGIN).expect(200);
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');

    const evil = await request(app).get('/health').set('Origin', 'https://evil.example').expect(200);
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    expect(evil.headers['access-control-allow-credentials']).toBeUndefined();
    expect(evil.headers.vary).toContain('Origin');
    expect(res.headers.vary).toContain('Origin');
  });

  it('une erreur interne ne renvoie ni la pile ni le message d’origine', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const json = vi.fn();
    const res = { status: vi.fn(() => res), json } as unknown as Response;
    errorHandler(new Error('ECONNREFUSED /var/secret'), {} as never, res, (() => undefined) as never);
    expect(res.status).toHaveBeenCalledWith(500);
    const body = JSON.stringify(json.mock.calls);
    expect(body).toContain('Erreur interne');
    expect(body).not.toContain('ECONNREFUSED');
    expect(body).not.toContain('stack');
  });

  it('refuse un corps ou une query hors liste blanche (422)', async () => {
    await request(app).get('/themes').query({ role: 'ADMIN' }).expect(422);
    await request(app).post('/auth/logout').send({ role: 'ADMIN' }).expect(422);
    await request(app).post('/auth/logout').type('text').send('role').expect(422);

    const player = await registerPlayer();
    const extra = await request(app)
      .post('/sessions/inconnu/timeout')
      .set(bearer(player.accessToken))
      .send({ score: 99999 })
      .expect(422);
    expect(extra.body.error.code).toBe('VALIDATION');
    expect(JSON.stringify(extra.body)).not.toMatch(/stack/i);

    await request(app).post('/sessions/inconnu/timeout').set(bearer(player.accessToken)).expect(404);
  });

  it('refuse un corps au-delà de 32 Ko (413) sans pile', async () => {
    const res = await request(app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(40_000) }));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('VALIDATION');
    expect(JSON.stringify(res.body)).not.toMatch(/stack|Error/);
  });
});

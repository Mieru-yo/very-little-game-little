import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './env.js';
import { manifest } from './lib/manifest.js';
import { parseNoBody, parseNothing } from './lib/validate.js';
import { errorHandler, notFoundHandler } from './middlewares/errors.js';
import { rejectUnknownMethod } from './middlewares/methods.js';
import { authRouter } from './routes/auth.js';
import { gameRouter } from './routes/game.js';
import { hubRouter } from './routes/hub.js';
import { adminRouter, statsRouter } from './routes/admin.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  // L'API ne sert pas de HTML : CSP fermée. Referrer-Policy pour ne pas fuiter d'URL.
  // CORP cross-origin : le client est une autre origine ; CORS (liste blanche) décide qui lit.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
      frameguard: { action: 'deny' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  // Vary avant cors : une origine refusée sort de cors sans en-tête, et /themes est mis en cache.
  app.use((_req, res, next) => {
    res.vary('Origin');
    next();
  });
  // Origine exacte + credentials : le joker « * » est interdit avec les cookies.
  // Une autre origine n'obtient pas Access-Control-Allow-Origin.
  app.use(
    cors({
      origin(requestOrigin, callback) {
        if (requestOrigin === undefined || requestOrigin === env.CLIENT_ORIGIN) {
          callback(null, env.CLIENT_ORIGIN);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.get('/health', (req, res) => {
    parseNothing(req.query);
    parseNoBody(req);
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  app.get('/fsq-manifest.json', (req, res) => {
    parseNothing(req.query);
    parseNoBody(req);
    res.set('Cache-Control', 'no-cache').json(manifest);
  });

  app.use('/auth', authRouter);
  app.use(gameRouter);
  app.use('/hub', hubRouter);
  app.use('/admin', adminRouter);
  app.use('/stats', statsRouter);

  app.use(rejectUnknownMethod);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

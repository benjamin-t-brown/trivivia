import express, { Express } from 'express';
import cookieSession from 'cookie-session';
import cors from 'cors';
import { withLogging } from './middlewares/withLogging';
import { authSession } from './middlewares/authSession';
import env from './env';
import { initDb } from './db';
import path from 'path';
import { initAccountControllers } from './controllers/accountController';
import { initTemplateControllers } from './controllers/templateController';
import { initLiveQuizAdminControllers } from './controllers/liveQuizAdminController';
import { initLiveQuizControllers } from './controllers/liveQuizController';
import { ioSession } from './middlewares/ioSessionMemory';
import compression from 'compression';
import { initStaticQuizController } from './controllers/staticQuizController';
import { createRateLimit } from './middlewares/rateLimit';

const clientDistDir = path.resolve(__dirname, '../../dist');

export function configureApp(app: Express, io: any = {}) {
  const router = express.Router();
  const allowedOrigins = new Set(env.corsOrigins);
  const authRateLimit = createRateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
  const joinRateLimit = createRateLimit({ windowMs: 60 * 1000, max: 120 });

  app.set('trust proxy', env.trustProxy);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    if (env.isProduction) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }
    // The static HTML export page intentionally includes its own inline script.
    if (!req.path.startsWith('/api/static/render-html/')) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' https://cdn.socket.io https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' ws: wss: https:; frame-src https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
      );
    }
    next();
  });
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(compression());
  app.use(
    cors({
      origin: (origin, callback) => {
        callback(null, !origin || allowedOrigins.has(origin));
      },
    })
  );
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Headers', 'Origin, Content-Type, Accept');
    (req as any).io = io;
    next();
  });
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.has(origin)) {
      res.status(403).json({ message: 'Origin not allowed.' });
      return;
    }
    if (!origin && req.headers.referer) {
      try {
        const refererOrigin = new URL(req.headers.referer).origin;
        if (!allowedOrigins.has(refererOrigin)) {
          res.status(403).json({ message: 'Origin not allowed.' });
          return;
        }
      } catch {
        // Ignore malformed referer.
      }
    }
    next();
  });
  app.use((req, res, next) => {
    const isLogin =
      req.path === '/api/account/login' &&
      req.method !== 'GET' &&
      req.method !== 'DELETE';
    const isSignup = req.path === '/api/account' && req.method === 'POST';
    if (isLogin || isSignup) return authRateLimit(req, res, next);
    if (
      req.method === 'POST' &&
      /^\/api\/live\/[^/]+\/join$/.test(req.path)
    ) {
      return joinRateLimit(req, res, next);
    }
    next();
  });
  app.use(
    cookieSession({
      name: 'trivivia-session',
      secret: env.cookieSecret,
      httpOnly: true,
      secure: env.isProduction,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000,
    }) as any
  );
  app.use(
    withLogging({
      logLevel: env.logLevel,
    })
  );
  app.use(
    '/res',
    express.static(path.resolve(__dirname, '../../res'), {
      maxAge: env.isProduction ? '1y' : 60 * 60 * 1000,
      etag: true,
    })
  );
  app.use('/index.html', (req, res) => {
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
  app.use(
    '/release',
    express.static(path.join(clientDistDir, 'release'), {
      maxAge: env.isProduction ? '1y' : 0,
      etag: true,
    })
  );
  app.use(ioSession);
  app.use(authSession);

  app.use('/', router);
  initAccountControllers(router);
  initTemplateControllers(router);
  initLiveQuizAdminControllers(router);
  initLiveQuizControllers(router);
  initStaticQuizController(router);

  router.use('/', (req, res) => {
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

export async function createApp(io: any = {}) {
  await initDb();

  const app = express();
  configureApp(app, io);
  return app;
}

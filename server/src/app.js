import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { ensureDatabase } from './middleware/ensureDatabase.js';
import authRoutes from './routes/authRoutes.js';
import financeRoutes from './routes/financeRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const allowedOrigins = [...env.clientOrigin.split(',').map(v => v.trim()).filter(Boolean), process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '', process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : ''].filter(Boolean);
// Requests from the site's own domain are always allowed (any Vercel or custom domain);
// other origins must be listed in CLIENT_ORIGIN.
const isSameOrigin = (origin, host) => { try { return new URL(origin).host === host; } catch { return false; } };
app.use(cors((req, done) => {
  const origin = req.headers.origin;
  const allowed = !origin || isSameOrigin(origin, req.headers.host) || allowedOrigins.includes(origin) || env.nodeEnv === 'development' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  done(allowed ? null : new Error('Origin not allowed by CORS.'), { origin: true, credentials: true });
}));
app.use(express.json({ limit: '32kb' }));
app.use((req, res, next) => {
  req.cookies = {};
  (req.headers.cookie || '').split(';').forEach(pair => { const i = pair.indexOf('='); if (i > -1) req.cookies[pair.slice(0, i).trim()] = decodeURIComponent(pair.slice(i + 1).trim()); });
  next();
});
app.get('/api/health', (req, res) => res.json({ status: 'ok', databaseConfigured: Boolean(env.mongoUri), geminiConfigured: Boolean(env.geminiApiKey) }));
app.use('/api', ensureDatabase);
app.use('/api/auth', authRoutes);
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));
app.use('/api', financeRoutes);
app.use('/api/ai', aiRoutes);
app.use(notFound);
app.use(errorHandler);
export default app;

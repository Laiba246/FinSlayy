import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
export function authenticate(req, res, next) {
  const token = req.cookies?.[env.cookieName];
  if (!token || !env.jwtSecret) return res.status(401).json({ message: 'Please log in to continue.', code: 'UNAUTHENTICATED' });
  try { const payload = jwt.verify(token, env.jwtSecret, { issuer: 'finslayy' }); req.user = { id: payload.sub }; next(); }
  catch { res.clearCookie(env.cookieName, { httpOnly: true, secure: env.nodeEnv === 'production', sameSite: 'lax', path: '/' }); return res.status(401).json({ message: 'Your session has expired. Please log in again.', code: 'INVALID_SESSION' }); }
}
export function cookieOptions() { return { httpOnly: true, secure: env.nodeEnv === 'production', sameSite: 'lax', path: '/', maxAge: env.cookieDays * 86400000 }; }

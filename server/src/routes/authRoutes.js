import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import Transaction from '../models/Transaction.js';
import { env } from '../config/env.js';
import { authenticate, cookieOptions } from '../middleware/authenticate.js';
import { cleanString, amount, monthKey } from '../middleware/validate.js';
const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
router.use(limiter);
function issueSession(user, res) {
  const token = jwt.sign({}, env.jwtSecret, { subject: String(user._id), issuer: 'finslayy', expiresIn: `${env.cookieDays}d` });
  res.cookie(env.cookieName, token, cookieOptions());
  return { id: String(user._id), name: user.name, email: user.email };
}
router.post('/signup', async (req, res, next) => {
  try {
    const name = cleanString(req.body?.name, 'Full name', 100);
    const email = cleanString(req.body?.email, 'Email', 254).toLowerCase();
    const password = req.body?.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.', code: 'VALIDATION_ERROR' });
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) return res.status(400).json({ message: 'Password must be 8–72 characters.', code: 'VALIDATION_ERROR' });
    if (!env.jwtSecret || env.jwtSecret.length < 32) throw Object.assign(new Error('Set JWT_SECRET to a random value of at least 32 characters.'), { status: 503, code: 'AUTH_NOT_CONFIGURED' });
    const monthlyIncome = req.body?.monthlyIncome === undefined || req.body?.monthlyIncome === null ? null : amount(req.body.monthlyIncome, 'Monthly income');
    if (await User.exists({ email })) return res.status(409).json({ message: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
    if (monthlyIncome !== null) {
      const month = new Date().toISOString().slice(0, 7);
      await Transaction.create({ userId: user._id, type: 'income', title: 'Monthly income', amount: monthlyIncome, category: 'Income', date: `${month}-01`, month, description: 'Income entered during signup' });
    }
    res.status(201).json({ user: issueSession(user, res) });
  } catch (e) { if (e.code === 11000) return res.status(409).json({ message: 'An account with this email already exists.', code: 'EMAIL_TAKEN' }); next(e); }
});
router.post('/login', async (req, res, next) => {
  try {
    const email = cleanString(req.body?.email, 'Email', 254).toLowerCase();
    const password = req.body?.password;
    if (typeof password !== 'string' || !password) return res.status(400).json({ message: 'Enter your password.', code: 'VALIDATION_ERROR' });
    if (!env.jwtSecret || env.jwtSecret.length < 32) throw Object.assign(new Error('Set JWT_SECRET to a random value of at least 32 characters.'), { status: 503, code: 'AUTH_NOT_CONFIGURED' });
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ message: 'Incorrect email or password.', code: 'BAD_CREDENTIALS' });
    res.json({ user: issueSession(user, res) });
  } catch (e) { next(e); }
});
router.post('/logout', (req, res) => { res.clearCookie(env.cookieName, { ...cookieOptions(), maxAge: undefined }); res.status(204).end(); });
router.get('/me', authenticate, async (req, res, next) => {
  try { const user = await User.findById(req.user.id).select('name email'); if (!user) return res.status(401).json({ message: 'Account not found.' }); res.json({ user: { id: String(user._id), name: user.name, email: user.email } }); }
  catch (e) { next(e); }
});
export default router;

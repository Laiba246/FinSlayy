import { connectDatabase } from '../config/database.js';
export async function ensureDatabase(req, res, next) {
  try { await connectDatabase(); next(); }
  catch (error) { next(error); }
}

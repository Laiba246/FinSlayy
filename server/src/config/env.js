import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
// Load server/.env regardless of whether the command is started from the project root or server/.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
dotenv.config();
export const env = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:8000',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  cookieName: process.env.COOKIE_NAME || 'finslayy_session',
  cookieDays: Number(process.env.COOKIE_DAYS || 7)
};

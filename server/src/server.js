import app from './app.js';
import { env } from './config/env.js';
if (!env.jwtSecret) console.warn('JWT_SECRET is missing. Authentication endpoints will not issue sessions.');
if (!env.geminiApiKey) console.warn('GEMINI_API_KEY is missing. Gemini endpoints will return a configuration error.');
app.listen(env.port, () => console.log(`FinSlayy API listening on port ${env.port}`));

// Single Vercel serverless function for every /api/* endpoint (see the rewrite in vercel.json).
// Express receives the original request path, so the existing routers work unchanged.
import app from '../server/src/app.js';
export default app;

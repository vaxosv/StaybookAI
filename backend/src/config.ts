import { resolve } from 'node:path';

export const origin = new URL(process.env.APP_ORIGIN || 'http://localhost:4200').origin;
export const port = Number(process.env.PORT || 3000);
export const local =
  process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(new URL(origin).hostname);
// Explicit allowlist of Firebase web settings exposed to the browser via /api/session.
const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const apiKey = process.env.FIREBASE_API_KEY?.trim();
const authDomain = process.env.FIREBASE_AUTH_DOMAIN?.trim();
const appId = process.env.FIREBASE_APP_ID?.trim();
export const firebase =
  projectId && apiKey
    ? {
        projectId,
        apiKey,
        authDomain: authDomain || projectId + '.firebaseapp.com',
        appId: appId || undefined,
      }
    : null;
export const preview =
  local && !projectId && !apiKey && !authDomain && !appId && process.env.LOCAL_PREVIEW === 'true';
export const chatgpt = local && process.env.LOCAL_CHATGPT !== 'false';
export const openRouterModel = process.env.OPENROUTER_MODEL || 'openai/gpt-5.4-mini';
export const database = process.env.DB_PATH || resolve(__dirname, '../data/app.sqlite');

if (database === ':memory:' && !preview) {
  throw Error('Staybook accounts require a persistent DB_PATH');
}
if (!local && (!firebase || !origin.startsWith('https:'))) {
  throw Error('Hosted mode requires FIREBASE_PROJECT_ID, FIREBASE_API_KEY and an HTTPS APP_ORIGIN');
}

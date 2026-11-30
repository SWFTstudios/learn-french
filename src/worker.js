// API Worker for the AI coach. Everything else (the app itself) is static and
// served straight from the edge; only /api/* requests run this code.

import { HttpError, json, readJson, checkOrigin, clientIp, rateLimit } from './http.js';
import { chatTurn, sayItBetter, spotPatterns, explainSelection } from './coach.js';
import { placementTurn, placementReport } from './placement.js';

const ROUTES = {
  '/api/chat': chatTurn,
  '/api/upgrade': sayItBetter,
  '/api/analyze': spotPatterns,
  '/api/explain': explainSelection,
  '/api/placement/turn': placementTurn,
  '/api/placement/report': placementReport,
};

// Constant-time comparison of the access code (hash both sides to equal length first).
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
}

async function checkAccess(request, env) {
  if (!env.ACCESS_CODE) return;
  const given = request.headers.get('X-Access-Code') || '';
  if (!(await sameSecret(given, env.ACCESS_CODE))) throw new HttpError(401, 'code');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/status') {
        return json({ ai: !!env.ANTHROPIC_API_KEY, code: !!env.ACCESS_CODE });
      }
      const route = ROUTES[url.pathname];
      if (!route) throw new HttpError(404, 'Not found');
      if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
      checkOrigin(request, url);
      await rateLimit(env.AI_LIMITER, clientIp(request));
      await checkAccess(request, env);
      if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'off');
      const body = await readJson(request, 64 * 1024);
      return json(await route(env, body));
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error('Unhandled error', err);
      return json({ error: 'connection' }, 500);
    }
  },
};

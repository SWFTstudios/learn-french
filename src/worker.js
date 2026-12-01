// API Worker: accounts, progress sync and the AI coach. Everything else (the app
// itself) is static and served straight from the edge; only /api/* runs this code.

import { HttpError, json, readJson, checkOrigin, clientIp, rateLimit } from './http.js';
import { chatTurn, sayItBetter, spotPatterns, explainSelection, defineWord } from './coach.js';
import { placementTurn, placementReport } from './placement.js';
import { makeScene } from './scene.js';
import { handleAuth, me } from './auth.js';
import { getSessionUser } from './session.js';
import { gateAi } from './gate.js';
import { recordUsage } from './usage.js';
import { handleSync } from './sync.js';
import { trialDays } from './entitlement.js';
import { handleSocial, invitePreview } from './social.js';
import { coachMessage, replyIdeas } from './peer.js';

const AI_ROUTES = {
  '/api/chat': chatTurn,
  '/api/upgrade': sayItBetter,
  '/api/analyze': spotPatterns,
  '/api/explain': explainSelection,
  '/api/define': defineWord,
  '/api/placement/turn': placementTurn,
  '/api/placement/report': placementReport,
  '/api/scene': makeScene,
  // Conversations between friends: coaching on your own message, and reply ideas.
  '/api/rooms/coach': coachMessage,
  '/api/rooms/ideas': replyIdeas,
};

// Constant-time comparison of the owner's access code (hash both sides to equal length first).
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
}

const hasOwnerCode = async (request, env) => !!env.ACCESS_CODE && (await sameSecret(request.headers.get('X-Access-Code') || '', env.ACCESS_CODE));

async function aiRequest(env, request, url, ctx, route, path) {
  checkOrigin(request, url);
  const user = await getSessionUser(env, request);
  await rateLimit(env.AI_LIMITER, user?.id || clientIp(request));

  // Who is allowed? A signed-in learner with a trial, plan or credit. The owner's access
  // code is still honoured (unmetered, for testing). Without accounts set up, only that code.
  let ent = null;
  if (env.DB) {
    if (user) ent = await gateAi(env, user);
    else if (!(await hasOwnerCode(request, env))) throw new HttpError(401, 'login');
  } else if (env.ACCESS_CODE && !(await hasOwnerCode(request, env))) {
    throw new HttpError(401, 'code');
  }
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'off');

  const body = await readJson(request, 64 * 1024);
  const scoped = Object.assign(Object.create(env), { meter: [] }); // each Claude call adds its usage here
  const result = await route(scoped, body, user);
  ctx?.waitUntil?.(recordUsage(env, { userId: user?.id, route: path, calls: scoped.meter, chargeCredit: ent?.state === 'credit' }).catch((e) => console.error('usage record failed', e)));
  return json(result);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === '/api/status') {
        return json({ ai: !!env.ANTHROPIC_API_KEY, code: !!env.ACCESS_CODE, accounts: !!(env.DB && env.PROGRESS), mail: !!env.EMAIL, trialDays: trialDays(env) });
      }

      if (path.startsWith('/api/auth/') || path === '/api/me' || path === '/api/sync') {
        if (!env.DB) throw new HttpError(503, 'off');
        if (path === '/api/me') return await me(env, request);
        if (path === '/api/sync') {
          checkOrigin(request, url);
          const user = await getSessionUser(env, request);
          if (!user) throw new HttpError(401, 'login');
          await rateLimit(env.SYNC_LIMITER, user.id);
          return await handleSync(env, request, user);
        }
        checkOrigin(request, url);
        return await handleAuth(env, request, url, path.slice('/api/auth/'.length));
      }

      // Friends and their conversations (the AI coaching on them is in AI_ROUTES above).
      if (path === '/api/friends/invite') {
        if (!env.DB) throw new HttpError(503, 'off');
        await rateLimit(env.AUTH_LIMITER, clientIp(request));
        return await invitePreview(env, url);
      }
      if ((path === '/api/friends' || path.startsWith('/api/friends/') || path.startsWith('/api/rooms/')) && !AI_ROUTES[path]) {
        if (!env.DB) throw new HttpError(503, 'off');
        checkOrigin(request, url);
        const user = await getSessionUser(env, request);
        if (!user) throw new HttpError(401, 'login');
        await rateLimit(env.SOCIAL_LIMITER, user.id);
        return await handleSocial(env, request, url, user);
      }

      const route = AI_ROUTES[path];
      if (!route) throw new HttpError(404, 'Not found');
      if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
      return await aiRequest(env, request, url, ctx, route, path);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, ...(err.extra || {}) }, err.status);
      console.error('Unhandled error', err);
      return json({ error: 'connection' }, 500);
    }
  },
};

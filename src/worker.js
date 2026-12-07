// API Worker: accounts, progress sync and the AI coach. Everything else (the app
// itself) is static and served straight from the edge; only /api/* runs this code.

import { HttpError, json, readJson, checkOrigin, clientIp, rateLimit } from './http.js';
import { chatTurn, sayItBetter, spotPatterns, explainSelection } from './coach.js';
import { define, lookupMany, popular, prefillDictionary } from './dictionary.js';
import { placementTurn, placementReport } from './placement.js';
import { makeScene } from './scene.js';
import { handleAuth, me } from './auth.js';
import { getSessionUser } from './session.js';
import { gateAi } from './gate.js';
import { recordUsage } from './usage.js';
import { handleSync } from './sync.js';
import { trialDays } from './entitlement.js';
import { handleSocial, invitePreview } from './social.js';
import { handleNotify, sendFriendMessageEmails, sendPracticeReminderEmails } from './notify.js';
import { coachMessage, replyIdeas } from './peer.js';
import { handleReports } from './reports.js';
import { handleBilling, handleWebhook, billingOn, prices } from './billing.js';
import { polishRoute, getMistakes, buildNightlyPlans } from './lesson-plan.js';

const AI_ROUTES = {
  '/api/chat': chatTurn,
  '/api/upgrade': sayItBetter,
  '/api/analyze': spotPatterns,
  '/api/explain': explainSelection,
  '/api/placement/turn': placementTurn,
  '/api/placement/report': placementReport,
  '/api/scene': makeScene,
  // Conversations between friends: coaching on your own message, and reply ideas.
  '/api/rooms/coach': coachMessage,
  '/api/rooms/ideas': replyIdeas,
  // A lesson plan the app built from your mistakes: named, explained and given fresh sentences.
  '/api/lessons/polish': polishRoute,
};

// Constant-time comparison of the owner's access code (hash both sides to equal length first).
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
}

const hasOwnerCode = async (request, env) => !!env.ACCESS_CODE && (await sameSecret(request.headers.get('X-Access-Code') || '', env.ACCESS_CODE));

// May this request use the AI? A signed-in learner with a trial, plan or credit. The owner's
// access code is still honoured (unmetered, for testing). Without accounts set up, only that code.
async function authorizeAi(env, request, user) {
  let ent = null;
  if (env.DB) {
    if (user) ent = await gateAi(env, user);
    else if (!(await hasOwnerCode(request, env))) throw new HttpError(401, 'login');
  } else if (env.ACCESS_CODE && !(await hasOwnerCode(request, env))) {
    throw new HttpError(401, 'code');
  }
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'off');
  return ent;
}

const metered = (env) => Object.assign(Object.create(env), { meter: [] }); // each Claude call adds its usage here

function bill(env, ctx, scoped, user, ent, path) {
  if (!scoped.meter.length) return;
  ctx?.waitUntil?.(recordUsage(env, { userId: user?.id, route: path, calls: scoped.meter, chargeCredit: ent?.state === 'credit' }).catch((e) => console.error('usage record failed', e)));
}

async function aiRequest(env, request, url, ctx, route, path) {
  checkOrigin(request, url);
  const user = await getSessionUser(env, request);
  await rateLimit(env.AI_LIMITER, user?.id || clientIp(request));
  const ent = await authorizeAi(env, request, user);
  const body = await readJson(request, 64 * 1024);
  const scoped = metered(env);
  const result = await route(scoped, body, user);
  bill(env, ctx, scoped, user, ent, path);
  return json(result);
}

// The dictionary: served from the shared library when it has the word (free, no AI, works
// signed out); the AI gate and the AI rate limit apply only when the AI has to write it.
async function dictionaryRequest(env, request, url, ctx, path) {
  if (path === '/api/dictionary/popular') {
    if (request.method !== 'GET') throw new HttpError(405, 'Method not allowed');
    await rateLimit(env.DICT_LIMITER, clientIp(request));
    return json(await popular(env, url), 200, { 'Cache-Control': 'public, max-age=3600' });
  }
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  checkOrigin(request, url);
  const user = await getSessionUser(env, request);
  const who = user?.id || clientIp(request);
  await rateLimit(env.DICT_LIMITER, who);
  const body = await readJson(request, 16 * 1024);
  if (path === '/api/dictionary/lookup') return json(await lookupMany(env, body, { note: !!user }));

  const scoped = metered(env);
  let ent = null;
  const result = await define(scoped, body, {
    authorize: async () => {
      await rateLimit(env.AI_LIMITER, who);
      ent = await authorizeAi(env, request, user);
    },
    waitUntil: (p) => ctx?.waitUntil?.(p),
  });
  bill(env, ctx, scoped, user, ent, path);
  return json(result);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === '/api/status') {
        return json({ ai: !!env.ANTHROPIC_API_KEY, code: !!env.ACCESS_CODE, accounts: !!(env.DB && env.PROGRESS), mail: !!env.EMAIL, trialDays: trialDays(env), billing: billingOn(env), prices: prices(env) });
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

      // Parlons Pro. Stripe's webhook has no cookie or Origin: its signature is what's checked.
      if (path === '/api/stripe/webhook') {
        if (!env.DB) throw new HttpError(503, 'off');
        return await handleWebhook(env, request);
      }
      if (path.startsWith('/api/billing/')) {
        if (!env.DB) throw new HttpError(503, 'off');
        checkOrigin(request, url);
        const user = await getSessionUser(env, request);
        await rateLimit(env.AUTH_LIMITER, user?.id || clientIp(request));
        return await handleBilling(env, request, url, path, user);
      }

      if (path === '/api/notify') {
        if (!env.DB) throw new HttpError(503, 'off');
        checkOrigin(request, url);
        const user = await getSessionUser(env, request);
        if (!user) throw new HttpError(401, 'login');
        await rateLimit(env.SOCIAL_LIMITER, user.id);
        return await handleNotify(env, request, user);
      }

      // Issue reports and suggestions (anyone may send one; only the owner can read them).
      if (path === '/api/reports' || path.startsWith('/api/reports/')) {
        if (!env.DB) throw new HttpError(503, 'off');
        checkOrigin(request, url);
        const user = await getSessionUser(env, request);
        if (request.method === 'POST') await rateLimit(env.REPORT_LIMITER, user?.id || clientIp(request));
        return await handleReports(env, request, url, user, ctx);
      }

      // Friends, groups, the activity feed and conversations (the AI coaching on them is in AI_ROUTES above).
      if (path === '/api/friends/invite') {
        if (!env.DB) throw new HttpError(503, 'off');
        await rateLimit(env.AUTH_LIMITER, clientIp(request));
        return await invitePreview(env, url);
      }
      const socialPath = ['/api/friends', '/api/groups', '/api/feed'].includes(path) || ['/api/friends/', '/api/rooms/', '/api/feed/'].some((p) => path.startsWith(p));
      if (socialPath && !AI_ROUTES[path]) {
        if (!env.DB) throw new HttpError(503, 'off');
        checkOrigin(request, url);
        const user = await getSessionUser(env, request);
        if (!user) throw new HttpError(401, 'login');
        await rateLimit(env.SOCIAL_LIMITER, user.id);
        return await handleSocial(env, request, url, user);
      }

      // Lesson plans: your corrected messages to friends, for the plan the app builds while you practise.
      if (path === '/api/lessons/mistakes') {
        if (!env.DB) throw new HttpError(503, 'off');
        if (request.method !== 'GET') throw new HttpError(405, 'Method not allowed');
        const user = await getSessionUser(env, request);
        if (!user) throw new HttpError(401, 'login');
        await rateLimit(env.SOCIAL_LIMITER, user.id);
        return await getMistakes(env, user);
      }

      if (path === '/api/define' || path.startsWith('/api/dictionary/')) return await dictionaryRequest(env, request, url, ctx, path);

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

  // Hourly: the background job that fills the shared dictionary (see src/dictionary.js).
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(sendFriendMessageEmails(env, controller.scheduledTime || Date.now()).catch((e) => console.error('friend message emails failed', e)));
    ctx.waitUntil(sendPracticeReminderEmails(env, controller.scheduledTime || Date.now()).catch((e) => console.error('practice reminder emails failed', e)));
    // Lesson plans for people who've been away a few hours (asleep, at work): see src/lesson-plan.js.
    ctx.waitUntil(buildNightlyPlans(env, controller.scheduledTime || Date.now()).then((r) => console.log('lesson plans', JSON.stringify(r))).catch((e) => console.error('lesson plans failed', e)));
    ctx.waitUntil(prefillDictionary(env).then((r) => console.log('dictionary prefill', JSON.stringify(r))).catch((e) => console.error('dictionary prefill failed', e)));
  },
};

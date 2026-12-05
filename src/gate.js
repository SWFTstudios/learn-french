// The single place that decides whether an AI request may run, and why not.
// Order: signed in → allowed by plan or trial → under the trial's daily cap →
// under Pro's monthly fair-use cap → under the whole app's daily spending cap.

import { HttpError } from './http.js';
import { entitlement, num, DEFAULTS } from './entitlement.js';
import { dayTotals, monthTotals, utcDay } from './usage.js';

export async function gateAi(env, user, now = Date.now()) {
  if (!user) throw new HttpError(401, 'login');
  const ent = entitlement(user, now, env);
  if (!ent.ai) throw new HttpError(402, user.email_verified ? 'trial-ended' : 'verify');
  const day = utcDay(now);

  if (ent.state === 'trial') {
    const cap = num(env.TRIAL_DAILY_AI_CALLS, DEFAULTS.TRIAL_DAILY_AI_CALLS);
    const { calls } = await dayTotals(env, day, user.id);
    if (calls >= cap) throw new HttpError(429, 'daily-limit', { limit: cap });
  }

  // Fair use for Pro and gifted time: chat is cheap, but the Opus features (rewrites, the pattern
  // spotter, scenes) cost about 5 cents each. Past this month's AI cost, AI pauses until the 1st.
  if (ent.state === 'pro' || ent.state === 'gift') {
    const cap = num(env.PRO_MONTHLY_AI_USD, DEFAULTS.PRO_MONTHLY_AI_USD);
    if (cap > 0) {
      const { costMicros } = await monthTotals(env, user.id, now);
      if (costMicros >= cap * 1_000_000) throw new HttpError(429, 'monthly-limit');
    }
  }

  // Circuit breaker: however many accounts exist, the app can't spend more than this per day.
  const budget = num(env.DAILY_BUDGET_USD, DEFAULTS.DAILY_BUDGET_USD);
  if (budget > 0) {
    const { costMicros } = await dayTotals(env, day);
    if (costMicros >= budget * 1_000_000) throw new HttpError(503, 'budget');
  }
  return ent;
}

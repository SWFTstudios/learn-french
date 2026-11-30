// What a signed-in learner may use. The whole app (and their progress) is always free;
// only the AI features are gated: free for a short trial, then paid or prepaid credit.

export const DAY_MS = 86_400_000;
export const DEFAULTS = { TRIAL_DAYS: 3, TRIAL_DAILY_AI_CALLS: 60, DAILY_BUDGET_USD: 10 };

export const num = (value, fallback) => (value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : fallback);
export const trialDays = (env) => num(env.TRIAL_DAYS, DEFAULTS.TRIAL_DAYS);

export function entitlement(user, now = Date.now()) {
  const pro = user.plan === 'pro' && (!user.paid_until || user.paid_until > now);
  const credit = (user.credit_micros || 0) > 0;
  const trial = !!user.trial_ends_at && now < user.trial_ends_at;
  const state = pro ? 'pro' : credit ? 'credit' : trial ? 'trial' : user.trial_ends_at ? 'ended' : 'unverified';
  return {
    state, // 'trial' | 'pro' | 'credit' | 'ended' | 'unverified'
    ai: pro || credit || trial,
    trialEndsAt: user.trial_ends_at || null,
    trialDaysLeft: trial ? Math.max(0, Math.ceil((user.trial_ends_at - now) / DAY_MS)) : 0,
    paidUntil: user.paid_until || null,
    creditMicros: user.credit_micros || 0,
  };
}

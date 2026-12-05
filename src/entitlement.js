// What a signed-in learner may use. The whole app (and their progress) is always free;
// only the AI features are gated: free for a short trial, then Parlons Pro (a Stripe
// subscription), free time given as a gift (the streak golden ticket), or prepaid credit.

export const DAY_MS = 86_400_000;
export const DEFAULTS = { TRIAL_DAYS: 7, TRIAL_DAILY_AI_CALLS: 60, DAILY_BUDGET_USD: 10, PRO_MONTHLY_AI_USD: 10 };

export const num = (value, fallback) => (value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : fallback);
export const trialDays = (env) => num(env.TRIAL_DAYS, DEFAULTS.TRIAL_DAYS);

// Admins are listed by email in ADMIN_EMAILS (comma separated). Only a verified address counts, so
// nobody can claim an admin's address by signing up with it.
export const isAdmin = (user, env) =>
  !!user?.email_verified && String(env?.ADMIN_EMAILS || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean).includes(String(user.email || '').toLowerCase());

export function entitlement(user, now = Date.now(), env) {
  const sub = {
    subscriptionStatus: user.subscription_status || null,
    cancelAtPeriodEnd: !!user.cancel_at_period_end,
    hasBilling: !!user.stripe_customer_id,
    freeUntil: user.free_until && user.free_until > now ? user.free_until : null,
  };
  if (isAdmin(user, env)) return { state: 'admin', ai: true, trialEndsAt: null, trialDaysLeft: 0, paidUntil: null, creditMicros: user.credit_micros || 0, ...sub };
  // paid_until is the end of the paid period (plus a short grace for renewals), kept by the Stripe webhook.
  const pro = user.plan === 'pro' && (!user.paid_until || user.paid_until > now);
  const gift = !!sub.freeUntil;
  const credit = (user.credit_micros || 0) > 0;
  const trial = !!user.trial_ends_at && now < user.trial_ends_at;
  const state = pro ? 'pro' : gift ? 'gift' : credit ? 'credit' : trial ? 'trial' : user.trial_ends_at ? 'ended' : 'unverified';
  return {
    state, // 'admin' | 'pro' | 'gift' | 'credit' | 'trial' | 'ended' | 'unverified'
    ai: pro || gift || credit || trial,
    trialEndsAt: user.trial_ends_at || null,
    trialDaysLeft: trial ? Math.max(0, Math.ceil((user.trial_ends_at - now) / DAY_MS)) : 0,
    paidUntil: user.paid_until || null,
    creditMicros: user.credit_micros || 0,
    ...sub,
  };
}

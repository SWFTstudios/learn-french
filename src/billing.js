// Parlons Pro: a Stripe subscription that keeps the AI features on after the free trial.
//
//   POST /api/billing/checkout  { interval: 'month' | 'year' } → { url } of a Stripe Checkout page
//   POST /api/billing/portal    → { url } of the Stripe customer portal (change card, cancel, invoices)
//   POST /api/billing/gift      (admins) { email, days } → free AI time, e.g. the streak golden ticket
//   POST /api/stripe/webhook    Stripe's events; the only thing that ever turns Pro on or off
//
// The Worker talks to Stripe's REST API with fetch (no SDK). Secrets: STRIPE_SECRET_KEY and
// STRIPE_WEBHOOK_SECRET. Without the key, billing is switched off and the app says "coming soon".

import { HttpError, json, readJson } from './http.js';
import { DAY_MS, isAdmin, num } from './entitlement.js';
import { hmacHex, safeEqual } from './crypto.js';

const API = 'https://api.stripe.com/v1';
export const PRICE_DEFAULTS = { month: 1499, year: 9900 }; // US cents
const GRACE_MS = 3 * DAY_MS; // a renewal that's a little late doesn't switch the AI off
const PRO_STATUSES = new Set(['active', 'trialing', 'past_due']);

export const billingOn = (env) => !!env.STRIPE_SECRET_KEY;
export const prices = (env) => ({
  month: num(env.PRO_PRICE_MONTHLY_CENTS, PRICE_DEFAULTS.month),
  year: num(env.PRO_PRICE_YEARLY_CENTS, PRICE_DEFAULTS.year),
  currency: 'usd',
});

// Stripe's API takes form encoding, with nested keys as a[b][c].
export function formEncode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') formEncode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe(env, method, path, params) {
  const fetcher = env.stripeFetch || fetch; // tests pass a fake
  const query = method === 'GET' && params ? `?${formEncode(params)}` : '';
  const res = await fetcher(`${API}${path}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${String(env.STRIPE_SECRET_KEY).trim()}`,
      ...(method === 'GET' ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }),
    },
    body: method === 'GET' || !params ? undefined : formEncode(params).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('Stripe API error', res.status, path, data?.error?.code || '', data?.error?.message || '');
    throw Object.assign(new HttpError(502, 'billing'), { stripe: data?.error });
  }
  return data;
}

// The Pro prices live in Stripe under fixed lookup keys (one per amount), created on first use, so
// changing PRO_PRICE_*_CENTS makes a new price without touching anyone's existing subscription.
// STRIPE_PRICE_MONTHLY / STRIPE_PRICE_YEARLY, when set, name a price made in the Dashboard instead.
const priceCache = new Map();
export async function priceId(env, interval) {
  const fixed = interval === 'year' ? env.STRIPE_PRICE_YEARLY : env.STRIPE_PRICE_MONTHLY;
  if (fixed) return fixed;
  const amount = prices(env)[interval];
  const key = `parlons_pro_${interval}_${amount}`;
  if (priceCache.has(key)) return priceCache.get(key);
  const find = async () => (await stripe(env, 'GET', '/prices', { 'lookup_keys[]': key, active: 'true', limit: 1 })).data?.[0]?.id;
  let id = await find();
  if (!id) {
    try {
      id = (
        await stripe(env, 'POST', '/prices', {
          currency: 'usd',
          unit_amount: amount,
          recurring: { interval },
          lookup_key: key,
          product_data: { name: 'Parlons Pro' },
          nickname: interval === 'year' ? 'Parlons Pro, yearly' : 'Parlons Pro, monthly',
        })
      ).id;
    } catch (err) {
      id = await find(); // another request created it first
      if (!id) throw err;
    }
  }
  priceCache.set(key, id);
  return id;
}

const appBase = (env, url) => (env.APP_URL || url.origin).replace(/\/+$/, '');

async function checkout(env, request, url, user, now) {
  if (!user.email_verified) throw new HttpError(402, 'verify');
  const body = await readJson(request, 4 * 1024);
  const interval = body.interval === 'year' ? 'year' : 'month';
  if (PRO_STATUSES.has(user.subscription_status) && user.plan === 'pro') throw new HttpError(409, 'already-pro');
  const base = appBase(env, url);
  // Subscribing during the free trial keeps the days left: the first charge waits until the trial
  // ends (Stripe needs that to be at least 48 hours away).
  const trialEnd = user.trial_ends_at && user.trial_ends_at - now > 2 * DAY_MS + 3_600_000 ? Math.floor(user.trial_ends_at / 1000) : undefined;
  const session = await stripe(env, 'POST', '/checkout/sessions', {
    mode: 'subscription',
    line_items: { 0: { price: await priceId(env, interval), quantity: 1 } },
    client_reference_id: user.id,
    ...(user.stripe_customer_id ? { customer: user.stripe_customer_id } : { customer_email: user.email }),
    metadata: { user_id: user.id },
    subscription_data: { metadata: { user_id: user.id }, ...(trialEnd ? { trial_end: trialEnd } : {}) },
    allow_promotion_codes: 'true',
    success_url: `${base}/#/account?pro=welcome`,
    cancel_url: `${base}/#/account?pro=cancelled`,
  });
  return json({ url: session.url });
}

async function portal(env, url, user) {
  if (!user.stripe_customer_id) throw new HttpError(404, 'no-billing');
  const session = await stripe(env, 'POST', '/billing_portal/sessions', { customer: user.stripe_customer_id, return_url: `${appBase(env, url)}/#/account` });
  return json({ url: session.url });
}

// Free AI time added on top of whatever is left: the golden ticket for a streak, or a thank-you
// for a review or progress video. Admins only for now.
async function gift(env, request, user, now) {
  if (!isAdmin(user, env)) throw new HttpError(403, 'admin');
  const body = await readJson(request, 4 * 1024);
  const email = String(body.email || '').trim().toLowerCase();
  const days = Math.round(Number(body.days));
  if (!email || !(days >= 1 && days <= 365)) throw new HttpError(400, 'Give an email and 1 to 365 days.');
  const target = await env.DB.prepare('SELECT id, free_until FROM users WHERE email = ?').bind(email).first();
  if (!target) throw new HttpError(404, 'no-user');
  const freeUntil = await giftDays(env, target.id, days, now, target.free_until);
  return json({ ok: true, freeUntil });
}

export async function giftDays(env, userId, days, now = Date.now(), current = null) {
  const freeUntil = Math.max(now, current || 0) + days * DAY_MS;
  await env.DB.prepare('UPDATE users SET free_until = ? WHERE id = ?').bind(freeUntil, userId).run();
  return freeUntil;
}

export async function handleBilling(env, request, url, path, user, now = Date.now()) {
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!user) throw new HttpError(401, 'login');
  if (path === '/api/billing/gift') return gift(env, request, user, now);
  if (!billingOn(env)) throw new HttpError(503, 'billing-off');
  if (path === '/api/billing/checkout') return checkout(env, request, url, user, now);
  if (path === '/api/billing/portal') return portal(env, url, user);
  throw new HttpError(404, 'Not found');
}

// --- Webhook ---------------------------------------------------------------------------------

// Stripe-Signature: t=<seconds>,v1=<hex hmac of "t.body">[,v1=…]. Rejects anything older than 5 minutes.
export async function verifySignature(secret, header, payload, now = Date.now(), tolerance = 300) {
  const parts = String(header || '').split(',').map((p) => p.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(now / 1000 - t) > tolerance) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return sigs.some((s) => safeEqual(s, expected));
}

// In newer Stripe API versions the period end moved from the subscription onto its items.
const periodEnd = (sub) => sub.current_period_end || Math.max(0, ...(sub.items?.data || []).map((i) => i.current_period_end || 0)) || null;

// Write a subscription's state onto its learner. Always called with the subscription as Stripe has
// it now (fetched fresh), so events arriving out of order can't leave an old state behind.
export async function applySubscription(env, sub, userIdHint, now = Date.now()) {
  const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  let user = null;
  const byId = sub.metadata?.user_id || userIdHint;
  if (byId) user = await env.DB.prepare('SELECT id, stripe_subscription_id FROM users WHERE id = ?').bind(byId).first();
  if (!user && customer) user = await env.DB.prepare('SELECT id, stripe_subscription_id FROM users WHERE stripe_customer_id = ?').bind(customer).first();
  if (!user) {
    console.warn('Stripe subscription for an unknown learner', sub.id);
    return null;
  }
  // A learner who re-subscribed has a new subscription; a late event about the old one is ignored.
  if (user.stripe_subscription_id && user.stripe_subscription_id !== sub.id && !PRO_STATUSES.has(sub.status)) return user.id;
  const end = periodEnd(sub);
  const pro = PRO_STATUSES.has(sub.status);
  await env.DB.prepare(
    'UPDATE users SET stripe_customer_id = COALESCE(?, stripe_customer_id), stripe_subscription_id = ?, subscription_status = ?, cancel_at_period_end = ?, plan = ?, paid_until = ? WHERE id = ?',
  )
    .bind(customer || null, sub.id, sub.status, sub.cancel_at_period_end ? 1 : 0, pro ? 'pro' : 'free', pro ? (end ? end * 1000 + GRACE_MS : null) : now, user.id)
    .run();
  return user.id;
}

const SUBSCRIPTION_EVENTS = new Set(['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed']);

export async function handleWebhook(env, request, now = Date.now()) {
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!env.STRIPE_WEBHOOK_SECRET || !billingOn(env)) throw new HttpError(503, 'billing-off');
  const payload = await request.text();
  if (payload.length > 512 * 1024) throw new HttpError(413, 'Request body too large');
  if (!(await verifySignature(env.STRIPE_WEBHOOK_SECRET, request.headers.get('Stripe-Signature'), payload, now))) throw new HttpError(400, 'bad-signature');
  const event = JSON.parse(payload);
  if (await env.DB.prepare('SELECT 1 FROM stripe_events WHERE id = ?').bind(event.id).first()) return json({ received: true, duplicate: true });

  const obj = event.data?.object || {};
  if (event.type === 'checkout.session.completed' && obj.mode === 'subscription' && obj.subscription) {
    const userId = obj.client_reference_id || obj.metadata?.user_id;
    if (userId && obj.customer) await env.DB.prepare('UPDATE users SET stripe_customer_id = ? WHERE id = ?').bind(obj.customer, userId).run();
    const sub = await stripe(env, 'GET', `/subscriptions/${encodeURIComponent(obj.subscription)}`);
    await applySubscription(env, sub, userId, now);
  } else if (SUBSCRIPTION_EVENTS.has(event.type) && obj.id) {
    const sub = event.type === 'customer.subscription.deleted' ? obj : await stripe(env, 'GET', `/subscriptions/${encodeURIComponent(obj.id)}`);
    await applySubscription(env, sub, null, now);
  } else if (event.type === 'invoice.paid' && (obj.subscription || obj.parent?.subscription_details?.subscription)) {
    const id = obj.subscription || obj.parent.subscription_details.subscription;
    await applySubscription(env, await stripe(env, 'GET', `/subscriptions/${encodeURIComponent(id)}`), null, now);
  }

  await env.DB.prepare('INSERT OR IGNORE INTO stripe_events (id, type, received_at) VALUES (?, ?, ?)').bind(event.id, event.type, now).run();
  return json({ received: true });
}

// Deleting an account also ends its subscription, so nobody is billed for an account that's gone.
export async function cancelSubscriptionFor(env, userId) {
  if (!billingOn(env)) return;
  const row = await env.DB.prepare('SELECT stripe_subscription_id, subscription_status FROM users WHERE id = ?').bind(userId).first().catch(() => null);
  if (row?.stripe_subscription_id && row.subscription_status !== 'canceled') {
    await stripe(env, 'DELETE', `/subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`);
  }
}

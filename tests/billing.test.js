// Parlons Pro billing: Stripe Checkout, the webhook that turns Pro on and off, fair use, golden-ticket
// gifts, and cancelling the subscription when an account is deleted. Stripe is a fake here: every
// request the Worker would send is recorded, and answers come from a small in-memory account.

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { handleAuth } from '../src/auth.js';
import { gateAi } from '../src/gate.js';
import { entitlement, DAY_MS } from '../src/entitlement.js';
import { verifySignature, formEncode } from '../src/billing.js';
import { hmacHex } from '../src/crypto.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const SECRET = 'whsec_test_secret';
const PASSWORD = 'correct horse battery';
const ORIGIN = 'https://parlons.test';

function fakeStripe() {
  const calls = [];
  const subs = new Map();
  const prices = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/v1/, '');
    const form = new URLSearchParams(init.body || '');
    calls.push({ method: init.method, path, query: u.searchParams, form, auth: init.headers?.Authorization });
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (path === '/prices' && init.method === 'GET') return reply({ data: prices.filter((p) => p.lookup_key === u.searchParams.get('lookup_keys[]')) });
    if (path === '/prices') {
      const p = { id: `price_${prices.length + 1}`, lookup_key: form.get('lookup_key'), unit_amount: Number(form.get('unit_amount')) };
      prices.push(p);
      return reply(p);
    }
    if (path === '/checkout/sessions') return reply({ id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' });
    if (path === '/billing_portal/sessions') return reply({ url: 'https://billing.stripe.com/p/session/1' });
    const m = path.match(/^\/subscriptions\/(.+)$/);
    if (m && init.method === 'GET') return subs.has(m[1]) ? reply(subs.get(m[1])) : reply({ error: { message: 'No such subscription' } }, 404);
    if (m && init.method === 'DELETE') {
      const s = { ...subs.get(m[1]), status: 'canceled' };
      subs.set(m[1], s);
      return reply(s);
    }
    return reply({ error: { message: `unexpected ${path}` } }, 400);
  };
  return { calls, subs, prices, fetch };
}

function setup(extra = {}) {
  const s = fakeStripe();
  const env = fakeEnv({ STRIPE_SECRET_KEY: 'sk_test_123', STRIPE_WEBHOOK_SECRET: SECRET, APP_URL: ORIGIN, stripeFetch: s.fetch, ...extra });
  return { env, stripe: s };
}

async function signUp(env, email = 'ada@example.com', now = Date.now()) {
  const url = new URL(`${ORIGIN}/`);
  await handleAuth(env, req('/api/auth/signup', { body: { email, password: PASSWORD } }), url, 'signup', now);
  const res = await handleAuth(env, req('/api/auth/verify', { body: { email, code: env.EMAIL.lastCode() } }), url, 'verify', now);
  return { cookie: cookieFrom(res), id: (await res.json()).user.id };
}

async function call(env, path, { body, cookie, method = 'POST', headers = {} } = {}) {
  const request = new Request(`${ORIGIN}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const res = await worker.fetch(request, env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

async function webhook(env, event, { secret = SECRET, at = Date.now() } = {}) {
  const payload = JSON.stringify(event);
  const t = Math.floor(at / 1000);
  const sig = `t=${t},v1=${await hmacHex(secret, `${t}.${payload}`)}`;
  return call(env, '/api/stripe/webhook', { body: payload, headers: { 'Stripe-Signature': sig, 'Content-Type': 'application/json' } });
}

const userRow = (env, id) => env.DB.raw.prepare('SELECT * FROM users WHERE id = ?').get(id);

test('form encoding follows Stripe’s nested-key style', () => {
  const f = formEncode({ mode: 'subscription', line_items: { 0: { price: 'p', quantity: 1 } }, metadata: { user_id: 'u' }, skip: undefined });
  assert.equal(f.toString(), 'mode=subscription&line_items%5B0%5D%5Bprice%5D=p&line_items%5B0%5D%5Bquantity%5D=1&metadata%5Buser_id%5D=u');
});

test('checkout: creates the Pro price once, then a subscription Checkout tied to the learner, keeping trial days', async () => {
  const { env, stripe } = setup();
  const { cookie, id } = await signUp(env);
  const res = await call(env, '/api/billing/checkout', { body: { interval: 'year' }, cookie });
  assert.equal(res.status, 200);
  assert.equal(res.body.url, 'https://checkout.stripe.com/c/pay/cs_1');
  assert.equal(stripe.prices.length, 1);
  assert.equal(stripe.prices[0].lookup_key, 'parlons_pro_year_9900');
  assert.equal(stripe.prices[0].unit_amount, 9900);
  const session = stripe.calls.find((c) => c.path === '/checkout/sessions').form;
  assert.equal(session.get('mode'), 'subscription');
  assert.equal(session.get('line_items[0][price]'), 'price_1');
  assert.equal(session.get('client_reference_id'), id);
  assert.equal(session.get('customer_email'), 'ada@example.com');
  assert.equal(session.get('subscription_data[metadata][user_id]'), id);
  assert.ok(Number(session.get('subscription_data[trial_end]')) > Date.now() / 1000 + 6 * 86400, 'the first charge waits for the 7-day trial to end');
  assert.equal(session.get('success_url'), `${ORIGIN}/#/account?pro=welcome`);
  assert.equal(stripe.calls.at(-1).auth, 'Bearer sk_test_123');

  // The monthly price is made separately; the yearly one is reused.
  await call(env, '/api/billing/checkout', { body: { interval: 'month' }, cookie });
  await call(env, '/api/billing/checkout', { body: { interval: 'year' }, cookie });
  assert.deepEqual(stripe.prices.map((p) => p.lookup_key), ['parlons_pro_year_9900', 'parlons_pro_month_1499']);
  assert.equal(userRow(env, id).plan, 'free', 'nothing changes until Stripe confirms payment');
});

test('checkout needs a signed-in learner and billing switched on', async () => {
  const { env } = setup();
  assert.equal((await call(env, '/api/billing/checkout', { body: { interval: 'month' } })).body.error, 'login');
  const off = setup({ STRIPE_SECRET_KEY: '' });
  const { cookie } = await signUp(off.env);
  const r = await call(off.env, '/api/billing/checkout', { body: { interval: 'month' }, cookie });
  assert.deepEqual([r.status, r.body.error], [503, 'billing-off']);
  const status = await call(off.env, '/api/status', { method: 'GET' });
  assert.equal(status.body.billing, false);
  assert.deepEqual(status.body.prices, { month: 1499, year: 9900, currency: 'usd' });
});

test('webhook: rejects bad or stale signatures, and turns Pro on from a completed checkout exactly once', async () => {
  const { env, stripe } = setup();
  const { cookie, id } = await signUp(env);
  const now = Date.now();
  const periodEnd = Math.floor(now / 1000) + 30 * 86400;
  // Newer API versions put the period end on the subscription item.
  stripe.subs.set('sub_1', { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, metadata: { user_id: id }, items: { data: [{ current_period_end: periodEnd }] } });
  const event = { id: 'evt_1', type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_1', customer: 'cus_1', client_reference_id: id } } };

  assert.equal((await webhook(env, event, { secret: 'whsec_wrong' })).status, 400);
  assert.equal((await webhook(env, event, { at: now - 10 * 60_000 })).status, 400, 'a replayed old event is refused');
  assert.equal(userRow(env, id).plan, 'free');

  assert.deepEqual((await webhook(env, event)).body, { received: true });
  const u = userRow(env, id);
  assert.equal(u.plan, 'pro');
  assert.equal(u.stripe_customer_id, 'cus_1');
  assert.equal(u.stripe_subscription_id, 'sub_1');
  assert.equal(u.subscription_status, 'active');
  assert.equal(u.paid_until, periodEnd * 1000 + 3 * DAY_MS, 'paid period plus a short grace for renewals');
  assert.equal((await webhook(env, event)).body.duplicate, true);

  const me = await call(env, '/api/me', { method: 'GET', cookie });
  assert.equal(me.body.entitlement.state, 'pro');
  assert.equal(me.body.entitlement.hasBilling, true);
  assert.equal(me.body.billing.on, true);

  // Manage subscription opens the customer portal for their Stripe customer.
  const portal = await call(env, '/api/billing/portal', { body: {}, cookie });
  assert.equal(portal.body.url, 'https://billing.stripe.com/p/session/1');
  assert.equal(stripe.calls.at(-1).form.get('customer'), 'cus_1');
  // A second subscription can't be started by accident.
  assert.equal((await call(env, '/api/billing/checkout', { body: { interval: 'month' }, cookie })).body.error, 'already-pro');
});

test('webhook: cancelling, failed renewals and the end of a subscription', async () => {
  const { env, stripe } = setup();
  const { id } = await signUp(env);
  const end = Math.floor(Date.now() / 1000) + 10 * 86400;
  const sub = { id: 'sub_9', customer: 'cus_9', status: 'active', cancel_at_period_end: true, current_period_end: end, metadata: { user_id: id } };
  stripe.subs.set('sub_9', sub);
  await webhook(env, { id: 'evt_a', type: 'customer.subscription.updated', data: { object: { id: 'sub_9' } } });
  let u = userRow(env, id);
  assert.equal(u.plan, 'pro');
  assert.equal(u.cancel_at_period_end, 1, 'cancelled, but Pro lasts until the period ends');
  assert.equal(entitlement(u, Date.now()).cancelAtPeriodEnd, true);

  stripe.subs.set('sub_9', { ...sub, status: 'past_due', cancel_at_period_end: false });
  await webhook(env, { id: 'evt_b', type: 'customer.subscription.updated', data: { object: { id: 'sub_9' } } });
  assert.equal(userRow(env, id).plan, 'pro', 'a failed renewal keeps Pro while Stripe retries');

  await webhook(env, { id: 'evt_c', type: 'customer.subscription.deleted', data: { object: { ...sub, status: 'canceled' } } });
  u = userRow(env, id);
  assert.equal(u.plan, 'free');
  assert.equal(u.subscription_status, 'canceled');
  assert.equal(entitlement(u, Date.now() + 1).state, 'trial', 'back to whatever they had without Pro (here, the rest of the trial)');
});

test('entitlement: Pro until paid_until, golden-ticket gifts, and the trial', () => {
  const now = Date.UTC(2026, 11, 10);
  const base = { email_verified: 1, trial_ends_at: now - DAY_MS, plan: 'free', credit_micros: 0 };
  assert.equal(entitlement(base, now).state, 'ended');
  assert.equal(entitlement({ ...base, plan: 'pro', paid_until: now + DAY_MS }, now).state, 'pro');
  assert.equal(entitlement({ ...base, plan: 'pro', paid_until: now - 1 }, now).state, 'ended', 'an unpaid period ends Pro');
  const gift = entitlement({ ...base, free_until: now + 5 * DAY_MS }, now);
  assert.deepEqual([gift.state, gift.ai, gift.freeUntil], ['gift', true, now + 5 * DAY_MS]);
  assert.equal(entitlement({ ...base, free_until: now - 1 }, now).state, 'ended');
  assert.equal(entitlement({ ...base, trial_ends_at: now + DAY_MS }, now).state, 'trial');
});

test('gate: Pro has a monthly fair-use cap on AI cost; gifts give AI', async () => {
  const { env } = setup({ PRO_MONTHLY_AI_USD: '2' });
  const { id } = await signUp(env);
  const now = Date.UTC(2026, 11, 20, 12);
  env.DB.raw.prepare("UPDATE users SET plan = 'pro', paid_until = ?, trial_ends_at = ? WHERE id = ?").run(now + 20 * DAY_MS, now - DAY_MS, id);
  assert.equal((await gateAi(env, userRow(env, id), now)).state, 'pro');
  env.DB.raw.prepare("INSERT INTO usage_events (user_id, day, ts, route, cost_micros) VALUES (?, '2026-12-03', ?, '/api/scene', 2000000)").run(id, now);
  await assert.rejects(gateAi(env, userRow(env, id), now), (e) => e.status === 429 && e.message === 'monthly-limit');
  assert.equal((await gateAi(env, userRow(env, id), Date.UTC(2027, 0, 1, 1))).state, 'pro', 'a new month starts fresh');

  env.DB.raw.prepare("UPDATE users SET plan = 'free', free_until = ? WHERE id = ?").run(now + 30 * DAY_MS, id);
  await assert.rejects(gateAi(env, userRow(env, id), now), (e) => e.message === 'monthly-limit', 'gifts share the fair-use cap');
  assert.equal((await gateAi(env, userRow(env, id), Date.UTC(2027, 0, 2))).state, 'gift');
});

test('gift: only admins can give free AI days, and days add to what is left', async () => {
  const { env } = setup({ ADMIN_EMAILS: 'boss@example.com' });
  const boss = await signUp(env, 'boss@example.com');
  const ada = await signUp(env, 'ada@example.com');
  assert.equal((await call(env, '/api/billing/gift', { body: { email: 'ada@example.com', days: 14 }, cookie: ada.cookie })).status, 403);
  const first = await call(env, '/api/billing/gift', { body: { email: 'Ada@Example.com', days: 14 }, cookie: boss.cookie });
  assert.equal(first.status, 200);
  const second = await call(env, '/api/billing/gift', { body: { email: 'ada@example.com', days: 16 }, cookie: boss.cookie });
  assert.ok(Math.abs(second.body.freeUntil - first.body.freeUntil - 16 * DAY_MS) < 5000, '16 more days on top of the 14');
  assert.equal((await call(env, '/api/billing/gift', { body: { email: 'nobody@example.com', days: 3 }, cookie: boss.cookie })).status, 404);
  assert.equal((await call(env, '/api/billing/gift', { body: { email: 'ada@example.com', days: 0 }, cookie: boss.cookie })).status, 400);
});

test('deleting an account cancels its subscription first', async () => {
  const { env, stripe } = setup();
  const { cookie, id } = await signUp(env);
  stripe.subs.set('sub_d', { id: 'sub_d', customer: 'cus_d', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 86400, metadata: { user_id: id } });
  await webhook(env, { id: 'evt_d', type: 'customer.subscription.created', data: { object: { id: 'sub_d' } } });
  const res = await call(env, '/api/auth/delete', { body: { password: PASSWORD }, cookie });
  assert.equal(res.status, 200);
  assert.ok(stripe.calls.some((c) => c.method === 'DELETE' && c.path === '/subscriptions/sub_d'));
  assert.equal(stripe.subs.get('sub_d').status, 'canceled');
  assert.equal(userRow(env, id), undefined);
});

test('signature check accepts any of several v1 signatures', async () => {
  const t = Math.floor(Date.now() / 1000);
  const good = await hmacHex(SECRET, `${t}.{}`);
  assert.ok(await verifySignature(SECRET, `t=${t},v1=deadbeef,v1=${good}`, '{}'));
  assert.ok(!(await verifySignature(SECRET, `t=${t},v1=deadbeef`, '{}')));
  assert.ok(!(await verifySignature(SECRET, '', '{}')));
});

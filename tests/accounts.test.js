import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAuth, me, deleteUserData } from '../src/auth.js';
import { getSessionUser } from '../src/session.js';
import { hashPassword, verifyPassword, safeEqual, randomCode } from '../src/crypto.js';
import { gateAi } from '../src/gate.js';
import { entitlement, DAY_MS } from '../src/entitlement.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const URL_ = new URL('https://parlons.test/');
const call = (env, name, body, opts = {}) => handleAuth(env, req(`/api/auth/${name}`, { body, ...opts }), URL_, name, opts.now ?? Date.now());
const errorOf = async (promise) => {
  try {
    await promise;
  } catch (err) {
    return { status: err.status, error: err.message, extra: err.extra };
  }
  return null;
};
const PASSWORD = 'correct horse battery';

async function signUpAndVerify(env, email = 'ada@example.com', now = Date.now()) {
  await call(env, 'signup', { email, password: PASSWORD }, { now });
  const res = await call(env, 'verify', { email, code: env.EMAIL.lastCode() }, { now });
  return { res, cookie: cookieFrom(res), body: await res.json() };
}

test('passwords: hashed with a random salt, verified in constant time', async () => {
  const a = await hashPassword('hunter2hunter2');
  const b = await hashPassword('hunter2hunter2');
  assert.notEqual(a, b, 'a fresh salt each time');
  assert.match(a, /^pbkdf2-sha256\$100000\$/);
  assert.ok(await verifyPassword('hunter2hunter2', a));
  assert.ok(!(await verifyPassword('hunter2hunter3', a)));
  assert.ok(!(await verifyPassword('x', 'garbage')));
  assert.ok(safeEqual('abc', 'abc') && !safeEqual('abc', 'abd') && !safeEqual('abc', 'abcd'));
  assert.match(randomCode(), /^\d{6}$/);
});

test('sign-up emails a code; the right code verifies the account, starts the trial and signs in', async () => {
  const env = fakeEnv();
  const now = Date.UTC(2026, 11, 1, 12);
  const res = await call(env, 'signup', { email: '  Ada@Example.com ', password: PASSWORD }, { now });
  assert.deepEqual(await res.json(), { ok: true, needsVerification: true });
  assert.equal(env.EMAIL.sent.length, 1);
  assert.equal(env.EMAIL.sent[0].to, 'ada@example.com');
  assert.match(env.EMAIL.sent[0].subject, /^\d{6} is your Parlons verification code/);
  assert.ok(env.EMAIL.sent[0].html && env.EMAIL.sent[0].text, 'both html and text versions');

  // Not signed in or trialling until the code is entered.
  const before = env.DB.raw.prepare('SELECT email_verified, trial_ends_at FROM users').get();
  assert.equal(before.email_verified, 0);
  assert.equal(before.trial_ends_at, null);

  const ok = await call(env, 'verify', { email: 'ada@example.com', code: env.EMAIL.lastCode() }, { now });
  const body = await ok.json();
  assert.equal(body.user.email, 'ada@example.com');
  assert.equal(body.entitlement.state, 'trial');
  assert.equal(body.entitlement.trialDaysLeft, 7, 'a 7-day trial by default');
  const cookie = cookieFrom(ok);
  assert.match(ok.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax/);
  assert.match(ok.headers.get('Set-Cookie'), /Secure/);

  const user = await getSessionUser(env, req('/api/me', { method: 'GET', cookie }), now);
  assert.equal(user.email, 'ada@example.com');
  assert.equal(user.pw_hash, undefined, 'the password hash never leaves the database layer');
  const stored = env.DB.raw.prepare('SELECT id FROM sessions').get().id;
  assert.ok(!cookie.includes(stored), 'only a hash of the token is stored');
});

test('wrong, expired and reused codes are rejected; five wrong guesses burn the code', async () => {
  const env = fakeEnv();
  const now = Date.now();
  await call(env, 'signup', { email: 'a@b.co', password: PASSWORD }, { now });
  const good = env.EMAIL.lastCode();
  const wrong = good === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await errorOf(call(env, 'verify', { email: 'a@b.co', code: wrong }, { now }))).error, 'code');
  assert.equal((await errorOf(call(env, 'verify', { email: 'a@b.co', code: good }, { now }))).error, 'code', 'the right code no longer works after five misses');

  await call(env, 'resend', { email: 'a@b.co' }, { now: now + 61_000 });
  const fresh = env.EMAIL.lastCode();
  assert.equal((await errorOf(call(env, 'verify', { email: 'a@b.co', code: fresh }, { now: now + 61_000 + 11 * 60_000 }))).error, 'code', 'expired');
  await call(env, 'resend', { email: 'a@b.co' }, { now: now + 200_000 });
  const code = env.EMAIL.lastCode();
  await call(env, 'verify', { email: 'a@b.co', code }, { now: now + 201_000 });
  assert.equal((await errorOf(call(env, 'verify', { email: 'a@b.co', code }, { now: now + 202_000 }))).error, 'code', 'a code works once');
});

test('resending is rate-limited: a cooldown, then an hourly cap', async () => {
  const env = fakeEnv();
  const t = Date.UTC(2026, 11, 1);
  await call(env, 'signup', { email: 'a@b.co', password: PASSWORD }, { now: t });
  const quick = await errorOf(call(env, 'signup', { email: 'a@b.co', password: PASSWORD }, { now: t + 5_000 }));
  assert.equal(quick.error, 'cooldown');
  assert.ok(quick.extra.retryAfter > 0);
  for (let i = 1; i < 5; i++) await call(env, 'resend', { email: 'a@b.co' }, { now: t + i * 61_000 });
  assert.equal(env.EMAIL.sent.length, 5);
  assert.equal((await errorOf(call(env, 'signup', { email: 'a@b.co', password: PASSWORD }, { now: t + 5 * 61_000 }))).error, 'too-many');
});

test('input checks: bad emails, weak passwords, and existing accounts', async () => {
  const env = fakeEnv();
  assert.equal((await errorOf(call(env, 'signup', { email: 'nope', password: PASSWORD }))).error, 'bad-email');
  assert.equal((await errorOf(call(env, 'signup', { email: 'a@b.co', password: 'short' }))).error, 'weak-password');
  assert.equal((await errorOf(call(env, 'signup', { email: 'a@b.co', password: 'password123' }))).error, 'weak-password');
  assert.equal((await errorOf(call(env, 'signup', { email: 'sofia.ramos@b.co', password: 'sofia.ramos' }))).error, 'weak-password');
  assert.equal(env.EMAIL.sent.length, 0, 'nothing is emailed for invalid input');
  await signUpAndVerify(env);
  assert.equal((await errorOf(call(env, 'signup', { email: 'ada@example.com', password: PASSWORD }))).error, 'exists');
});

test('login: right password signs in; wrong ones are generic and lock the account after five', async () => {
  const env = fakeEnv();
  const t = Date.UTC(2026, 11, 1);
  await signUpAndVerify(env, 'ada@example.com', t);
  const ok = await call(env, 'login', { email: 'ADA@example.com', password: PASSWORD }, { now: t });
  assert.equal((await ok.json()).user.email, 'ada@example.com');

  const missing = await errorOf(call(env, 'login', { email: 'nobody@example.com', password: PASSWORD }));
  const wrong = await errorOf(call(env, 'login', { email: 'ada@example.com', password: 'wrong password' }));
  assert.deepEqual([missing.status, missing.error], [wrong.status, wrong.error], 'same answer for unknown email and wrong password');

  for (let i = 0; i < 4; i++) await errorOf(call(env, 'login', { email: 'ada@example.com', password: 'nope nope nope' }, { now: t }));
  assert.equal((await errorOf(call(env, 'login', { email: 'ada@example.com', password: PASSWORD }, { now: t }))).error, 'locked', 'even the right password is refused while locked');
  const later = await call(env, 'login', { email: 'ada@example.com', password: PASSWORD }, { now: t + 16 * 60_000 });
  assert.ok((await later.json()).ok);
});

test('logging in to an unverified account sends a fresh code instead of signing in', async () => {
  const env = fakeEnv();
  const t = Date.now();
  await call(env, 'signup', { email: 'a@b.co', password: PASSWORD }, { now: t });
  const res = await call(env, 'login', { email: 'a@b.co', password: PASSWORD }, { now: t + 90_000 });
  assert.deepEqual(await res.json(), { ok: true, needsVerification: true });
  assert.equal(res.headers.get('Set-Cookie'), null);
  assert.equal(env.EMAIL.sent.length, 2);
});

test('password reset: emailed code, new password, every other device signed out', async () => {
  const env = fakeEnv();
  const t = Date.now();
  const first = await signUpAndVerify(env, 'ada@example.com', t);
  const second = cookieFrom(await call(env, 'login', { email: 'ada@example.com', password: PASSWORD }, { now: t }));

  const unknown = await call(env, 'forgot', { email: 'nobody@example.com' }, { now: t });
  assert.deepEqual(await unknown.json(), { ok: true }, 'same answer whether or not the account exists');
  assert.equal(env.EMAIL.sent.length, 1, 'but nothing is sent for an unknown account');

  await call(env, 'forgot', { email: 'ada@example.com' }, { now: t + 61_000 });
  assert.match(env.EMAIL.sent.at(-1).subject, /password reset/);
  const reset = await call(env, 'reset', { email: 'ada@example.com', code: env.EMAIL.lastCode(), password: 'a brand new passphrase' }, { now: t + 62_000 });
  assert.ok((await reset.json()).ok);

  for (const cookie of [first.cookie, second]) assert.equal(await getSessionUser(env, req('/x', { cookie }), t + 63_000), null, 'old sessions are gone');
  assert.ok((await (await call(env, 'login', { email: 'ada@example.com', password: 'a brand new passphrase' }, { now: t + 64_000 })).json()).ok);
  assert.equal((await errorOf(call(env, 'login', { email: 'ada@example.com', password: PASSWORD }, { now: t + 65_000 }))).error, 'invalid');
});

test('sessions: logout ends one, expiry ends them all', async () => {
  const env = fakeEnv();
  const t = Date.UTC(2026, 11, 1);
  const { cookie } = await signUpAndVerify(env, 'ada@example.com', t);
  assert.ok(await getSessionUser(env, req('/x', { cookie }), t + 20 * DAY_MS), 'still valid and sliding');
  const out = await call(env, 'logout', {}, { cookie, now: t + 20 * DAY_MS });
  assert.match(out.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal(await getSessionUser(env, req('/x', { cookie }), t + 20 * DAY_MS), null);
  const again = cookieFrom(await call(env, 'login', { email: 'ada@example.com', password: PASSWORD }, { now: t }));
  assert.equal(await getSessionUser(env, req('/x', { cookie: again }), t + 31 * DAY_MS), null, 'expired after 30 idle days');
});

test('trial: AI works for the trial window and then stops; the account keeps working', async () => {
  const env = fakeEnv({ TRIAL_DAYS: '3' });
  const t = Date.UTC(2026, 11, 1, 9);
  const { body } = await signUpAndVerify(env, 'ada@example.com', t);
  const user = env.DB.raw.prepare('SELECT * FROM users WHERE id = ?').get(body.user.id);
  assert.equal((await gateAi(env, user, t + DAY_MS)).state, 'trial');
  assert.equal((await errorOf(gateAi(env, user, t + 3 * DAY_MS + 1))).error, 'trial-ended');
  assert.equal((await errorOf(gateAi(env, user, t + 3 * DAY_MS + 1))).status, 402);
  assert.equal((await errorOf(gateAi(env, null))).error, 'login');
  assert.equal(entitlement(user, t + 4 * DAY_MS).state, 'ended');
  assert.equal(entitlement({ ...user, plan: 'pro', paid_until: t + 40 * DAY_MS }, t + 4 * DAY_MS).ai, true);
  assert.equal(entitlement({ ...user, credit_micros: 5 }, t + 4 * DAY_MS).state, 'credit');
});

test('the trial starts at verification, not sign-up, and only once', async () => {
  const env = fakeEnv();
  const t = Date.UTC(2026, 11, 1);
  await call(env, 'signup', { email: 'a@b.co', password: PASSWORD }, { now: t });
  const late = t + 5 * DAY_MS; // the first code has long expired, so ask for another
  await call(env, 'resend', { email: 'a@b.co' }, { now: late });
  await call(env, 'verify', { email: 'a@b.co', code: env.EMAIL.lastCode() }, { now: late + 1000 });
  const first = env.DB.raw.prepare('SELECT trial_ends_at FROM users').get().trial_ends_at;
  assert.equal(first, late + 1000 + 7 * DAY_MS);
  await call(env, 'forgot', { email: 'a@b.co' }, { now: late + 62_000 });
  await call(env, 'reset', { email: 'a@b.co', code: env.EMAIL.lastCode(), password: 'another good password' }, { now: late + 63_000 });
  assert.equal(env.DB.raw.prepare('SELECT trial_ends_at FROM users').get().trial_ends_at, first, 'a reset does not restart the trial');
});

test('delete account: needs the password, removes every row and every stored object', async () => {
  const env = fakeEnv();
  const { cookie, body } = await signUpAndVerify(env);
  await env.PROGRESS.put(`users/${body.user.id}/state.json`, '{}');
  await env.PROGRESS.put(`users/${body.user.id}/snapshots/2026-12-01.json`, '{}');
  await env.PROGRESS.put('users/someone-else/state.json', '{}');
  assert.equal((await errorOf(call(env, 'delete', { password: 'wrong wrong wrong' }, { cookie }))).error, 'invalid');
  await call(env, 'delete', { password: PASSWORD }, { cookie });
  for (const table of ['users', 'sessions', 'profiles', 'email_codes']) assert.equal(env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);
  assert.deepEqual([...env.PROGRESS.store.keys()], ['users/someone-else/state.json']);
  await deleteUserData(env, 'nobody'); // deleting nothing is fine
});

test('/api/me reports the plan and what has been used today', async () => {
  const env = fakeEnv();
  const { cookie, body } = await signUpAndVerify(env);
  const info = await (await me(env, req('/api/me', { method: 'GET', cookie }))).json();
  assert.equal(info.entitlement.state, 'trial');
  assert.equal(info.usage.callsToday, 0);
  assert.equal(info.usage.dailyTrialLimit, 60);
  assert.equal((await (await me(env, req('/api/me', { method: 'GET' }))).json()).user, null);
  assert.equal(body.user.verified, true);
});

test('admins listed in ADMIN_EMAILS always have AI, with no trial or daily cap; unverified addresses do not count', async () => {
  const env = fakeEnv({ TRIAL_DAYS: '3', TRIAL_DAILY_AI_CALLS: '1', ADMIN_EMAILS: 'Boss@Example.com, other@example.com' });
  const t = Date.UTC(2026, 11, 1, 9);
  const { body } = await signUpAndVerify(env, 'boss@example.com', t);
  const user = env.DB.raw.prepare('SELECT * FROM users WHERE id = ?').get(body.user.id);
  const later = t + 30 * DAY_MS; // long after the trial
  assert.equal((await gateAi(env, user, later)).state, 'admin');
  assert.equal(entitlement(user, later, env).ai, true);
  assert.equal(entitlement(user, later).state, 'ended'); // not an admin without the setting
  assert.equal(entitlement({ ...user, email_verified: 0 }, later, env).ai, false);
  assert.equal(entitlement({ ...user, email: 'someone@example.com' }, later, env).ai, false);
});

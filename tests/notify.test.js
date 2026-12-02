// Email notification settings: nothing optional until the learner allows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { handleAuth } from '../src/auth.js';
import { canEmail } from '../src/notify.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const URL_ = new URL('https://parlons.test/');

async function signedIn(env) {
  await handleAuth(env, req('/api/auth/signup', { body: { email: 'ada@example.com', password: 'correct horse battery' } }), URL_, 'signup');
  const res = await handleAuth(env, req('/api/auth/verify', { body: { email: 'ada@example.com', code: env.EMAIL.lastCode() } }), URL_, 'verify');
  return cookieFrom(res);
}
async function call(env, cookie, method, body) {
  const res = await worker.fetch(req('/api/notify', { method, body: method === 'GET' ? undefined : body, cookie }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

test('kinds need permission first, and withdrawing it switches them off', async () => {
  const env = fakeEnv();
  const cookie = await signedIn(env);
  assert.deepEqual((await call(env, cookie, 'GET')).body, { emailConsent: false, friendMessages: false, practiceReminders: false });

  const refused = await call(env, cookie, 'PATCH', { friendMessages: true });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, 'consent-required');

  const ok = await call(env, cookie, 'PATCH', { emailConsent: true, friendMessages: true });
  assert.deepEqual(ok.body, { emailConsent: true, friendMessages: true, practiceReminders: false });
  const user = await env.DB.prepare('SELECT id FROM users').first();
  assert.equal(await canEmail(env, user.id, 'friendMessages'), true);
  assert.equal(await canEmail(env, user.id, 'practiceReminders'), false);

  const off = await call(env, cookie, 'PATCH', { emailConsent: false });
  assert.deepEqual(off.body, { emailConsent: false, friendMessages: false, practiceReminders: false });
  assert.equal(await canEmail(env, user.id, 'friendMessages'), false);
});

test('signed-out requests are refused', async () => {
  const res = await call(fakeEnv(), undefined, 'GET');
  assert.equal(res.status, 401);
});

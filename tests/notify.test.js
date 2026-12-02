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

// --- Friend message digests ------------------------------------------------------------------
import { sendFriendMessageEmails, MESSAGE_WAIT, AWAY_AFTER, DIGEST_COOLDOWN } from '../src/notify.js';

const H = 60 * 60_000;
const T = 100 * H; // when Ben's first message was written

// Ada (who allowed emails about friends' messages) and Ben, friends; Ben has written to Ada.
async function pair({ allow = true } = {}) {
  const env = fakeEnv({ APP_URL: 'https://parlons.test' });
  const ada = await signedIn(env);
  await env.DB.prepare('UPDATE users SET email_verified = 1').run();
  const adaId = (await env.DB.prepare("SELECT id FROM users WHERE email = 'ada@example.com'").first()).id;
  await env.DB.prepare("INSERT INTO users (id, email, pw_hash, created_at, email_verified) VALUES ('ben', 'ben@example.com', 'x', 0, 1)").run();
  await env.DB.prepare("INSERT INTO profiles (user_id, display_name) VALUES ('ben', 'Ben')").run();
  const [a, b] = [adaId, 'ben'].sort();
  await env.DB.prepare('INSERT INTO friendships (id, user_a, user_b, created_at) VALUES (?, ?, ?, 0)').bind('room1', a, b).run();
  await env.DB.prepare("INSERT INTO messages (id, room_id, sender, kind, text, created_at, updated_at) VALUES ('m1', 'room1', 'ben', 'text', 'secret words', 100*3600000, 100*3600000)").run();
  if (allow) await call(env, ada, 'PATCH', { emailConsent: true, friendMessages: true });
  // Ada was last in the app long ago.
  await env.DB.prepare('UPDATE sessions SET last_seen = 0').run();
  await env.DB.prepare('UPDATE users SET last_login_at = 0').run();
  return { env, adaId, ada };
}

test('a digest goes to someone who allowed it, without the message text', async () => {
  const { env } = await pair();
  const before = env.EMAIL.sent.length;
  const stats = await sendFriendMessageEmails(env, T + MESSAGE_WAIT + 1);
  assert.equal(stats.sent, 1);
  const mail = env.EMAIL.sent.at(-1);
  assert.equal(env.EMAIL.sent.length, before + 1);
  assert.equal(mail.to, 'ada@example.com');
  assert.match(mail.text, /1 new message from Ben/);
  assert.doesNotMatch(mail.text + mail.html, /secret words/);
  assert.match(mail.text, /parlons\.test\/#\/settings/);
});

test('no digest without permission, while they are in the app, too soon, or twice', async () => {
  const { env: noConsent } = await pair({ allow: false });
  assert.equal((await sendFriendMessageEmails(noConsent, T + H * 5)).sent, 0);

  const { env, adaId } = await pair();
  assert.equal((await sendFriendMessageEmails(env, T + MESSAGE_WAIT - 1)).sent, 0, 'message too fresh');
  await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(T + H * 3, adaId).run();
  assert.equal((await sendFriendMessageEmails(env, T + H * 3 + AWAY_AFTER - 1)).sent, 0, 'still in the app');
  assert.equal((await sendFriendMessageEmails(env, T + H * 3 + AWAY_AFTER + 1)).sent, 1);
  assert.equal((await sendFriendMessageEmails(env, T + H * 3 + AWAY_AFTER + 2)).sent, 0, 'same messages: never twice');
  await env.DB.prepare("INSERT INTO messages (id, room_id, sender, kind, text, created_at, updated_at) VALUES ('m2', 'room1', 'ben', 'text', 'again', ?, ?)").bind(T + H * 3 + AWAY_AFTER + 10, T + H * 3 + AWAY_AFTER + 10).run();
  assert.equal((await sendFriendMessageEmails(env, T + H * 3 + AWAY_AFTER + 3 + DIGEST_COOLDOWN)).sent, 1, 'new messages after the cooldown');
});

test('messages they already read, or switching the kind off, send nothing', async () => {
  const { env, ada } = await pair();
  await env.DB.prepare('UPDATE friendships SET a_read_at = 360000000+3600000, b_read_at = 360000000+3600000').run();
  assert.equal((await sendFriendMessageEmails(env, T + H * 5)).sent, 0);
  await env.DB.prepare('UPDATE friendships SET a_read_at = 0, b_read_at = 0').run();
  await call(env, ada, 'PATCH', { friendMessages: false });
  assert.equal((await sendFriendMessageEmails(env, T + H * 5)).sent, 0);
});

// --- Practice reminders ----------------------------------------------------------------------
import { sendPracticeReminderEmails, REMINDER_COOLDOWN, GIVE_UP_AFTER } from '../src/notify.js';
import { practiceReminderMessage } from '../src/mail.js';

const NOON = Date.UTC(2026, 5, 10, 12, 0); // a daytime hour (UTC)

async function learner({ allow = true, awayHours = 30 } = {}) {
  const env = fakeEnv({ APP_URL: 'https://parlons.test' });
  const ada = await signedIn(env);
  await env.DB.prepare('UPDATE users SET email_verified = 1').run();
  const id = (await env.DB.prepare('SELECT id FROM users').first()).id;
  if (allow) await call(env, ada, 'PATCH', { emailConsent: true, practiceReminders: true });
  await env.DB.prepare('UPDATE sessions SET last_seen = ?').bind(NOON - awayHours * H).run();
  await env.DB.prepare('UPDATE users SET last_login_at = ?').bind(NOON - awayHours * H).run();
  return { env, id, ada };
}

test('a reminder goes to someone away for a day who allowed it', async () => {
  const { env } = await learner();
  assert.equal((await sendPracticeReminderEmails(env, NOON)).sent, 1);
  const mail = env.EMAIL.sent.at(-1);
  assert.equal(mail.to, 'ada@example.com');
  assert.match(mail.text, /allowed practice reminders/);
  assert.match(mail.text, /parlons\.test\/#\/settings/);
});

test('no reminder without permission, the kind off, in the app, at night, too soon or once lapsed', async () => {
  assert.equal((await sendPracticeReminderEmails((await learner({ allow: false })).env, NOON)).sent, 0);

  const { env, ada } = await learner();
  assert.equal((await sendPracticeReminderEmails(env, Date.UTC(2026, 5, 10, 3, 0))).sent, 0, 'night');
  assert.equal((await sendPracticeReminderEmails(env, NOON)).sent, 1);
  assert.equal((await sendPracticeReminderEmails(env, NOON + H)).sent, 0, 'cooldown');
  assert.equal((await sendPracticeReminderEmails(env, NOON + REMINDER_COOLDOWN + 1)).sent, 1, 'after the cooldown');
  await call(env, ada, 'PATCH', { practiceReminders: false });
  assert.equal((await sendPracticeReminderEmails(env, NOON + 2 * REMINDER_COOLDOWN)).sent, 0, 'switched off');

  assert.equal((await sendPracticeReminderEmails((await learner({ awayHours: 20 })).env, NOON)).sent, 0, 'was in the app today');
  assert.equal((await sendPracticeReminderEmails((await learner({ awayHours: GIVE_UP_AFTER / H + 5 })).env, NOON)).sent, 0, 'lapsed');
});

test('the streak is mentioned only while it is alive', async () => {
  const { env, id } = await learner();
  await env.DB.prepare("INSERT INTO progress_summary (user_id, as_of, last_day, run, updated_at) VALUES (?, '2026-06-09', '2026-06-09', 6, 0)").bind(id).run();
  await sendPracticeReminderEmails(env, NOON);
  assert.match(env.EMAIL.sent.at(-1).subject, /6-day streak/);

  const { env: env2, id: id2 } = await learner();
  await env2.DB.prepare("INSERT INTO progress_summary (user_id, as_of, last_day, run, updated_at) VALUES (?, '2026-06-01', '2026-06-01', 6, 0)").bind(id2).run();
  await sendPracticeReminderEmails(env2, NOON);
  assert.doesNotMatch(env2.EMAIL.sent.at(-1).subject, /streak/);
  assert.match(practiceReminderMessage(1, 'x', 'y').subject, /French/);
});

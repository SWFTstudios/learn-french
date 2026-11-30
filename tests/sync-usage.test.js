import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeState, sanitizeState, summarize, canon } from '../public/js/merge.js';
import { pushState, pullState } from '../src/sync.js';
import { costMicros, recordUsage, dayTotals, utcDay } from '../src/usage.js';
import { gateAi } from '../src/gate.js';
import { handleAuth } from '../src/auth.js';
import { fakeEnv, req } from './support/fake-cloudflare.js';

const card = (last, reps = 1) => ({ id: 'c', due: 0, interval: 1, ease: 2.5, reps, lapses: 0, last });

test('merge: cards keep the furthest progress, XP keeps the higher day, nothing is lost', () => {
  const phone = { cards: { a: card(200, 3), b: card(100) }, days: { '2026-12-01': 40, '2026-12-02': 10 }, vocab: { bonjour: [3, 50, 10, 'u'] } };
  const laptop = { cards: { a: card(150, 2), c: card(300) }, days: { '2026-12-01': 25, '2026-12-03': 5 }, vocab: { bonjour: [5, 40, 12, 'u'], salut: [1, 9, 9, 'i'] } };
  const m = mergeState(phone, laptop);
  assert.equal(m.cards.a.last, 200, 'the later review wins');
  assert.deepEqual(Object.keys(m.cards).sort(), ['a', 'b', 'c']);
  assert.deepEqual(m.days, { '2026-12-01': 40, '2026-12-02': 10, '2026-12-03': 5 });
  assert.deepEqual(m.vocab.bonjour, [5, 50, 10, 'u']);
  assert.ok(m.vocab.salut);
  // Merging is repeatable and order-independent, so a device can sync as often as it likes.
  assert.equal(canon(mergeState(m, phone)), canon(m));
  assert.equal(canon(mergeState(phone, laptop)), canon(mergeState(laptop, phone)));
});

test('merge: notebook unions, deletions stick, conversations and placements are kept', () => {
  const a = { notebook: [{ id: 'n1', fr: 'un', created: 1 }, { id: 'n2', fr: 'deux', created: 2 }], removed: {} };
  const b = { notebook: [{ id: 'n1', fr: 'un', created: 1 }, { id: 'n3', fr: 'trois', created: 3 }], removed: { n2: 99 }, conversations: [{ id: 'x', endedAt: 5 }], placements: [{ id: 'p', at: 7 }] };
  const m = mergeState(a, b);
  assert.deepEqual(m.notebook.map((n) => n.id), ['n3', 'n1'], 'n2 was deleted on purpose');
  assert.equal(m.conversations.length, 1);
  assert.equal(m.placements.length, 1);
});

test('merge: the newest settings win, device-only keys are kept, the access code never syncs', () => {
  const local = { settings: { level: 'B1', settingsAt: 5, accessCode: 'secret', voice: 'Amélie' } };
  const remote = { settings: { level: 'C1', settingsAt: 9, theme: 'dark' } };
  const m = mergeState(local, remote);
  assert.equal(m.settings.level, 'C1');
  assert.equal(m.settings.theme, 'dark');
  assert.equal(m.settings.accessCode, 'secret', 'stays on the device');
  assert.equal(sanitizeState(local).settings.accessCode, undefined, 'but is never uploaded');
  assert.equal(sanitizeState(local).settings.voice, undefined);
});

test('sanitize: junk, prototype tricks and oversized input are dropped', () => {
  const evil = JSON.parse('{"cards":{"__proto__":{"x":1},"ok":{"last":1}},"notebook":"nope","unknown":1,"vocab":{"constructor":[1],"fine":[1,2,3,"u",9],"longword":"x"}}');
  const s = sanitizeState(evil);
  assert.deepEqual(Object.keys(s.cards), ['ok']);
  assert.deepEqual(s.notebook, []);
  assert.equal(s.unknown, undefined);
  assert.deepEqual(Object.keys(s.vocab), ['fine']);
  assert.equal(s.vocab.fine.length, 4);
  assert.equal({}.x, undefined, 'Object.prototype was not polluted');
});

test('sync: a second device receives what the first saved, and both end up with everything', async () => {
  const env = fakeEnv();
  const now = Date.UTC(2026, 11, 1);
  env.DB.raw.prepare("INSERT INTO users (id, email, pw_hash, created_at) VALUES ('u1', 'a@b.co', 'x', 1)").run();
  env.DB.raw.prepare("INSERT INTO profiles (user_id) VALUES ('u1')").run();

  const phone = { cards: { a: card(100) }, days: { '2026-12-01': 30 }, vocab: { merci: [2, 5, 5, 'u'] }, settings: { level: 'B2', nativeLanguage: 'Lingala' } };
  const first = await pushState(env, 'u1', phone, now);
  assert.equal(first.rev, 1);
  assert.equal(first.changed, false, 'the phone already has everything');

  const laptop = { cards: { z: card(500) }, days: { '2026-12-02': 12 } };
  const second = await pushState(env, 'u1', laptop, now + 1000);
  assert.equal(second.rev, 2);
  assert.equal(second.changed, true, 'the laptop is missing the phone’s progress');
  assert.ok(second.state.cards.a && second.state.cards.z);
  assert.equal(second.state.days['2026-12-01'], 30);

  const again = await pushState(env, 'u1', second.state, now + 2000);
  assert.equal(again.rev, 2, 'syncing with nothing new writes nothing');
  assert.equal(again.changed, false);

  const profile = env.DB.raw.prepare('SELECT * FROM profiles WHERE user_id = ?').get('u1');
  assert.equal(profile.xp_total, 42);
  assert.equal(profile.cards_learned, 2);
  assert.equal(profile.vocab_size, 1);
  assert.equal(profile.native_language, 'Lingala');
  assert.equal(profile.state_rev, 2);
  assert.equal((await pullState(env, 'u1')).state.vocab.merci[0], 2);
});

test('sync: two devices writing at the same moment cannot overwrite each other', async () => {
  const env = fakeEnv();
  env.DB.raw.prepare("INSERT INTO users (id, email, pw_hash, created_at) VALUES ('u1', 'a@b.co', 'x', 1)").run();
  await pushState(env, 'u1', { days: { '2026-12-01': 1 } }, 1000);
  // Both devices read the same version, then both try to write: the second write must retry and merge.
  const results = await Promise.all([pushState(env, 'u1', { days: { '2026-12-02': 2 } }, 2000), pushState(env, 'u1', { days: { '2026-12-03': 3 } }, 2000)]);
  assert.ok(results.every((r) => r.rev >= 2));
  const final = (await pullState(env, 'u1')).state;
  assert.deepEqual(Object.keys(final.days).sort(), ['2026-12-01', '2026-12-02', '2026-12-03']);
});

test('sync: a dated snapshot is kept once a day, and only the last 14', async () => {
  const env = fakeEnv();
  env.DB.raw.prepare("INSERT INTO users (id, email, pw_hash, created_at) VALUES ('u1', 'a@b.co', 'x', 1)").run();
  env.DB.raw.prepare("INSERT INTO profiles (user_id) VALUES ('u1')").run();
  for (let d = 0; d < 20; d++) await pushState(env, 'u1', { days: { [`2026-12-${String(d + 1).padStart(2, '0')}`]: d + 1 } }, Date.UTC(2026, 11, 1 + d));
  await pushState(env, 'u1', { days: { '2026-12-20': 99 } }, Date.UTC(2026, 11, 20, 18)); // same day again
  const snaps = [...env.PROGRESS.store.keys()].filter((k) => k.includes('/snapshots/'));
  assert.equal(snaps.length, 14);
  assert.ok(snaps.includes('users/u1/snapshots/2026-12-20.json'));
  assert.ok(!snaps.includes('users/u1/snapshots/2026-12-01.json'));
});

test('summary: totals used for the profile row', () => {
  const s = summarize({ days: { a: 10, b: 5 }, cards: { x: { last: 1 }, y: { last: null } }, vocab: { a: [1], b: [1] }, settings: { level: 'B1' } });
  assert.deepEqual(s, { level: 'B1', nativeLanguage: null, xpTotal: 15, cardsLearned: 1, vocabSize: 2 });
});

test('cost: tokens are priced per model, cache reads are cheap, unknown models are billed at the top rate', () => {
  const usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 8000, cache_creation_input_tokens: 0 };
  // Sonnet 5.5: 1000×$2 + 200×$10 + 8000×$0.10 per million = 0.002 + 0.002 + 0.0008 dollars
  assert.equal(costMicros('claude-sonnet-5-5', usage), 4800);
  assert.equal(costMicros('claude-opus-5-5', usage), 4000 + 4000 + 1600);
  assert.ok(costMicros('claude-mystery-9', usage) >= costMicros('claude-opus-5-5', usage));
  assert.equal(costMicros('claude-sonnet-5-5', {}), 0);
});

test('usage: calls are recorded per user and day; prepaid credit is drawn down with a markup', async () => {
  const env = fakeEnv({ CREDIT_MARKUP: '2' });
  env.DB.raw.prepare("INSERT INTO users (id, email, pw_hash, created_at, credit_micros) VALUES ('u1', 'a@b.co', 'x', 1, 100000)").run();
  const now = Date.UTC(2026, 11, 1, 10);
  const calls = [{ model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 200 } }];
  const cost = await recordUsage(env, { userId: 'u1', route: '/api/chat', calls, chargeCredit: true, now });
  assert.equal(cost, 4000);
  assert.deepEqual(await dayTotals(env, utcDay(now), 'u1'), { calls: 1, costMicros: 4000 });
  assert.equal(env.DB.raw.prepare("SELECT credit_micros FROM users WHERE id = 'u1'").get().credit_micros, 100000 - 8000);
  await recordUsage(env, { userId: 'u1', route: '/api/chat', calls, chargeCredit: false, now });
  assert.equal(env.DB.raw.prepare("SELECT credit_micros FROM users WHERE id = 'u1'").get().credit_micros, 92000, 'trial and plan calls are recorded but not charged');
  assert.equal(await recordUsage(env, { userId: 'u1', route: '/x', calls: [] }), 0);
});

test('gate: the trial has a daily cap and the whole app has a daily spending limit', async () => {
  const env = fakeEnv({ TRIAL_DAILY_AI_CALLS: '3', DAILY_BUDGET_USD: '0.01' });
  const now = Date.UTC(2026, 11, 1, 10);
  const url = new URL('https://parlons.test/');
  await handleAuth(env, req('/api/auth/signup', { body: { email: 'a@b.co', password: 'correct horse battery' } }), url, 'signup', now);
  await handleAuth(env, req('/api/auth/verify', { body: { email: 'a@b.co', code: env.EMAIL.lastCode() } }), url, 'verify', now);
  const user = env.DB.raw.prepare('SELECT * FROM users').get();

  const cheap = [{ model: 'claude-sonnet-5-5', usage: { input_tokens: 100, output_tokens: 10 } }]; // $0.0003
  for (let i = 0; i < 3; i++) {
    await gateAi(env, user, now);
    await recordUsage(env, { userId: user.id, route: '/api/chat', calls: cheap, now });
  }
  const capped = await gateAi(env, user, now).catch((e) => e);
  assert.deepEqual([capped.status, capped.message, capped.extra.limit], [429, 'daily-limit', 3]);
  await gateAi(env, user, now + 24 * 3600 * 1000); // a new day starts clean

  const paid = { ...user, plan: 'pro' };
  await gateAi(env, paid, now); // paid learners aren't held to the trial cap
  await recordUsage(env, { userId: user.id, route: '/api/chat', calls: [{ model: 'claude-opus-5-5', usage: { output_tokens: 1000 } }], now });
  const broke = await gateAi(env, paid, now).catch((e) => e);
  assert.deepEqual([broke.status, broke.message], [503, 'budget']);
});

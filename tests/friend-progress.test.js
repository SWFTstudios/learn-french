// Friend progress: the summary worked out when a learner syncs, how a friend sees it, and the
// friends endpoints returning it only for friends who share. Plus the Chat page's default half.

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { handleAuth } from '../src/auth.js';
import { summarizeProgress, presentProgress, clientDay, levelOf, knownWords, addDays } from '../public/js/friend-progress.js';
import { pickHalf, normalizeHalf, conversationList, unseenActivity } from '../public/js/chat-tabs.js';
import { sanitizeState } from '../public/js/merge.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const days = (...list) => Object.fromEntries(list.map((d) => (Array.isArray(d) ? d : [d, 10])));

test('summary: streak (today not done yet keeps it), best streak, week and level', () => {
  const s = {
    days: days('2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-28', '2026-11-29', ['2026-11-30', 25], ['2026-11-26', 0], '2026-12-05'),
    placements: [{ at: 1, report: { level: 'B1' } }, { at: 5, report: { level: 'B2' } }, { at: 9 }],
    settings: { level: 'A2' },
  };
  const p = summarizeProgress(s, '2026-12-01');
  assert.equal(p.share, true);
  assert.equal(p.lastDay, '2026-11-30');
  assert.equal(p.run, 3, 'Nov 28–30; today (Dec 1) not done yet does not break it');
  assert.equal(p.best, 4, 'Nov 20–23');
  assert.deepEqual(p.week, [0, 0, 0, 10, 10, 25, 0], 'the 7 days ending today, oldest first; the future is ignored');
  assert.equal(p.level, 'B2', 'the latest placement wins');
  assert.equal(levelOf({ settings: { level: 'C1' } }), 'C1', 'else the chosen level');
  assert.equal(levelOf({ settings: { level: 'Z9' } }), null);

  // Practised today: the streak counts today.
  assert.equal(summarizeProgress({ days: days('2026-11-30', '2026-12-01') }, '2026-12-01').run, 2);
  // Nothing at all.
  const none = summarizeProgress({}, '2026-12-01');
  assert.deepEqual([none.run, none.best, none.lastDay, none.known], [0, 0, null, 0]);
});

test('summary: words known follow the My words levels', () => {
  const s = {
    know: { bonjour: [2, 1, 'use', '', 0], merci: [1, 1, 'look', '', 0], chat: [0, 1, 'miss', '', 0], parler: [2, 1, 'place', '', 0] },
    // Used 3+ times in chat → known; learned in a lesson → getting there; a "known" entry overrides vocab.
    vocab: { aller: [3, 1, 1, 'u'], venir: [5, 1, 1, 'l'], chat: [9, 1, 1, 'u'], faire: [2, 1, 1, 'u'] },
  };
  assert.equal(knownWords(s), 3); // bonjour, parler, aller
  assert.equal(summarizeProgress(s, '2026-12-01').known, 3);
});

test('summary: sharing off keeps only the choice', () => {
  const p = summarizeProgress({ days: days('2026-12-01'), settings: { shareProgress: false, level: 'B1' }, know: { a: [2, 1, 'use', '', 0] } }, '2026-12-01');
  assert.deepEqual(p, { share: false, asOf: '2026-12-01', lastDay: null, run: 0, best: 0, level: null, week: [0, 0, 0, 0, 0, 0, 0], known: 0 });
  assert.equal(presentProgress(p, '2026-12-01'), null);
  // The setting syncs with the other settings.
  assert.equal(sanitizeState({ settings: { shareProgress: false } }).settings.shareProgress, false);
});

test('a friend sees the summary aged to their own day', () => {
  const row = summarizeProgress({ days: days('2026-11-29', '2026-11-30', ['2026-12-01', 30]) }, '2026-12-01');
  const same = presentProgress(row, '2026-12-01');
  assert.deepEqual([same.streak, same.best, same.weekXp, same.today], [3, 3, 50, true]);
  assert.deepEqual(same.week.map((d) => d.on), [false, false, false, false, true, true, true]);

  const tomorrow = presentProgress(row, '2026-12-02');
  assert.deepEqual([tomorrow.streak, tomorrow.today, tomorrow.weekXp], [3, false, 50], 'still alive the next day');
  const later = presentProgress(row, '2026-12-03');
  assert.deepEqual([later.streak, later.best], [0, 3], 'a missed day ends it; the best stays');
  assert.equal(presentProgress(row, '2026-12-09').weekXp, 0, 'the week moves on');
  // A viewer a time zone behind sees the learner's own day.
  assert.equal(presentProgress(row, '2026-11-30').today, true);
  assert.equal(presentProgress(null, '2026-12-01'), null);
});

test('the client day is trusted only within a day of UTC', () => {
  const now = Date.UTC(2026, 11, 1, 23);
  assert.equal(clientDay('2026-12-02', now), '2026-12-02');
  assert.equal(clientDay('2026-11-30', now), '2026-11-30');
  assert.equal(clientDay('2026-12-09', now), '2026-12-01');
  assert.equal(clientDay('2026-02-30', now), '2026-12-01');
  assert.equal(clientDay(undefined, now), '2026-12-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('Chat opens on the half you picked last, else Friends if you have any', () => {
  assert.equal(pickHalf(null, 0), 'ai');
  assert.equal(pickHalf(null, 2), 'messages');
  assert.equal(pickHalf('ai', 2), 'ai');
  assert.equal(pickHalf('activity', 0), 'activity');
  assert.equal(pickHalf('messages', 0), 'messages');
  assert.equal(pickHalf('friends', 0), 'messages', 'the old name still works');
  assert.equal(normalizeHalf('friends'), 'messages');
  assert.equal(normalizeHalf('nonsense'), null);
  assert.equal(pickHalf('nonsense', 0), 'ai');
});

// --- Through the Worker -------------------------------------------------------------------------

const URL_ = new URL('https://parlons.test/');
async function signup(env, email) {
  await handleAuth(env, req('/api/auth/signup', { body: { email, password: 'correct horse battery' } }), URL_, 'signup');
  return cookieFrom(await handleAuth(env, req('/api/auth/verify', { body: { email, code: env.EMAIL.lastCode() } }), URL_, 'verify'));
}
async function call(env, path, { method = 'POST', body, cookie } = {}) {
  const res = await worker.fetch(req(path, { method, body: method === 'GET' ? undefined : body ?? {}, cookie }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}
async function befriend(env, inviter, invitee) {
  const { code } = (await call(env, '/api/friends/code', { cookie: inviter })).body;
  return (await call(env, '/api/friends/accept', { body: { code }, cookie: invitee })).body.room;
}

test('the friends list and a room show progress only for friends who share it', async () => {
  const env = fakeEnv();
  const today = clientDay(undefined, Date.now());
  const [ada, ben, cy, dee] = await Promise.all(['ada', 'ben', 'cy', 'dee'].map((n) => signup(env, `${n}@example.com`)));
  for (const [c, n] of [[ada, 'Ada'], [ben, 'Ben'], [cy, 'Cy'], [dee, 'Dee']]) await call(env, '/api/friends/name', { body: { name: n }, cookie: c });
  const room = await befriend(env, ada, ben);
  await befriend(env, ada, cy);
  await befriend(env, ada, dee);

  // Ben shares (the default), Cy turned sharing off, Dee hasn't synced since the feature shipped.
  const benState = { days: { [addDays(today, -1)]: 20, [today]: 15 }, settings: { level: 'B1', settingsAt: 1 }, notebook: [{ id: 'n1', fr: 'secret', created: 1 }], know: { salut: [2, 1, 'use', '', 0] } };
  assert.equal((await call(env, '/api/sync', { body: { state: benState, today }, cookie: ben })).status, 200);
  await call(env, '/api/sync', { body: { state: { days: { [today]: 40 }, settings: { shareProgress: false, settingsAt: 1 } }, today }, cookie: cy });

  const list = (await call(env, `/api/friends?today=${today}`, { method: 'GET', cookie: ada })).body.friends;
  const by = Object.fromEntries(list.map((f) => [f.name, f.progress]));
  assert.equal(by.Ben.streak, 2);
  assert.equal(by.Ben.level, 'B1');
  assert.equal(by.Ben.weekXp, 35);
  assert.equal(by.Ben.known, 1);
  assert.equal(by.Ben.today, true);
  assert.equal(by.Cy, null, 'not shared');
  assert.equal(by.Dee, null, 'nothing synced yet');
  // Only the numbers: no notebook, no words, no emails.
  const text = JSON.stringify(list);
  assert.ok(!text.includes('secret') && !text.includes('salut') && !text.includes('@'));

  // Opening the conversation shows the same panel numbers.
  const opened = await call(env, `/api/rooms/${room}?today=${today}`, { method: 'GET', cookie: ada });
  assert.equal(opened.body.friend.progress.streak, 2);
  assert.equal(opened.body.friend.progress.week.length, 7);

  // Ben turns sharing off: the next sync hides it straight away.
  await call(env, '/api/sync', { body: { state: { ...benState, settings: { ...benState.settings, shareProgress: false, settingsAt: 2 } }, today }, cookie: ben });
  assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ada })).body.friends.find((f) => f.name === 'Ben').progress, null);
  assert.equal(env.DB.raw.prepare('SELECT known FROM progress_summary WHERE share = 0 AND known > 0').all().length, 0, 'nothing kept while not shared');

  // Someone who isn't a friend never sees it (there's no endpoint for strangers), and deleting
  // an account removes its summary.
  await handleAuth(env, req('/api/auth/delete', { body: { password: 'correct horse battery' }, cookie: cy }), URL_, 'delete');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM progress_summary').get().n, 1);
});

test('one conversation list for friends and groups, most recent first', () => {
  const list = conversationList(
    [{ room: 'f1', name: 'Ada', lastAt: 100, since: 1 }, { room: 'f2', name: 'Ben', lastAt: null, since: 500 }, { room: 'f3', name: 'Cy', lastAt: 50, since: 2 }],
    [{ room: 'g-1', name: 'Club', lastAt: 300, since: 3 }, { room: 'g-2', name: 'Quiet', lastAt: null, since: 4 }],
  );
  assert.deepEqual(list.map((c) => [c.room, c.kind]), [['f2', 'friend'], ['g-1', 'group'], ['f1', 'friend'], ['f3', 'friend'], ['g-2', 'group']], 'a new friend (no messages yet) ranks by when you became friends');
  assert.deepEqual(conversationList(), []);
});

test('activity you haven’t seen: friends’ items newer than your last look, never your own', () => {
  const items = [{ id: 'a', mine: false, at: 300 }, { id: 'b', mine: true, at: 400 }, { id: 'c', mine: false, at: 100 }];
  assert.deepEqual(unseenActivity(items, 200).map((i) => i.id), ['a']);
  assert.deepEqual(unseenActivity(items, 0).map((i) => i.id), ['a', 'c']);
  assert.deepEqual(unseenActivity(null, 0), []);
});

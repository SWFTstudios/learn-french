// The friends' activity feed, word lists friends can browse, words shared in a conversation,
// and group chats: run through the real Worker against the stand-in D1 and R2.

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { handleAuth } from '../src/auth.js';
import { progressEvents, sharedWords, summarizeProgress, addDays } from '../public/js/friend-progress.js';
import { cleanWordShare, cleanGroupName } from '../src/social.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const URL_ = new URL('https://parlons.test/');
const PASSWORD = 'correct horse battery';
const today = '2026-12-02';

async function account(env, email, name) {
  await handleAuth(env, req('/api/auth/signup', { body: { email, password: PASSWORD } }), URL_, 'signup');
  const res = await handleAuth(env, req('/api/auth/verify', { body: { email, code: env.EMAIL.lastCode() } }), URL_, 'verify');
  const cookie = cookieFrom(res);
  await call(env, '/api/friends/name', { body: { name }, cookie });
  return cookie;
}

async function call(env, path, { method = 'POST', body, cookie } = {}) {
  const res = await worker.fetch(req(path, { method, body: method === 'GET' ? undefined : body ?? {}, cookie }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

async function befriend(env, from, to) {
  const { code } = (await call(env, '/api/friends/code', { cookie: from })).body;
  return (await call(env, '/api/friends/accept', { body: { code }, cookie: to })).body.room;
}

const sync = (env, cookie, state) => call(env, '/api/sync', { body: { state, today }, cookie });

test('progress events: XP gained, new words known, a new level, a streak milestone', () => {
  const prev = { share: true, asOf: today, lastDay: today, run: 6, level: 'A2', week: [0, 10, 10, 10, 10, 10, 10], known: 3 };
  const next = { share: true, asOf: today, lastDay: today, run: 7, level: 'B1', week: [0, 10, 10, 10, 10, 10, 35], known: 5 };
  const prevWords = [['salut', 2, '', 1]];
  const nextWords = [['flâner', 2, 'to stroll', 3], ['bouquin', 2, 'book', 2], ['salut', 2, '', 1], ['truc', 1, '', 1]];
  const ev = progressEvents(prev, next, { prevWords, nextWords });
  assert.deepEqual(ev, [
    { kind: 'xp', day: today, xp: 25 },
    { kind: 'words', day: today, n: 2, words: ['flâner', 'bouquin'] },
    { kind: 'level', day: today, level: 'B1' },
    { kind: 'streak', day: today, days: 7 },
  ]);
  // A new day: everything on it is new; days the earlier summary never saw are left out.
  const later = { ...next, asOf: addDays(today, 1), week: [10, 10, 10, 10, 10, 35, 12], run: 8, level: 'B1', known: 5 };
  assert.deepEqual(progressEvents(next, later), [{ kind: 'xp', day: addDays(today, 1), xp: 12 }]);
  // No earlier summary, or sharing off: nothing.
  assert.deepEqual(progressEvents(null, next), []);
  assert.deepEqual(progressEvents({ ...prev, share: false }, next), []);
  assert.deepEqual(progressEvents(prev, { ...next, share: false }), []);
  // Going down a level isn't news.
  assert.deepEqual(progressEvents({ ...prev, level: 'B2', week: next.week, known: 5, run: 7 }, next), []);
});

test('shared words: from My words, newest first, with levels and English', () => {
  const { words, total } = sharedWords({ vocab: { manger: [5, 30, 1, 'u'], chat: [1, 10, 1, 'l'] }, know: { bouquin: [2, 50, 'use', 'book', 0], chat: [0, 40, 'look', 'cat', 0] } });
  assert.equal(total, 3);
  assert.deepEqual(words, [['bouquin', 2, 'book', 50], ['chat', 0, 'cat', 40], ['manger', 2, '', 30]]);
  assert.equal(summarizeProgress({ settings: { shareProgress: false } }, today).share, false);
});

test('word shares and group names are cleaned', () => {
  assert.deepEqual(cleanWordShare({ title: '  Au  café ', words: [{ fr: ' un  crème ', en: 'coffee with milk' }, { fr: 'Un crème' }, { fr: '' }, { fr: 'x'.repeat(81) }, { fr: 'l’addition' }] }), {
    title: 'Au café',
    words: [{ fr: 'un crème', en: 'coffee with milk' }, { fr: 'l’addition' }],
  });
  assert.throws(() => cleanWordShare({ words: [] }), /empty/);
  const many = Array.from({ length: 250 }, (_, i) => ({ fr: `un mot numéro ${i}`, en: `a word, number ${i}, with a meaning` }));
  assert.equal(cleanWordShare({ words: many }).words.length, 200, 'a shared list holds up to 200 words');
  assert.equal(cleanGroupName('  Les  amis '), 'Les amis');
  for (const bad of ['', 'x'.repeat(41), 'see www.site', '<b>']) assert.throws(() => cleanGroupName(bad), /bad-group-name/);
});

test('friends see each other’s activity and words; strangers and non-sharers don’t', async () => {
  const env = fakeEnv();
  const ada = await account(env, 'ada@example.com', 'Ada');
  const ben = await account(env, 'ben@example.com', 'Ben');
  const cy = await account(env, 'cy@example.com', 'Cy'); // not a friend
  const room = await befriend(env, ada, ben);

  // The first sync sets the baseline; the next one shows what changed.
  const base = { days: { [today]: 10 }, settings: { level: 'A2', settingsAt: 1 }, know: { salut: [2, 1, 'use', '', 0] } };
  await sync(env, ada, base);
  await sync(env, cy, { days: { [today]: 10 } });
  await sync(env, cy, { days: { [today]: 99 } });
  assert.equal((await call(env, `/api/feed?today=${today}`, { method: 'GET', cookie: ada })).body.items.length, 0);

  await sync(env, ada, { ...base, days: { [today]: 45 }, know: { ...base.know, flâner: [2, 5, 'use', 'to stroll', 0], bouquin: [1, 4, 'look', 'book', 0] } });
  await sync(env, ada, { ...base, days: { [today]: 60 }, know: { ...base.know, flâner: [2, 5, 'use', 'to stroll', 0], bouquin: [1, 4, 'look', 'book', 0] } });

  const benFeed = (await call(env, `/api/feed?today=${today}`, { method: 'GET', cookie: ben })).body.items;
  const xp = benFeed.find((i) => i.kind === 'xp');
  assert.equal(xp.name, 'Ada');
  assert.equal(xp.xp, 50, 'two syncs close together add up to one item');
  assert.equal(xp.room, room);
  const words = benFeed.find((i) => i.kind === 'words');
  assert.deepEqual([words.n, words.words], [1, ['flâner']]);
  assert.equal(benFeed.filter((i) => i.name === 'Cy').length, 0, 'not a friend');
  const adaFeed = (await call(env, `/api/feed?today=${today}`, { method: 'GET', cookie: ada })).body.items;
  assert.ok(adaFeed.every((i) => i.mine && i.name === 'You'));

  // Cheers: friends only, and Ada sees who cheered.
  assert.equal((await call(env, '/api/feed/cheer', { body: { id: xp.id }, cookie: cy })).status, 404);
  assert.equal((await call(env, '/api/feed/cheer', { body: { id: xp.id }, cookie: ben })).body.cheers, 1);
  const mine = (await call(env, `/api/feed?today=${today}`, { method: 'GET', cookie: ada })).body.items.find((i) => i.id === xp.id);
  assert.deepEqual([mine.cheers, mine.cheeredBy], [1, ['Ben']]);
  assert.equal((await call(env, '/api/feed/cheer', { body: { id: xp.id, on: false }, cookie: ben })).body.cheers, 0);

  // One friend's activity, and their words.
  assert.ok((await call(env, `/api/feed?room=${room}`, { method: 'GET', cookie: ben })).body.items.length >= 2);
  const list = (await call(env, `/api/rooms/${room}/words`, { method: 'GET', cookie: ben })).body;
  assert.equal(list.name, 'Ada');
  assert.deepEqual(list.words.map((w) => w.w).sort(), ['bouquin', 'flâner', 'salut']);
  assert.equal(list.words.find((w) => w.w === 'flâner').en, 'to stroll');
  assert.equal((await call(env, `/api/rooms/${room}/words`, { method: 'GET', cookie: cy })).status, 404, 'not their room');
  const friends = (await call(env, '/api/friends', { method: 'GET', cookie: ben })).body.friends;
  assert.equal(friends[0].sharesWords, true);

  // Words off: the list goes, and new-word items stop naming words.
  await sync(env, ada, { ...base, days: { [today]: 60 }, settings: { level: 'A2', shareWords: false, settingsAt: 2 } });
  assert.equal((await call(env, `/api/rooms/${room}/words`, { method: 'GET', cookie: ben })).body.words, null);
  assert.deepEqual((await call(env, `/api/feed`, { method: 'GET', cookie: ben })).body.items.find((i) => i.kind === 'words').words, []);

  // Progress sharing off: the feed is deleted.
  await sync(env, ada, { ...base, days: { [today]: 60 }, settings: { level: 'A2', shareProgress: false, settingsAt: 3 } });
  assert.equal((await call(env, `/api/feed`, { method: 'GET', cookie: ben })).body.items.length, 0);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM activity a JOIN profiles p ON p.user_id = a.user_id WHERE p.display_name = 'Ada'").get().n, 0);
});

test('friends share a list of words in a conversation', async () => {
  const env = fakeEnv();
  const ada = await account(env, 'ada@example.com', 'Ada');
  const ben = await account(env, 'ben@example.com', 'Ben');
  const room = await befriend(env, ada, ben);
  const sent = await call(env, `/api/rooms/${room}/messages`, { body: { kind: 'words', title: 'Au café', words: [{ fr: 'un crème', en: 'coffee with milk' }, { fr: 'l’addition', en: 'the bill' }] }, cookie: ada });
  assert.equal(sent.status, 200);
  assert.equal(sent.body.message.kind, 'words');
  assert.equal(sent.body.message.title, 'Au café');
  const got = (await call(env, `/api/rooms/${room}`, { method: 'GET', cookie: ben })).body.messages[0];
  assert.deepEqual(got.words, [{ fr: 'un crème', en: 'coffee with milk' }, { fr: 'l’addition', en: 'the bill' }]);
  assert.equal(got.mine, false);
  const list = (await call(env, '/api/friends', { method: 'GET', cookie: ben })).body.friends;
  assert.equal(list[0].lastText, 'Shared 2 words');
  assert.equal((await call(env, `/api/rooms/${room}/messages`, { body: { kind: 'words', words: [] }, cookie: ada })).body.error, 'empty');
  // A bulk share from My words: 200 words with their meanings fit in one message.
  const bulk = Array.from({ length: 200 }, (_, i) => ({ fr: `l’expression numéro ${i}`, en: `the expression number ${i}, meaning something` }));
  const big = await call(env, `/api/rooms/${room}/messages`, { body: { kind: 'words', title: 'Tout', words: bulk }, cookie: ada });
  assert.equal(big.status, 200);
  assert.equal(big.body.message.words.length, 200);
});

test('group chats: only your friends, members only, rename, add, leave', async () => {
  const env = fakeEnv();
  const ada = await account(env, 'ada@example.com', 'Ada');
  const ben = await account(env, 'ben@example.com', 'Ben');
  const cy = await account(env, 'cy@example.com', 'Cy');
  const dee = await account(env, 'dee@example.com', 'Dee');
  const ab = await befriend(env, ada, ben);
  const ac = await befriend(env, ada, cy);
  const bd = await befriend(env, ben, dee);

  // Someone else's room id doesn't let you add their friend.
  assert.equal((await call(env, '/api/groups', { body: { name: 'Club', members: [bd] }, cookie: ada })).body.error, 'group-needs-friends');
  const made = await call(env, '/api/groups', { body: { name: 'Club de français', members: [ab, ac, bd] }, cookie: ada });
  assert.equal(made.status, 200);
  const g = made.body.room;
  assert.match(g, /^g-/);

  const benView = (await call(env, '/api/friends', { method: 'GET', cookie: ben })).body;
  assert.deepEqual(benView.groups.map((x) => [x.name, x.members.sort()]), [['Club de français', ['Ada', 'Cy']]]);
  assert.equal((await call(env, `/api/rooms/${g}`, { method: 'GET', cookie: dee })).status, 404, 'not a member');

  await call(env, `/api/rooms/${g}/messages`, { body: { text: 'Salut tout le monde !' }, cookie: ben });
  const cyView = await call(env, `/api/friends`, { method: 'GET', cookie: cy });
  assert.equal(cyView.body.groups[0].unread, 1);
  assert.equal(cyView.body.groups[0].lastBy, 'Ben');
  assert.equal(cyView.body.unread, 1);
  const opened = (await call(env, `/api/rooms/${g}?read=1`, { method: 'GET', cookie: cy })).body;
  const msg = opened.messages.find((m) => m.kind === 'text');
  assert.equal(msg.by, 'Ben');
  assert.ok(msg.coach === null || msg.coach.xp === undefined, 'others never see your XP');
  assert.equal(opened.group.members.length, 3);
  assert.equal(opened.group.owner, false);
  assert.equal(opened.messages[0].kind, 'event');
  assert.equal((await call(env, `/api/rooms/${g}/words`, { method: 'GET', cookie: cy })).status, 404, 'group members don’t see each other’s words');

  // Ben adds his friend Dee; renames; Ada (who made it) leaves and Ben looks after it.
  assert.deepEqual((await call(env, `/api/rooms/${g}/add`, { body: { members: [bd] }, cookie: ben })).body.added, ['Dee']);
  assert.equal((await call(env, `/api/rooms/${g}/add`, { body: { members: [bd] }, cookie: ben })).status, 400);
  assert.equal((await call(env, `/api/rooms/${g}/rename`, { body: { name: 'Les bavards' }, cookie: dee })).body.name, 'Les bavards');
  await call(env, `/api/rooms/${g}/leave`, { cookie: ada });
  assert.equal((await call(env, `/api/rooms/${g}`, { method: 'GET', cookie: ada })).status, 404);
  const after = (await call(env, `/api/rooms/${g}`, { method: 'GET', cookie: ben })).body;
  assert.equal(after.group.name, 'Les bavards');
  const cyAfter = (await call(env, `/api/rooms/${g}`, { method: 'GET', cookie: cy })).body;
  assert.equal(after.group.owner !== cyAfter.group.owner, true, 'one of those who were there from the start looks after it now');
  assert.deepEqual(after.messages.filter((m) => m.kind === 'event').map((m) => m.text), ['Ada started the group “Club de français”', 'Ben added Dee', 'Dee renamed the group “Les bavards”', 'Ada left the group']);
  assert.equal((await call(env, `/api/rooms/${g}/remove`, { cookie: ben })).status, 404, 'groups are left, not removed');

  // Deleting an account takes its group messages and membership; the last one out deletes the group.
  await handleAuth(env, req('/api/auth/delete', { body: { password: PASSWORD }, cookie: dee }), URL_, 'delete');
  await call(env, `/api/rooms/${g}/leave`, { cookie: cy });
  await call(env, `/api/rooms/${g}/leave`, { cookie: ben });
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM chat_groups').get().n, 0);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM group_messages').get().n, 0);
});

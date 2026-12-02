// The code is deployed when it is merged, but migrations are applied by hand. These tests run the
// Worker against a database that has NOT had migration 0006 (profiles and tips): friends and
// conversations must carry on working, what needs the new columns must say so, and everything must
// come back by itself once the migration is applied.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fakeD1, fakeEnv as baseEnv } from './support/fake-cloudflare.js';
import { call, raw, friends, fakeClaude, coachAnswer } from './support/social-helpers.js';
import { schemaReady, SCHEMA_RECHECK_MS } from '../src/social.js';

const MIGRATION_6 = fileURLToPath(new URL('../migrations/0006_profiles_and_tips.sql', import.meta.url));
const oldEnv = (extra = {}) => baseEnv({ DB: fakeD1({ upTo: 5 }), ...extra });
const send = async (env, room, cookie, text) => (await call(env, `/api/rooms/${room}/messages`, { body: { text }, cookie })).body.message;

test('before migration 0006 the friends list and conversations still work, and the app is told an update is pending', async () => {
  const { env, ada, ben, room } = await friends(oldEnv());
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('profiles') WHERE name = 'username'").get().n, 0, 'really the old schema');

  const list = await call(env, '/api/friends', { method: 'GET', cookie: ada });
  assert.equal(list.status, 200);
  assert.equal(list.body.needsUpdate, true);
  assert.deepEqual(list.body.me, { name: 'Ada', username: null, photo: null, shareTips: true });
  assert.deepEqual(list.body.friends.map((f) => [f.name, f.username, f.photo]), [['Ben', null, null]]);

  // Messages: send, poll, unread, read receipts, as before.
  const m = await send(env, room, ada, 'Salut Ben ! Ça te dirait de prendre un café samedi ?');
  assert.equal(m.mine, true);
  assert.ok(m.coach.xp > 0);
  const opened = await call(env, `/api/rooms/${room}?read=1`, { method: 'GET', cookie: ben });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.needsUpdate, true);
  assert.equal(opened.body.friend.name, 'Ada');
  assert.deepEqual([opened.body.friend.username, opened.body.friend.photo], [null, null]);
  assert.deepEqual(opened.body.messages.map((x) => x.text), ['Salut Ben ! Ça te dirait de prendre un café samedi ?']);
  assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ben })).body.unread, 0);

  // Groups too.
  const group = await call(env, '/api/groups', { body: { name: 'Club', members: [room] }, cookie: ada });
  assert.equal(group.status, 200);
  await send(env, group.body.room, ada, 'Bonjour tout le monde');
  assert.equal((await call(env, `/api/rooms/${group.body.room}`, { method: 'GET', cookie: ben })).body.messages.length, 2);
});

test('before the migration: the name still saves, the new things say "update-pending" instead of failing', async () => {
  const { env, ada, ben, room } = await friends(oldEnv());
  const m = await send(env, room, ada, 'Bon, je faut que j’y aille');
  const code = async (res) => [res.status, res.body.error];

  assert.equal((await call(env, '/api/friends/profile', { body: { name: 'Ada L' }, cookie: ada })).status, 200, 'the display name has always worked');
  assert.deepEqual(await code(await call(env, '/api/friends/profile', { body: { username: 'ada_l' }, cookie: ada })), [503, 'update-pending']);
  assert.deepEqual(await code(await call(env, '/api/friends/profile', { body: { shareTips: false }, cookie: ada })), [503, 'update-pending']);
  assert.deepEqual(await code(await call(env, `/api/rooms/${room}/edit`, { body: { message: m.id, text: 'Bon, il faut que j’y aille' }, cookie: ada })), [503, 'update-pending']);
  const upload = await raw(env, '/api/friends/avatar', { method: 'POST', body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), cookie: ada, type: 'image/jpeg' });
  assert.equal(upload.status, 503);
  assert.equal((await upload.json()).error, 'update-pending');
  assert.equal((await raw(env, '/api/friends/avatar', { cookie: ada })).status, 404);
  assert.equal((await raw(env, `/api/rooms/${room}/avatar`, { cookie: ben })).status, 404);
  assert.equal(env.DB.raw.prepare('SELECT text FROM messages').get().text, 'Bon, je faut que j’y aille', 'nothing was half-changed');
});

test('before the migration the coach still works, and tips show (the default is on)', async () => {
  const claude = await fakeClaude(coachAnswer({ verdict: 'fix', natural: 'Il faut que j’y aille.', issues: [{ wrong: 'je faut', fix: 'il faut', why: 'Only “il”.', kind: 'grammar' }] }));
  try {
    const { env, ada, ben, room } = await friends(oldEnv({ ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url }));
    const m = await send(env, room, ada, 'Bon, je faut que j’y aille');
    const coached = await call(env, '/api/rooms/coach', { body: { room, message: m.id }, cookie: ada });
    assert.equal(coached.status, 200);
    assert.equal(coached.body.message.coach.feedback.pct, 67);
    const theirs = (await call(env, `/api/rooms/${room}`, { method: 'GET', cookie: ben })).body.messages[0];
    assert.equal(theirs.coach.feedback.pct, 67);
  } finally {
    claude.close();
  }
});

test('once the migration is applied, everything comes back by itself, with the data that was there', async () => {
  const { env, ada, ben, room } = await friends(oldEnv());
  await send(env, room, ada, 'Un message envoyé avant la mise à jour');
  assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ben })).body.needsUpdate, true);
  assert.equal((await call(env, '/api/friends/profile', { body: { username: 'ada_l' }, cookie: ada })).body.error, 'update-pending');

  env.DB.raw.exec(readFileSync(MIGRATION_6, 'utf8')); // `wrangler d1 migrations apply`

  // The "not yet" answer is remembered for a few seconds, then the check is made again.
  assert.equal(await schemaReady(env, Date.now() + SCHEMA_RECHECK_MS + 1), true);
  const list = await call(env, '/api/friends', { method: 'GET', cookie: ben });
  assert.equal(list.body.needsUpdate, undefined);
  assert.equal(list.body.friends.length, 1);
  assert.equal((await call(env, '/api/friends/profile', { body: { username: 'ada_l' }, cookie: ada })).body.me.username, 'ada_l');
  const messages = (await call(env, `/api/rooms/${room}`, { method: 'GET', cookie: ben })).body.messages;
  assert.deepEqual(messages.map((m) => m.text), ['Un message envoyé avant la mise à jour']);
  assert.equal(messages[0].edited, undefined);
  const edited = await call(env, `/api/rooms/${room}/edit`, { body: { message: messages[0].id, text: 'Le message, corrigé' }, cookie: ada });
  assert.equal(edited.body.message.edited.original, 'Un message envoyé avant la mise à jour');
});

test('a current database is never slowed by the check: it is made once, and a pass is remembered for good', async () => {
  const env = baseEnv();
  let checks = 0;
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => (checks += /pragma_table_info/.test(sql) ? 1 : 0, prepare(sql));
  assert.equal(await schemaReady(env), true);
  assert.equal(await schemaReady(env), true);
  assert.equal(await schemaReady(env, Date.now() + 10 * SCHEMA_RECHECK_MS), true);
  assert.equal(checks, 1);

  // An old one is re-checked at most every few seconds, not on every request.
  const old = oldEnv();
  checks = 0;
  const oldPrepare = old.DB.prepare.bind(old.DB);
  old.DB.prepare = (sql) => (checks += /pragma_table_info/.test(sql) ? 1 : 0, oldPrepare(sql));
  const t = Date.now();
  assert.equal(await schemaReady(old, t), false);
  assert.equal(await schemaReady(old, t + 1000), false);
  assert.equal(checks, 1);
  assert.equal(await schemaReady(old, t + SCHEMA_RECHECK_MS + 1), false);
  assert.equal(checks, 2);
});

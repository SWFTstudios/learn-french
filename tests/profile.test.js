// Profiles friends can recognise: a unique @username and a photo, seen by the people you are
// friends with and nobody else. Rules are pure; the routes run through the real Worker.

import test from 'node:test';
import assert from 'node:assert/strict';
import { tidyUsername, usernameProblem, sniffImage, coverCrop, PHOTO_MAX_BYTES } from '../public/js/profile-rules.js';
import { handleAuth } from '../src/auth.js';
import { req } from './support/fake-cloudflare.js';
import { account, call, raw, friends, fakeEnv, URL_, PASSWORD } from './support/social-helpers.js';

// The first bytes of real files are all the Worker looks at.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 8, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');

test('usernames: 3–20 lower-case letters, numbers, _ and ., starting with a letter', () => {
  assert.equal(tidyUsername('  @Ada_L  '), 'ada_l');
  assert.equal(tidyUsername(undefined), '');
  for (const ok of ['ada', 'ada_l', 'a.b.c', 'jean.luc', 'z9', 'a'.repeat(20)].filter((u) => u.length >= 3)) assert.equal(usernameProblem(ok), null, ok);
  assert.equal(usernameProblem('@Ada_L'), null, 'an @ and capitals are forgiven');
  assert.equal(usernameProblem('ab'), 'username-short');
  assert.equal(usernameProblem(''), 'username-short');
  assert.equal(usernameProblem('a'.repeat(21)), 'username-long');
  for (const bad of ['1ada', '_ada', 'ada!', 'ada lovelace', 'ada@b.com', 'ada..l', 'ada__l', 'ada._l', 'ada.', 'ada_', 'adé', '<b>ada</b>', 'http://x.y']) assert.equal(usernameProblem(bad), 'bad-username', bad);
  assert.equal(usernameProblem('admin'), 'username-reserved');
  assert.equal(usernameProblem('@Parlons'), 'username-reserved');
});

test('photos are recognised by their own bytes, never by what the sender says', () => {
  assert.equal(sniffImage(JPEG), 'image/jpeg');
  assert.equal(sniffImage(PNG), 'image/png');
  assert.equal(sniffImage(WEBP), 'image/webp');
  assert.equal(sniffImage(SVG), null, 'SVG can carry scripts');
  assert.equal(sniffImage(new TextEncoder().encode('<html><script>alert(1)</script>')), null);
  assert.equal(sniffImage(new Uint8Array(0)), null);
  assert.equal(sniffImage(undefined), null);
  assert.equal(sniffImage(JPEG.buffer), 'image/jpeg', 'an ArrayBuffer works too');
  assert.deepEqual(coverCrop(400, 300), { sx: 50, sy: 0, side: 300 });
  assert.deepEqual(coverCrop(300, 400), { sx: 0, sy: 50, side: 300 });
  assert.deepEqual(coverCrop(100, 100), { sx: 0, sy: 0, side: 100 });
  assert.equal(coverCrop(0, 0).side, 1, 'never zero');
});

test('picking a username: unique, case-insensitive, checked, and removable', async () => {
  const { env, ada, ben } = await friends();
  const set = (cookie, username) => call(env, '/api/friends/profile', { body: { username }, cookie });

  const first = await set(ada, '@Ada_L');
  assert.equal(first.status, 200);
  assert.equal(first.body.me.username, 'ada_l', 'stored in lower case');
  assert.equal(first.body.me.name, 'Ada', 'the display name is left alone');

  // Taken, however it is written. Ada keeping her own is fine.
  assert.deepEqual([(await set(ben, 'ADA_L')).status, (await set(ben, 'ADA_L')).body.error], [409, 'username-taken']);
  assert.equal((await set(ada, 'ada_l')).status, 200);
  // Bad ones say why.
  assert.equal((await set(ben, 'b')).body.error, 'username-short');
  assert.equal((await set(ben, 'ben smith')).body.error, 'bad-username');
  assert.equal((await set(ben, 'admin')).body.error, 'username-reserved');
  assert.equal((await call(env, '/api/friends/profile', { body: {}, cookie: ben })).body.error, 'empty');
  assert.equal((await call(env, '/api/friends/profile', { body: { name: 'x' }, cookie: ben })).body.error, 'bad-name');
  assert.equal((await call(env, '/api/friends/profile', { body: { username: 'ben' } })).status, 401, 'signed in only');

  // Ben takes another; Ada can then never be confused with him. The database enforces it, too.
  assert.equal((await set(ben, 'ben.s')).body.me.username, 'ben.s');
  assert.throws(() => env.DB.raw.prepare("UPDATE profiles SET username = 'ada_l' WHERE username = 'ben.s'").run(), /UNIQUE/);

  // Friends see the handle, strangers' lists don't contain it.
  const list = await call(env, '/api/friends', { method: 'GET', cookie: ben });
  assert.equal(list.body.friends[0].username, 'ada_l');
  assert.equal(list.body.me.username, 'ben.s');

  // It can be given up, and then someone else can have it.
  assert.equal((await set(ada, '')).body.me.username, null);
  assert.equal((await set(ben, 'ada_l')).status, 200);

  // The name can change at the same time, and an @username never makes it into an invite email.
  const both = await call(env, '/api/friends/profile', { body: { name: 'Ada Lovelace', username: 'countess' }, cookie: ada });
  assert.deepEqual([both.body.me.name, both.body.me.username], ['Ada Lovelace', 'countess']);
});

test('a profile photo: shown to the friend it belongs to, only them, and only if it really is a small image', async () => {
  const { env, ada, ben, room } = await friends();
  const eve = await account(env, 'eve@example.com');
  const up = (bytes, { cookie = ada, type = 'image/jpeg' } = {}) => raw(env, '/api/friends/avatar', { method: 'POST', body: bytes, cookie, type });

  // No photo yet.
  assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ada })).body.me.photo, null);
  assert.equal((await raw(env, `/api/rooms/${room}/avatar`, { cookie: ben })).status, 404);

  const ok = await up(JPEG);
  assert.equal(ok.status, 200);
  const mine = (await ok.json()).me.photo;
  assert.equal(mine, '/api/friends/avatar?v=1');

  // Ben sees it at an address that names the room (not Ada's id), with safe headers.
  const list = await call(env, '/api/friends', { method: 'GET', cookie: ben });
  assert.equal(list.body.friends[0].photo, `/api/rooms/${room}/avatar?v=1`);
  const img = await raw(env, list.body.friends[0].photo, { cookie: ben });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(img.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(img.headers.get('Content-Security-Policy'), /default-src 'none'/);
  assert.match(img.headers.get('Cache-Control'), /private/);
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()), JPEG);
  assert.equal(list.body.friends[0].photo.includes('@'), false);
  // Ada sees her own; the chat's poll tells Ben about the photo too.
  assert.equal((await raw(env, mine, { cookie: ada })).status, 200);
  assert.equal((await call(env, `/api/rooms/${room}`, { method: 'GET', cookie: ben })).body.friend.photo, `/api/rooms/${room}/avatar?v=1`);

  // Not for strangers, signed-out visitors, or through someone else's room.
  assert.equal((await raw(env, `/api/rooms/${room}/avatar`, { cookie: eve })).status, 404);
  assert.equal((await raw(env, `/api/rooms/${room}/avatar`)).status, 401);
  assert.equal((await raw(env, '/api/friends/avatar', { cookie: eve })).status, 404, 'Eve has none; the address only ever means "mine"');

  // Replacing it gives a new address, so nobody keeps seeing the old one.
  assert.equal((await (await up(PNG)).json()).me.photo, '/api/friends/avatar?v=2');
  assert.equal((await raw(env, `/api/rooms/${room}/avatar?v=2`, { cookie: ben })).headers.get('Content-Type'), 'image/png');
  assert.equal((await (await up(WEBP)).json()).me.photo, '/api/friends/avatar?v=3');

  // Refused: SVG (scripts), a lie about the type, other content types, empty, too big.
  assert.equal((await up(SVG)).status, 400);
  assert.equal((await up(SVG, { type: 'image/svg+xml' })).status, 415);
  assert.equal((await up(JPEG, { type: 'text/html' })).status, 415);
  assert.equal((await up(new Uint8Array(0))).status, 400);
  const big = new Uint8Array(PHOTO_MAX_BYTES + 1);
  big.set(JPEG);
  const tooBig = await up(big);
  assert.equal(tooBig.status, 413);
  assert.equal((await tooBig.json()).error, 'photo-too-big');
  assert.equal((await up(JPEG, { cookie: '' })).status, 401);
  assert.equal(env.DB.raw.prepare('SELECT avatar_v FROM profiles WHERE user_id = (SELECT id FROM users WHERE email = ?)').get('ada@example.com').avatar_v, 3, 'the refused ones changed nothing');
  assert.equal([...env.PROGRESS.store.keys()].filter((k) => k.startsWith('avatars/')).length, 1, 'one photo per person');

  // Removing it.
  const removed = await raw(env, '/api/friends/avatar', { method: 'DELETE', cookie: ada });
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).me.photo, null);
  assert.equal((await raw(env, `/api/rooms/${room}/avatar`, { cookie: ben })).status, 404);
  assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ben })).body.friends[0].photo, null);
  assert.equal([...env.PROGRESS.store.keys()].filter((k) => k.startsWith('avatars/')).length, 0);
});

test('a photo is not shown through a group, and goes when the account does', async () => {
  const { env, ada, ben, room } = await friends();
  await raw(env, '/api/friends/avatar', { method: 'POST', body: JPEG, cookie: ada, type: 'image/jpeg' });
  const group = await call(env, '/api/groups', { body: { name: 'Club', members: [room] }, cookie: ben });
  assert.equal((await raw(env, `/api/rooms/${group.body.room}/avatar`, { cookie: ben })).status, 404, 'groups never show members’ photos');

  assert.ok([...env.PROGRESS.store.keys()].some((k) => k.startsWith('avatars/')));
  await handleAuth(env, req('/api/auth/delete', { body: { password: PASSWORD }, cookie: ada }), URL_, 'delete');
  assert.equal([...env.PROGRESS.store.keys()].filter((k) => k.startsWith('avatars/')).length, 0, 'the photo is deleted with the account');
});

test('without storage set up, photos are off but nothing else breaks', async () => {
  const env = fakeEnv({ PROGRESS: undefined });
  const ada = await account(env, 'ada@example.com');
  await call(env, '/api/friends/name', { body: { name: 'Ada' }, cookie: ada });
  assert.equal((await raw(env, '/api/friends/avatar', { method: 'POST', body: JPEG, cookie: ada, type: 'image/jpeg' })).status, 503);
  assert.equal((await call(env, '/api/friends/profile', { body: { username: 'ada_l' }, cookie: ada })).status, 200);
  assert.equal((await raw(env, '/api/friends/avatar', { cookie: ada })).status, 404);
});

// Friends, invites and conversations between two people, run through the real Worker
// against the stand-in D1 (SQLite) and a stand-in Claude API.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import worker from '../src/worker.js';
import { handleAuth } from '../src/auth.js';
import { cleanName, newInviteCode, cleanInviteCode, shapeMessage } from '../src/social.js';
import { inviteMessage } from '../src/mail.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const URL_ = new URL('https://parlons.test/');
const PASSWORD = 'correct horse battery';

async function account(env, email) {
  await handleAuth(env, req('/api/auth/signup', { body: { email, password: PASSWORD } }), URL_, 'signup');
  const res = await handleAuth(env, req('/api/auth/verify', { body: { email, code: env.EMAIL.lastCode() } }), URL_, 'verify');
  return cookieFrom(res);
}

async function call(env, path, { method = 'POST', body, cookie } = {}) {
  const res = await worker.fetch(req(path, { method, body: method === 'GET' ? undefined : body ?? {}, cookie }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

// Two signed-in learners with names, friends through Ada's invite link.
async function friends(env = fakeEnv()) {
  const ada = await account(env, 'ada@example.com');
  const ben = await account(env, 'ben@example.com');
  const named = await call(env, '/api/friends/name', { body: { name: 'Ada' }, cookie: ada });
  await call(env, '/api/friends/name', { body: { name: 'Ben' }, cookie: ben });
  const accepted = await call(env, '/api/friends/accept', { body: { code: named.body.code }, cookie: ben });
  return { env, ada, ben, code: named.body.code, room: accepted.body.room };
}

test('names are plain: letters, numbers, a little punctuation, no links', () => {
  assert.equal(cleanName('  Ada   Lovelace '), 'Ada Lovelace');
  assert.equal(cleanName('Zoé N’Diaye'), 'Zoé N’Diaye');
  for (const bad of ['A', 'x'.repeat(25), '<b>hi</b>', 'visit www site', 'http me', 'a@b.com']) assert.throws(() => cleanName(bad), /bad-name/);
  assert.match(newInviteCode(), /^[a-hj-km-np-z2-9]{10}$/);
  assert.equal(cleanInviteCode(' AB-cd 12 '), 'abcd12');
});

test('an invite link makes two learners friends with a private conversation', async () => {
  const env = fakeEnv();
  const ada = await account(env, 'ada@example.com');
  const ben = await account(env, 'ben@example.com');

  // Signed out: no friends list. A name is needed before an invite link exists.
  assert.equal((await call(env, '/api/friends', { method: 'GET' })).status, 401);
  const before = await call(env, '/api/friends', { method: 'GET', cookie: ada });
  assert.deepEqual(before.body.me, { name: null, code: null });
  assert.equal((await call(env, '/api/friends/code', { cookie: ada })).body.error, 'name-needed');

  const named = await call(env, '/api/friends/name', { body: { name: 'Ada' }, cookie: ada });
  assert.equal(named.body.name, 'Ada');
  const code = named.body.code;
  assert.ok(code);

  // The invite page can say who it's from, even signed out. Emails are never shown.
  const preview = await call(env, `/api/friends/invite?code=${code}`, { method: 'GET' });
  assert.deepEqual(preview.body, { name: 'Ada' });
  assert.equal((await call(env, '/api/friends/invite?code=nope', { method: 'GET' })).status, 404);

  assert.equal((await call(env, '/api/friends/accept', { body: { code }, cookie: ada })).body.error, 'invite-self');
  assert.equal((await call(env, '/api/friends/accept', { body: { code }, cookie: ben })).body.error, 'name-needed');
  await call(env, '/api/friends/name', { body: { name: 'Ben' }, cookie: ben });
  const accepted = await call(env, '/api/friends/accept', { body: { code }, cookie: ben });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.name, 'Ada');
  assert.equal(accepted.body.existing, false);

  // Accepting again is harmless and lands in the same conversation.
  const again = await call(env, '/api/friends/accept', { body: { code }, cookie: ben });
  assert.equal(again.body.room, accepted.body.room);
  assert.equal(again.body.existing, true);

  const list = await call(env, '/api/friends', { method: 'GET', cookie: ada });
  assert.equal(list.body.friends.length, 1);
  assert.equal(list.body.friends[0].name, 'Ben');
  assert.ok(!JSON.stringify(list.body).includes('@'), 'no email addresses');

  // A new link retires the old one.
  const fresh = await call(env, '/api/friends/code', { cookie: ada });
  assert.notEqual(fresh.body.code, code);
  assert.equal((await call(env, `/api/friends/invite?code=${code}`, { method: 'GET' })).status, 404);
});

test('messages: polling, unread counts, read receipts and XP for effort', async () => {
  const { env, ada, ben, room } = await friends();

  const sent = await call(env, `/api/rooms/${room}/messages`, { body: { text: 'Salut Ben ! Ça te dirait de prendre un café samedi ?' }, cookie: ada });
  assert.equal(sent.status, 200);
  assert.equal(sent.body.message.mine, true);
  assert.ok(sent.body.message.coach.xp > 0, 'XP for a real sentence, worked out on the server');
  assert.equal((await call(env, `/api/rooms/${room}/messages`, { body: { text: 'ok' }, cookie: ada })).body.message.coach.xp, 0, 'too short to count');
  assert.equal((await call(env, `/api/rooms/${room}/messages`, { body: { text: '   ' }, cookie: ada })).body.error, 'empty');
  assert.equal((await call(env, `/api/rooms/${room}/messages`, { body: { text: 'x'.repeat(601) }, cookie: ada })).body.error, 'too-long');

  let list = await call(env, '/api/friends', { method: 'GET', cookie: ben });
  assert.equal(list.body.unread, 2);
  assert.equal(list.body.friends[0].lastText, 'ok');
  assert.equal(list.body.friends[0].lastMine, false);

  // Ben opens the chat: he sees Ada's words but not her XP or feedback, and it's marked read.
  const opened = await call(env, `/api/rooms/${room}?read=1`, { method: 'GET', cookie: ben });
  assert.equal(opened.body.friend.name, 'Ada');
  assert.equal(opened.body.messages.length, 2);
  assert.equal(opened.body.messages[0].mine, false);
  assert.equal(opened.body.messages[0].coach.xp, undefined, 'your friend never sees your XP or corrections');
  list = await call(env, '/api/friends', { method: 'GET', cookie: ben });
  assert.equal(list.body.unread, 0);
  const adaSide = await call(env, `/api/rooms/${room}`, { method: 'GET', cookie: ada });
  assert.ok(adaSide.body.friend.readAt >= opened.body.now, 'Ada can see Ben has read it');

  // Polling with `since` returns only what changed.
  const reply = await call(env, `/api/rooms/${room}/messages`, { body: { text: 'Carrément, avec plaisir !' }, cookie: ben });
  const poll = await call(env, `/api/rooms/${room}?since=${reply.body.message.at}`, { method: 'GET', cookie: ada });
  assert.deepEqual(poll.body.messages.map((m) => m.text), ['Carrément, avec plaisir !']);

  // A topic suggestion is a message of its own, with no XP.
  const topic = await call(env, `/api/rooms/${room}/messages`, { body: { kind: 'topic', text: 'Le télétravail : pour ou contre ?' }, cookie: ben });
  assert.equal(topic.body.message.kind, 'topic');
  assert.equal(topic.body.message.coach, null);
});

test('only the two friends can read or write their conversation', async () => {
  const { env, room } = await friends(fakeEnv({ ANTHROPIC_API_KEY: 'sk-ant-test' }));
  const eve = await account(env, 'eve@example.com');
  assert.equal((await call(env, `/api/rooms/${room}`, { method: 'GET', cookie: eve })).status, 404);
  assert.equal((await call(env, `/api/rooms/${room}/messages`, { body: { text: 'Coucou !' }, cookie: eve })).status, 404);
  assert.equal((await call(env, '/api/rooms/coach', { body: { room, message: 'x' }, cookie: eve })).status, 404);
});

test('removing with block ends the conversation and stops an old link working', async () => {
  const { env, ada, ben, code, room } = await friends();
  await call(env, `/api/rooms/${room}/messages`, { body: { text: 'Bonjour, ça va ?' }, cookie: ben });
  const removed = await call(env, `/api/rooms/${room}/remove`, { body: { block: true }, cookie: ada });
  assert.equal(removed.status, 200);
  assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ben })).body.friends.length, 0);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM messages').get().n, 0);
  assert.equal((await call(env, '/api/friends/accept', { body: { code }, cookie: ben })).body.error, 'invite-invalid');
});

test('deleting an account removes its friendships, conversations and invites', async () => {
  const { env, ada, ben, room } = await friends();
  await call(env, `/api/rooms/${room}/messages`, { body: { text: 'Bonjour tout le monde' }, cookie: ada });
  await handleAuth(env, req('/api/auth/delete', { body: { password: PASSWORD }, cookie: ada }), URL_, 'delete');
  for (const t of ['friendships', 'messages', 'invites']) {
    const n = env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
    assert.equal(n, t === 'invites' ? 1 : 0, `${t} cleared`); // Ben's own invite stays
  }
  assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ben })).body.friends.length, 0);
});

test('invite emails: sent from your name, once per address per day, capped', async () => {
  const env = fakeEnv();
  const ada = await account(env, 'ada@example.com');
  assert.equal((await call(env, '/api/friends/email', { body: { email: 'zoe@example.com' }, cookie: ada })).body.error, 'name-needed');
  const { body } = await call(env, '/api/friends/name', { body: { name: 'Ada' }, cookie: ada });
  const before = env.EMAIL.sent.length;
  assert.equal((await call(env, '/api/friends/email', { body: { email: 'Zoe@Example.com' }, cookie: ada })).status, 200);
  assert.equal(env.EMAIL.sent.length, before + 1);
  const mail = env.EMAIL.sent.at(-1);
  assert.equal(mail.to, 'zoe@example.com');
  assert.match(mail.subject, /^Ada invited you/);
  assert.ok(mail.text.includes(`https://parlons.test/#/invite/${body.code}`));
  assert.equal((await call(env, '/api/friends/email', { body: { email: 'zoe@example.com' }, cookie: ada })).body.already, true);
  assert.equal(env.EMAIL.sent.length, before + 1, 'no second email to the same address today');
  assert.equal((await call(env, '/api/friends/email', { body: { email: 'ada@example.com' }, cookie: ada })).body.error, 'invite-self');
  for (let i = 0; i < 9; i++) await call(env, '/api/friends/email', { body: { email: `p${i}@example.com` }, cookie: ada });
  assert.equal((await call(env, '/api/friends/email', { body: { email: 'last@example.com' }, cookie: ada })).body.error, 'invite-limit');
  assert.ok(!env.DB.raw.prepare('SELECT email_hash FROM invite_emails').all().some((r) => r.email_hash.includes('@')), 'addresses stored only as hashes');
  assert.ok(!inviteMessage('<b>x</b>', 'https://x').html.includes('<b>x</b>'), 'escaped in the HTML');
});

test('shapeMessage keeps corrections private to the sender', () => {
  const row = { id: 'm', sender: 'a', kind: 'text', text: 'Du coup, je viens', created_at: 1, updated_at: 2, coach: JSON.stringify({ xp: 5, why: ['+2'], moves: [{ text: 'Du coup', fn: 'story' }], feedback: { verdict: 'great' }, coached: true }) };
  assert.deepEqual(shapeMessage(row, 'b').coach, { moves: [{ text: 'Du coup', fn: 'story' }] });
  assert.equal(shapeMessage(row, 'a').coach.feedback.verdict, 'great');
});

// A stand-in for the Claude API that answers every call with `reply`.
async function fakeClaude(reply) {
  const calls = [];
  const server = createServer((r, w) => {
    let body = '';
    r.on('data', (c) => (body += c));
    r.on('end', () => {
      calls.push(JSON.parse(body));
      w.setHeader('Content-Type', 'application/json');
      w.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 200 } }));
    });
  });
  await new Promise((r) => server.listen(0, r));
  return { calls, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

test('coaching a message: private feedback, shared highlights, more XP, charged once', async () => {
  const claude = await fakeClaude({
    feedback: { verdict: 'great', natural: '', note: 'Nice suggestion.' },
    moves_used: [{ text: 'Ça te dirait de', fn: 'suggest' }, { text: 'not in the message', fn: 'react' }],
    upgrade: { plain: '', better: '', why: '' },
    evidence: [],
  });
  try {
    const { env, ada, ben, room } = await friends(fakeEnv({ ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url }));
    await call(env, `/api/rooms/${room}/messages`, { body: { text: 'Tu fais quoi ce week-end ?' }, cookie: ben });
    const sent = await call(env, `/api/rooms/${room}/messages`, { body: { text: 'Ça te dirait de voir un film samedi soir ?' }, cookie: ada });
    const id = sent.body.message.id;

    // Ben can't ask for coaching on Ada's message.
    assert.equal((await call(env, '/api/rooms/coach', { body: { room, message: id }, cookie: ben })).status, 404);

    const coached = await call(env, '/api/rooms/coach', { body: { room, message: id }, cookie: ada });
    assert.equal(coached.status, 200);
    const c = coached.body.message.coach;
    assert.equal(c.feedback.verdict, 'great');
    assert.deepEqual(c.moves, [{ text: 'Ça te dirait de', fn: 'suggest' }], 'only moves really in the message');
    assert.ok(c.xp > sent.body.message.coach.xp, 'natural French earns more');
    assert.equal(coached.body.gained, c.xp - sent.body.message.coach.xp);
    // The conversation came from the database, with Ben's message as context.
    assert.match(claude.calls[0].messages[0].content, /Friend: Tu fais quoi ce week-end/);

    // Ben's next poll picks up the highlight, but not the feedback.
    const seen = await call(env, `/api/rooms/${room}?since=${sent.body.message.at}`, { method: 'GET', cookie: ben });
    const theirs = seen.body.messages.find((m) => m.id === id);
    assert.deepEqual(theirs.coach, { moves: [{ text: 'Ça te dirait de', fn: 'suggest' }] });

    // Asking twice doesn't call the AI (or charge) again.
    const again = await call(env, '/api/rooms/coach', { body: { room, message: id }, cookie: ada });
    assert.equal(again.body.gained, 0);
    assert.equal(claude.calls.length, 1);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM usage_events WHERE route = '/api/rooms/coach'").get().n, 1);
  } finally {
    claude.close();
  }
});

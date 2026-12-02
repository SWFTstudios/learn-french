// Language tips in a conversation (both people see what was off, the fix and the percentage right)
// and rewriting a message (the original stays readable), through the real Worker with a stand-in
// Claude API.

import test from 'node:test';
import assert from 'node:assert/strict';
import { call, friends, fakeEnv, fakeClaude, coachAnswer, account } from './support/social-helpers.js';

const withClaude = async (reply, fn, opts) => {
  const claude = await fakeClaude(reply, opts);
  try {
    return await fn(claude, fakeEnv({ ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url }));
  } finally {
    claude.close();
  }
};

const send = async (env, room, cookie, text) => (await call(env, `/api/rooms/${room}/messages`, { body: { text }, cookie })).body.message;
const coach = (env, room, cookie, message) => call(env, '/api/rooms/coach', { body: { room, message }, cookie });
const poll = async (env, room, cookie) => (await call(env, `/api/rooms/${room}`, { method: 'GET', cookie })).body.messages;

const MISTAKE = coachAnswer({
  verdict: 'fix',
  natural: 'Il faut que j’y aille.',
  note: 'After “il faut que” use the subjunctive.',
  issues: [
    { wrong: 'je faut', fix: 'il faut', why: '“Falloir” only works with “il”.', kind: 'grammar' },
    { wrong: 'not in the message', fix: 'x', why: 'invented', kind: 'grammar' },
  ],
  upgrade: { plain: 'aller', better: 'filer', why: 'more casual' },
});

test('the coach’s tips reach both people: each mistake and its fix, the % correct, never the XP', async () => {
  await withClaude(MISTAKE, async (claude, env0) => {
    const { env, ada, ben, room } = await friends(env0);
    const m = await send(env, room, ada, 'Bon, je faut que j’y aille');
    const res = await coach(env, room, ada, m.id);
    assert.equal(res.status, 200);

    // The writer sees it all, including XP.
    const mine = res.body.message.coach;
    assert.equal(mine.feedback.verdict, 'fix');
    assert.equal(mine.feedback.natural, 'Il faut que j’y aille.');
    assert.deepEqual(mine.feedback.issues.map((i) => [i.wrong, i.fix, i.kind]), [['je faut', 'il faut', 'grammar']], 'only mistakes really in the message');
    assert.equal(mine.feedback.pct, 67, 'four of six words were right (j’y counts as one)');
    assert.ok(mine.xp > 0);

    // Ben is shown the same tips on the next poll, with no XP, reasons or course evidence.
    const theirs = (await poll(env, room, ben)).find((x) => x.id === m.id);
    assert.deepEqual(theirs.coach.feedback, mine.feedback);
    assert.deepEqual(theirs.coach.upgrade, { plain: 'aller', better: 'filer', why: 'more casual' });
    for (const k of ['xp', 'why', 'evidence', 'coached']) assert.equal(k in theirs.coach, false, `${k} is private`);
    assert.equal(theirs.mine, false);
    assert.deepEqual([theirs.coach.feedback.issues[0].start, theirs.coach.feedback.issues[0].end], [5, 12], 'each mistake comes with its place in the words as they are now');
    assert.equal(theirs.text.slice(5, 12), 'je faut');

    // The poll that follows the coaching is how Ben's chat learns of it: the message changed.
    const since = (await call(env, `/api/rooms/${room}?since=${m.at}`, { method: 'GET', cookie: ben })).body.messages.find((x) => x.id === m.id);
    assert.equal(since.coach.feedback.pct, 67);
  });
});

test('"Show my language tips to friends" off: only the writer sees them (and it can be turned back on)', async () => {
  await withClaude(MISTAKE, async (claude, env0) => {
    const { env, ada, ben, room } = await friends(env0);
    assert.equal((await call(env, '/api/friends', { method: 'GET', cookie: ada })).body.me.shareTips, true, 'on by default');
    const off = await call(env, '/api/friends/profile', { body: { shareTips: false }, cookie: ada });
    assert.equal(off.body.me.shareTips, false);

    const m = await send(env, room, ada, 'Bon, je faut que j’y aille');
    await coach(env, room, ada, m.id);
    const hidden = (await poll(env, room, ben)).find((x) => x.id === m.id);
    assert.deepEqual(hidden.coach, { moves: [] }, 'Ben sees the words and highlights only');
    assert.equal((await poll(env, room, ada)).find((x) => x.id === m.id).coach.feedback.pct, 67, 'Ada still sees her own');

    // The choice applies to messages already sent, too.
    await call(env, '/api/friends/profile', { body: { shareTips: true }, cookie: ada });
    assert.equal((await poll(env, room, ben)).find((x) => x.id === m.id).coach.feedback.pct, 67);
    // And only ever to the writer's own messages: Ben's tips are Ben's choice.
    const reply = await send(env, room, ben, 'Je suis d’accord avec toi');
    await coach(env, room, ben, reply.id);
    assert.ok((await poll(env, room, ada)).find((x) => x.id === reply.id).coach.feedback);
  });
});

test('groups: everyone in the group sees the tips on a message, with the same privacy choice', async () => {
  await withClaude(MISTAKE, async (claude, env0) => {
    const { env, ada, ben, room } = await friends(env0);
    const group = (await call(env, '/api/groups', { body: { name: 'Club', members: [room] }, cookie: ada })).body.room;
    const m = await send(env, group, ada, 'Bon, je faut que j’y aille');
    await coach(env, group, ada, m.id);
    assert.equal((await poll(env, group, ben)).find((x) => x.id === m.id).coach.feedback.pct, 67);
    await call(env, '/api/friends/profile', { body: { shareTips: false }, cookie: ada });
    assert.equal('feedback' in (await poll(env, group, ben)).find((x) => x.id === m.id).coach, false);
  });
});

test('rewriting a message: only yours, the original stays for both, XP is kept, the tips start again', async () => {
  let answers = [MISTAKE, coachAnswer({ verdict: 'great', note: 'Parfait.' })];
  await withClaude((body, n) => answers[n - 1] || answers.at(-1), async (claude, env0) => {
    const { env, ada, ben, room } = await friends(env0);
    const m = await send(env, room, ada, 'Bon, je faut que j’y aille');
    const first = await coach(env, room, ada, m.id);
    const xpBefore = first.body.message.coach.xp;
    const edit = (cookie, message, text) => call(env, `/api/rooms/${room}/edit`, { body: { message, text }, cookie });

    // Not Ben's message, not a topic, not nothing, not the same words, not too long.
    assert.equal((await edit(ben, m.id, 'Bon, il faut que j’y aille')).status, 404);
    assert.equal((await edit(ada, 'nope', 'Salut tout le monde')).status, 404);
    const topic = (await call(env, `/api/rooms/${room}/messages`, { body: { kind: 'topic', text: 'Le télétravail' }, cookie: ada })).body.message;
    assert.equal((await edit(ada, topic.id, 'Autre chose')).status, 404);
    assert.equal((await edit(ada, m.id, '   ')).body.error, 'empty');
    assert.equal((await edit(ada, m.id, 'Bon, je faut que j’y aille')).body.error, 'unchanged');
    assert.equal((await edit(ada, m.id, 'x'.repeat(601))).body.error, 'too-long');
    assert.equal((await call(env, `/api/rooms/${room}/edit`, { body: { message: m.id, text: 'Salut' } })).status, 401);

    const done = await edit(ada, m.id, 'Bon, il faut que j’y aille');
    assert.equal(done.status, 200);
    const e = done.body.message;
    assert.equal(e.text, 'Bon, il faut que j’y aille');
    assert.equal(e.edited.original, 'Bon, je faut que j’y aille');
    assert.equal(e.edited.count, 1);
    assert.ok(e.edited.at >= m.at);
    assert.equal(e.coach.feedback, null, 'the old tips were about the old words');
    assert.equal(e.coach.xp, xpBefore, 'the XP it earned stays');
    assert.equal(e.coach.coached, false, 'so it can be coached again');
    assert.equal(e.coach.was.pct, 67, 'the writer sees what the first version got');
    assert.equal(e.id, m.id);

    // Ben sees it changed: the new words, that it was edited, the original and what was wrong with it.
    const seen = (await poll(env, room, ben)).find((x) => x.id === m.id);
    assert.equal(seen.text, 'Bon, il faut que j’y aille');
    assert.equal(seen.edited.original, 'Bon, je faut que j’y aille');
    assert.equal(seen.coach.was.issues[0].fix, 'il faut');
    assert.equal(seen.coach.was.pct, 67);
    assert.equal('feedback' in seen.coach, false, 'nothing yet about the new words');
    const changed = await call(env, `/api/rooms/${room}?since=${e.edited.at}`, { method: 'GET', cookie: ben });
    assert.ok(changed.body.messages.some((x) => x.id === m.id), 'his poll picks the edit up');

    // The new words are coached; the old tips stay with the original. Natural French earns the quality bonus once.
    const again = await coach(env, room, ada, m.id);
    assert.equal(again.body.message.coach.feedback.verdict, 'great');
    assert.equal(again.body.message.coach.feedback.pct, 100);
    assert.equal(again.body.message.coach.was.pct, 67);
    assert.ok(again.body.message.coach.xp >= xpBefore);
    assert.equal(again.body.gained, again.body.message.coach.xp - xpBefore);
    assert.match(claude.calls[1].messages[0].content, /Bon, il faut que j’y aille/, 'the coach read the new words');
    const final = (await poll(env, room, ben)).find((x) => x.id === m.id);
    assert.equal(final.coach.feedback.pct, 100);
    assert.equal(final.coach.was.pct, 67);
    assert.equal(final.edited.original, 'Bon, je faut que j’y aille');

    // A second rewrite keeps the very first version (and what it was told) as "the original".
    const second = (await edit(ada, m.id, 'Bon, il faut que j’y aille maintenant')).body.message;
    assert.equal(second.edited.count, 2);
    assert.equal(second.edited.original, 'Bon, je faut que j’y aille');
    assert.equal(second.coach.was.pct, 67);
  });
});

test('rewrites are capped, and a late coach answer never lands on words that have since changed', async () => {
  await withClaude(MISTAKE, async (claude, env0) => {
    const { env, ada, room } = await friends(env0);
    const m = await send(env, room, ada, 'Bon, je faut que j’y aille');
    const edit = (text) => call(env, `/api/rooms/${room}/edit`, { body: { message: m.id, text }, cookie: ada });

    // The coach is thinking about the first words (the stand-in answers slowly) when Ada rewrites them.
    const slow = coach(env, room, ada, m.id);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal((await edit('Bon, il faut que j’y aille')).status, 200);
    const late = await slow;
    assert.equal(late.status, 200);
    assert.equal(late.body.gained, 0);
    assert.equal(late.body.message.text, 'Bon, il faut que j’y aille');
    assert.equal(late.body.message.coach.feedback, null, 'the out-of-date tips were not kept');
    assert.equal((await poll(env, room, ada)).find((x) => x.id === m.id).coach.feedback, null);

    for (let i = 2; i <= 5; i++) assert.equal((await edit(`Bon, il faut que j’y aille ${i}`)).status, 200);
    assert.equal((await edit('Une sixième version')).body.error, 'too-many-edits');
  }, { delay: 120 });
});

test('a message that was never coached can still be rewritten; the app keeps working without the AI', async () => {
  const { env, ada, ben, room } = await friends(fakeEnv()); // no AI key at all
  const m = await send(env, room, ada, 'Bon, je faut que j’y aille');
  const edited = await call(env, `/api/rooms/${room}/edit`, { body: { message: m.id, text: 'Bon, il faut que j’y aille' }, cookie: ada });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.message.edited.original, 'Bon, je faut que j’y aille');
  assert.equal(edited.body.message.coach.was, undefined, 'there were never any tips on the original');
  const seen = (await poll(env, room, ben))[0];
  assert.equal(seen.text, 'Bon, il faut que j’y aille');
  assert.equal(seen.edited.count, 1);
  assert.equal((await coach(env, room, ada, m.id)).body.error, 'off', 'coaching says it is off, rather than failing');
});

test('rewriting in a group works the same way, and a stranger can’t reach it', async () => {
  const { env, ada, ben, room } = await friends();
  const eve = await account(env, 'eve@example.com');
  const group = (await call(env, '/api/groups', { body: { name: 'Club', members: [room] }, cookie: ada })).body.room;
  const m = await send(env, group, ben, 'Salut tout le monde, ça va ?');
  assert.equal((await call(env, `/api/rooms/${group}/edit`, { body: { message: m.id, text: 'Salut à tous, ça va ?' }, cookie: ada })).status, 404, 'Ada can’t rewrite Ben’s message');
  assert.equal((await call(env, `/api/rooms/${group}/edit`, { body: { message: m.id, text: 'Salut à tous, ça va ?' }, cookie: eve })).status, 404, 'Eve isn’t in the group');
  const done = await call(env, `/api/rooms/${group}/edit`, { body: { message: m.id, text: 'Salut à tous, ça va ?' }, cookie: ben });
  assert.equal(done.body.message.edited.original, 'Salut tout le monde, ça va ?');
  const seen = (await poll(env, group, ada)).find((x) => x.id === m.id);
  assert.equal(seen.text, 'Salut à tous, ça va ?');
  assert.equal(seen.by, 'Ben');
  assert.equal(seen.edited.count, 1);
});

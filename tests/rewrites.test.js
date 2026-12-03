// Your rewrites as flashcards: the pure rules (rewrites.js), the session that asks them, and the
// Worker route that hands a learner their own 100% rewrites (and nobody else's).

import test from 'node:test';
import assert from 'node:assert/strict';
import { rewritePair, rewriteItem, wordDiff } from '../public/js/rewrites.js';
import { buildSession, pickType } from '../public/js/session.js';
import { call, friends } from './support/social-helpers.js';

const WAS = { verdict: 'fix', natural: 'Oui, je vois ta photo de profil.', note: '', issues: [{ wrong: 'Ouais', fix: 'Oui', why: 'Less slangy here.', kind: 'tone' }, { wrong: 'je peux vois', fix: 'je vois', why: 'One verb is enough.', kind: 'grammar' }] };
const GREAT = { verdict: 'great', natural: '', note: 'Very natural.', issues: [] };
const ORIGINAL = 'Ouais, je peux vois ton image de profil. Comment ça va aujourd’hui?';
const PERFECT = 'Oui, je vois ta photo de profil. Ça va aujourd’hui?';

test('only a rewrite that ended at 100% makes a card', () => {
  const p = rewritePair({ id: 'm1', original: ORIGINAL, text: PERFECT, coach: { feedback: GREAT, was: WAS }, at: 5, to: 'Steph' });
  assert.equal(p.id, 'rw.m1');
  assert.equal(p.original, ORIGINAL);
  assert.equal(p.perfect, PERFECT);
  assert.deepEqual(p.fixes.map((f) => [f.wrong, f.fix, f.kind]), [['Ouais', 'Oui', 'tone'], ['je peux vois', 'je vois', 'grammar']]);
  assert.equal(ORIGINAL.slice(p.fixes[1].start, p.fixes[1].end), 'je peux vois', 'fixes point into the first version');
  assert.ok(p.firstPct < 100);
  assert.equal(p.to, 'Steph');

  // Not yet perfect, not coached yet, or never rewritten: no card.
  assert.equal(rewritePair({ id: 'm1', original: ORIGINAL, text: PERFECT, coach: { feedback: { verdict: 'ok', issues: [] }, was: WAS } }), null);
  assert.equal(rewritePair({ id: 'm1', original: ORIGINAL, text: PERFECT, coach: { was: WAS } }), null);
  assert.equal(rewritePair({ id: 'm1', original: null, text: PERFECT, coach: { feedback: GREAT } }), null);
  assert.equal(rewritePair({ id: 'm1', original: 'salut', text: 'Salut', coach: { feedback: GREAT } }), null, 'only capitals changed');

  // A first version the coach never saw still makes a card, without fixes.
  const bare = rewritePair({ id: 'm2', original: 'je suis fatigue', text: 'Je suis fatigué.', coach: { feedback: GREAT } });
  assert.deepEqual(bare.fixes, []);
  assert.equal(bare.firstPct, null);
});

test('the word diff marks what went and what came in', () => {
  const d = wordDiff(ORIGINAL, PERFECT);
  assert.deepEqual(d.before.filter((p) => p.gone).map((p) => p.text), ['Ouais,', 'peux', 'ton', 'image', 'Comment']);
  assert.deepEqual(d.after.filter((p) => p.added).map((p) => p.text), ['Oui,', 'ta', 'photo']);
  assert.equal(d.after.map((p) => p.text).join(''), PERFECT, 'nothing is lost');
  assert.equal(wordDiff('Ça va', 'ça va').changed, false, 'capitals alone are not a change');
  assert.deepEqual(wordDiff('je suis fatigue', 'Je suis fatigué.').after.filter((p) => p.added).map((p) => p.text), ['fatigué.'], 'an accent is');
});

test('rewrite cards are asked as rewrites, with no intro, and have their own track', () => {
  const item = rewriteItem(rewritePair({ id: 'm1', original: ORIGINAL, text: PERFECT, coach: { feedback: GREAT, was: WAS } }));
  assert.equal(pickType(item, null), 'rewrite');
  const fresh = buildSession({ cards: {}, track: 'rewrites', extra: [item, { id: 'nb1', kind: 'mine', fr: 'Bof', en: 'Meh' }] });
  assert.deepEqual(fresh.map((s) => [s.id, s.type]), [['rw.m1', 'rewrite']]);
  const notebook = buildSession({ cards: {}, track: 'notebook', extra: [item, { id: 'nb1', kind: 'mine', fr: 'Bof', en: 'Meh' }] });
  assert.ok(notebook.every((s) => s.id === 'nb1'), 'the notebook track only has notebook phrases');
  const due = buildSession({ cards: { 'rw.m1': { id: 'rw.m1', due: 0, interval: 1, ease: 2.5, reps: 1, lapses: 0, last: 1 }, 'rw.gone': { id: 'rw.gone', due: 0, reps: 1, last: 1 } }, extra: [item] });
  assert.deepEqual(due.map((s) => s.id), ['rw.m1'], 'a card whose message is gone is skipped');
});

test('GET /api/friends/rewrites: your own 100% rewrites, never your friend’s', async () => {
  const { env, ada, ben, room } = await friends();
  const send = async (cookie, text) => (await call(env, `/api/rooms/${room}/messages`, { body: { text }, cookie })).body.message;
  const edit = (cookie, message, text) => call(env, `/api/rooms/${room}/edit`, { body: { message, text }, cookie });
  const coach = (id, c) => env.DB.prepare('UPDATE messages SET coach = ? WHERE id = ?').bind(JSON.stringify(c), id).run();

  assert.equal((await call(env, '/api/friends/rewrites', { method: 'GET' })).status, 401);

  const m = await send(ada, ORIGINAL);
  const notYet = await send(ada, 'je suis fatigue');
  const bens = await send(ben, 'Moi aussi je peux vois');
  await edit(ada, m.id, PERFECT);
  await edit(ada, notYet.id, 'Je suis fatiguée');
  await edit(ben, bens.id, 'Moi aussi, je vois');
  await coach(m.id, { xp: 3, feedback: GREAT, was: WAS });
  await coach(notYet.id, { xp: 3, feedback: { verdict: 'ok', issues: [] } });
  await coach(bens.id, { xp: 3, feedback: GREAT });

  const mine = (await call(env, '/api/friends/rewrites', { method: 'GET', cookie: ada })).body.rewrites;
  assert.deepEqual(mine.map((r) => [r.id, r.original, r.perfect, r.to]), [[`rw.${m.id}`, ORIGINAL, PERFECT, 'Ben']]);
  assert.equal(mine[0].fixes.length, 2);

  const his = (await call(env, '/api/friends/rewrites', { method: 'GET', cookie: ben })).body.rewrites;
  assert.deepEqual(his.map((r) => r.perfect), ['Moi aussi, je vois']);
});

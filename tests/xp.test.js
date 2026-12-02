import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messageXp, placementFinishXp, movesOf, DAILY_FULL_RATE, MAX_PER_MESSAGE, PERFECT_BONUS } from '../public/js/xp.js';
import { allConversations } from '../public/js/views/conversations.js';

const long = "Franchement, j'ai passé un week-end génial à la mer avec mes potes, on a beaucoup ri.";

test('too short or repeated messages earn nothing', () => {
  assert.equal(messageXp({ text: 'ok' }).xp, 0);
  assert.equal(messageXp({ text: 'Oui !' }).xp, 0);
  assert.equal(messageXp({ text: long, previous: ['salut', long] }).xp, 0);
  assert.match(messageXp({ text: long, previous: [long] }).reasons[0], /Repeated/);
});

test('longer, natural messages earn more than short, corrected ones', () => {
  const short = messageXp({ text: 'Je suis content', feedback: { verdict: 'fix' } }).xp;
  const good = messageXp({ text: long, feedback: { verdict: 'great' } }).xp;
  assert.ok(good > short, `${good} > ${short}`);
  assert.equal(messageXp({ text: long, feedback: { verdict: 'ok' } }).xp, good - 2 - PERFECT_BONUS, 'natural French (+3 against +1) and the perfect bonus');
});

test('a perfect message earns a bonus; one that needed fixing, a pasted idea or a one-word reply does not', () => {
  const great = messageXp({ text: long, feedback: { verdict: 'great' } });
  assert.ok(great.reasons.includes('+2 perfect message'));
  const ok = messageXp({ text: long, feedback: { verdict: 'ok' } });
  assert.equal(great.xp - ok.xp, 2 + PERFECT_BONUS);
  assert.ok(!ok.reasons.some((r) => /perfect/.test(r)));
  assert.ok(!messageXp({ text: long, feedback: { verdict: 'fix' } }).reasons.some((r) => /perfect/.test(r)));
  assert.ok(!messageXp({ text: long }).reasons.some((r) => /perfect/.test(r)), 'not coached yet: no bonus yet');
  const idea = "Carrément ! L'ambiance est top, et toi ?";
  assert.ok(!messageXp({ text: idea, suggestions: [idea], feedback: { verdict: 'great' } }).reasons.some((r) => /perfect/.test(r)), 'pasting a reply idea');
  assert.ok(!messageXp({ text: 'Bonjour ami', feedback: { verdict: 'great' } }).reasons.some((r) => /perfect/.test(r)), 'two words');
  assert.ok(messageXp({ text: 'Bonjour mon ami', feedback: { verdict: 'great' } }).reasons.some((r) => /perfect/.test(r)), 'three words is a sentence');
  assert.ok(messageXp({ text: long, feedback: { verdict: 'great' }, moves: ['react', 'story', 'hedge'], evidence: [{ kind: 'independent' }, { kind: 'independent' }] }).xp <= MAX_PER_MESSAGE, 'still capped');
});

test('new moves and patterns used on your own add a bonus, capped per message', () => {
  const base = messageXp({ text: long, feedback: { verdict: 'great' } }).xp;
  const withMoves = messageXp({ text: long, feedback: { verdict: 'ok' }, moves: ['react', 'story', 'hedge'], movesSoFar: ['react'] });
  assert.equal(withMoves.xp, messageXp({ text: long, feedback: { verdict: 'ok' } }).xp + 2);
  assert.ok(base >= withMoves.xp - 2);
  const capped = messageXp({ text: long, feedback: { verdict: 'great' }, moves: ['story', 'hedge'], evidence: [{ kind: 'independent' }, { kind: 'independent' }, { kind: 'independent' }] });
  assert.equal(capped.xp, MAX_PER_MESSAGE);
});

test('pasting a reply idea earns only a little', () => {
  const idea = "Carrément ! L'ambiance est top, et toi ?";
  const r = messageXp({ text: idea, suggestions: [idea], feedback: { verdict: 'great' }, moves: ['agree'] });
  assert.equal(r.xp, 1);
});

test('XP halves after the daily full-rate amount, but never drops to zero for real effort', () => {
  const full = messageXp({ text: long, feedback: { verdict: 'great' } }).xp;
  const tired = messageXp({ text: long, feedback: { verdict: 'great' }, earnedToday: DAILY_FULL_RATE });
  assert.equal(tired.xp, Math.floor(full / 2));
  assert.equal(messageXp({ text: 'Je vais bien', earnedToday: 500 }).xp, 1);
});

test('placement finish bonus scales with time used', () => {
  assert.equal(placementFinishXp(300, 5), 10);
  assert.equal(placementFinishXp(150, 5), 5);
  assert.equal(placementFinishXp(5, 5), 3);
});

test('moves already used in a conversation are collected from feedback', () => {
  assert.deepEqual(movesOf([{ role: 'user', fb: { moves_used: [{ fn: 'react' }, { fn: 'story' }] } }, { role: 'assistant' }, { role: 'user' }]), ['react', 'story']);
});

test('the conversation library merges live chats, archived chats and placements, newest first', () => {
  const st = {
    chats: { cafe: { messages: [{ role: 'assistant', text: 'Salut' }, { role: 'user', text: 'Coucou' }], xp: 4, updatedAt: 300 }, debat: { messages: [{ role: 'assistant', text: 'x' }] } },
    conversations: [{ id: 'chat.a', scenario: 'plans', messages: [{ role: 'user', text: 'a' }], xp: 2, endedAt: 100 }],
    placements: [{ id: 'pl.1', topic: 'Le foot', messages: [], xp: 9, at: 200, minutes: 5, report: { level: 'B1' } }],
  };
  const all = allConversations(st);
  assert.deepEqual(all.map((c) => c.id), ['live.cafe', 'pl.1', 'chat.a']);
  assert.equal(all[1].level, 'B1');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../public/js/store.js';
import { recordVocab } from '../public/js/vocab.js';
import { wordLevel, noteLookup, noteMiss, seedFromPlacement, setWord, wordList, phraseLevel, counts, KNOWN, SOME, NEW } from '../public/js/knowledge.js';
import { mergeState, sanitizeState } from '../public/js/merge.js';

const reset = () => {
  state.vocab = {};
  state.know = {};
  delete state.knowSeeded;
};

test('words fall back to how often they were used', () => {
  reset();
  assert.equal(wordLevel('boulot'), null);
  recordVocab('mon boulot', 'u', 1, { saveNow: false });
  assert.equal(wordLevel('boulot'), SOME);
  recordVocab('boulot boulot', 'u', 2, { saveNow: false });
  assert.equal(wordLevel('boulot'), KNOWN);
});

test('looking a word up marks it new, or drops a known word to getting there', () => {
  reset();
  noteLookup('Boulot', 'job');
  assert.equal(wordLevel('boulot'), NEW);
  assert.equal(state.know.boulot[3], 'job');
  setWord('bosser', KNOWN, 'you', { saveNow: false });
  noteLookup('bosser');
  assert.equal(wordLevel('bosser'), SOME);
});

test('using a looked-up word lifts it: once to getting there, three more times to known', () => {
  reset();
  noteLookup('crevé');
  recordVocab('je suis crevé', 'u', 10, { saveNow: false });
  assert.equal(wordLevel('crevé'), SOME);
  recordVocab('crevé', 'u', 11, { saveNow: false });
  recordVocab('crevé', 'u', 12, { saveNow: false });
  assert.equal(wordLevel('crevé'), SOME);
  recordVocab('crevé', 'u', 13, { saveNow: false });
  assert.equal(wordLevel('crevé'), KNOWN);
});

test('a lesson answer lifts new to getting there but never to known', () => {
  reset();
  noteLookup('susciter');
  for (let i = 0; i < 5; i++) recordVocab('susciter', 'l', 20 + i, { saveNow: false });
  assert.equal(wordLevel('susciter'), SOME);
});

test('a miss on a single-word item drops it; phrases are left to their cards', () => {
  reset();
  setWord('aborder', KNOWN, 'you', { saveNow: false });
  noteMiss('aborder');
  assert.equal(wordLevel('aborder'), SOME);
  noteMiss('je voulais te dire');
  assert.equal(wordLevel('voulais'), null);
});

test('placement seeds the bands below the level as known and its own band as getting there', () => {
  reset();
  setWord('être', NEW, 'look', { saveNow: false });
  const n = seedFromPlacement('A2');
  assert.ok(n > 300);
  assert.equal(wordLevel('bonjour'), KNOWN); // A1 band
  assert.equal(wordLevel('accord'), KNOWN); // "d'accord" is filed under accord
  assert.equal(wordLevel('vacances'), SOME); // A2 band
  assert.equal(wordLevel('cependant'), null); // B1 band: not yet
  assert.equal(wordLevel('être'), NEW); // an existing judgement is kept
  const c = counts(wordList());
  assert.ok(c[KNOWN] > 150 && c[SOME] > 100 && c[NEW] === 1);
});

test('phrase levels come from review cards', () => {
  assert.equal(phraseLevel(null, null), null);
  assert.equal(phraseLevel(null, { seen: 1 }), NEW);
  assert.equal(phraseLevel({ reps: 0, interval: 0, lapses: 0 }), NEW);
  assert.equal(phraseLevel({ reps: 2, interval: 3, lapses: 0 }), SOME);
  assert.equal(phraseLevel({ reps: 2, interval: 1, lapses: 1 }), NEW);
  assert.equal(phraseLevel({ reps: 6, interval: 40, lapses: 0 }), KNOWN);
});

test('word levels sync: the most recent judgement wins, and junk is dropped', () => {
  const a = { know: { boulot: [NEW, 100, 'look', 'job', 0], truc: [KNOWN, 50, 'use', '', 0] } };
  const b = { know: { boulot: [KNOWN, 200, 'you', 'job', 0], truc: [NEW, 10, 'look', '', 0] } };
  const m = mergeState(a, b);
  assert.equal(m.know.boulot[0], KNOWN);
  assert.equal(m.know.truc[0], KNOWN);
  const clean = sanitizeState({ know: { ok: [SOME, 5, 'learn', 'fine', 1], bad: ['x', 1], __proto__: [1, 1] } });
  assert.deepEqual(Object.keys(clean.know), ['ok']);
});

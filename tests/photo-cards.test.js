// Photos on cards: sizing, and how a photo changes the quiz (it is only ever an extra).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitWithin } from '../public/js/photos.js';
import { buildSession, makeQuestion, pickType } from '../public/js/session.js';
import { notebookItem } from '../public/js/content.js';

test('photos are shrunk to fit, never enlarged', () => {
  assert.deepEqual(fitWithin(4032, 3024), { w: 700, h: 525 });
  assert.deepEqual(fitWithin(3024, 4032), { w: 525, h: 700 });
  assert.deepEqual(fitWithin(300, 200), { w: 300, h: 200 });
  assert.deepEqual(fitWithin(0, 10), { w: 0, h: 0 });
});

const card = (id, fr, en, photo) => notebookItem({ id, fr, en, ...(photo ? { photo } : {}) });
const items = [card('mine.a', 'un croissant', 'a croissant', 'ph.1'), card('mine.b', 'une tasse', 'a cup', 'ph.2'), card('mine.c', 'le pain', 'bread'), card('mine.d', 'la rue', 'the street')];

test('a card keeps its photo, and a card without one is quizzed exactly as before', () => {
  assert.equal(items[0].photo, 'ph.1');
  assert.equal(items[2].photo, undefined);
  for (const reps of [0, 1, 3]) {
    for (const r of [0, 0.3, 0.99]) {
      const t = pickType(items[2], { reps }, () => r);
      assert.ok(!t.startsWith('photo'), `no photo, never a picture question (reps ${reps})`);
    }
  }
  assert.equal(pickType(items[2], null), 'meaning');
  assert.equal(pickType(items[2], { reps: 2 }, () => 0.01), 'produce');
});

test('a photo is an extra: sometimes the question is the picture, otherwise the usual one', () => {
  assert.equal(pickType(items[0], null, () => 0.1), 'photo', 'new card, picture chosen: pick the word');
  assert.equal(pickType(items[0], null, () => 0.9), 'meaning', 'picture not chosen: the usual question');
  assert.equal(pickType(items[0], { reps: 3 }, () => 0.1), 'photo-type', 'known well, picture chosen: type it');
  assert.equal(pickType(items[0], { reps: 3 }, () => 0.9), 'produce');
});

test('the picture question offers the right word among other words of yours', () => {
  const q = makeQuestion(items[0], 'photo', { pool: items });
  assert.equal(q.answer, 'un croissant');
  assert.equal(q.options.length, 4);
  assert.equal(new Set(q.options).size, 4, 'no repeats');
  assert.ok(q.options.includes('un croissant'));
  assert.equal(makeQuestion(items[1], 'photo-type', { pool: items }).answer, 'une tasse');
});

test('a notebook session still teaches every new card, photo or not', () => {
  const steps = buildSession({ cards: {}, track: 'notebook', extra: items, maxNew: 8, rand: () => 0.1 });
  assert.equal(steps.filter((s) => s.type === 'intro').length, 4);
  assert.deepEqual([...new Set(steps.map((s) => s.id))].sort(), ['mine.a', 'mine.b', 'mine.c', 'mine.d']);
});

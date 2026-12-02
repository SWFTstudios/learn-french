// Photo cards: sizing, and the quiz built from them.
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
const items = [card('mine.a', 'un croissant', 'a croissant', 'ph.1'), card('mine.b', 'une tasse', 'a cup', 'ph.2'), card('mine.c', 'le pain', 'bread', 'ph.3'), card('mine.d', 'la rue', 'the street', 'ph.4'), card('mine.e', 'sans photo', 'no photo')];

test('a photo card carries its photo, and is asked about the picture', () => {
  assert.equal(items[0].photo, 'ph.1');
  assert.equal(items[4].photo, undefined);
  assert.equal(pickType(items[0], null), 'photo', 'a new card: pick the word');
  assert.equal(pickType(items[0], { reps: 3 }), 'photo-type', 'known well: type it');
  assert.ok(['photo', 'photo-type'].includes(pickType(items[0], { reps: 1 })));
  assert.notEqual(pickType(items[4], null), 'photo', 'no photo: the ordinary question');
});

test('the picture question offers the right word among other words of yours', () => {
  const q = makeQuestion(items[0], 'photo', { pool: items });
  assert.equal(q.answer, 'un croissant');
  assert.equal(q.options.length, 4);
  assert.equal(new Set(q.options).size, 4, 'no repeats');
  assert.ok(q.options.includes('un croissant'));
  assert.ok(!q.options.includes('sans photo'), 'other photo cards come first');
  const typed = makeQuestion(items[1], 'photo-type', { pool: items });
  assert.equal(typed.answer, 'une tasse');
});

test('the photo session holds only photo cards: new ones taught first, then reviews', () => {
  const only = items.filter((i) => i.photo);
  const steps = buildSession({ cards: {}, track: 'photos', extra: only, maxNew: 8 });
  const ids = [...new Set(steps.map((s) => s.id))];
  assert.deepEqual(ids.sort(), ['mine.a', 'mine.b', 'mine.c', 'mine.d']);
  assert.equal(steps.filter((s) => s.type === 'intro').length, 4, 'each new card is introduced');
  assert.ok(steps.every((s) => s.type === 'intro' || s.type === 'photo'));

  const due = { 'mine.a': { id: 'mine.a', due: 0, interval: 3, ease: 2.5, reps: 3, lapses: 0, last: 1 } };
  const review = buildSession({ cards: due, track: 'photos', extra: only, maxNew: 0 });
  assert.equal(review.length, 1);
  assert.equal(review[0].type, 'photo-type');
});

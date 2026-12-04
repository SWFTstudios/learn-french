// Sorting, filtering and picking words for My words and a friend's words.

import test from 'node:test';
import assert from 'node:assert/strict';
import { sortWords, filterWords, sourcesIn, toShare, SHARE_MAX } from '../public/js/word-tools.js';
import { LIMITS } from '../src/social.js';

const list = [
  { word: 'école', en: 'school', level: 2, at: 300, uses: 1, why: 'look' },
  { word: 'boulot', en: 'job', level: 0, at: 500, uses: 4, why: 'use' },
  { word: 'arbre', en: 'tree', level: 1, at: 100, uses: 0, why: 'look' },
  { word: 'Zut', en: 'darn', level: 0, at: 200, uses: 0, why: 'place' },
];
const words = (xs) => xs.map((x) => x.word);

test('sorts by level, newest, oldest, A to Z (accents ignored) and most used', () => {
  assert.deepEqual(words(sortWords(list, 'level')), ['boulot', 'Zut', 'arbre', 'école']);
  assert.deepEqual(words(sortWords(list, 'newest')), ['boulot', 'école', 'Zut', 'arbre']);
  assert.deepEqual(words(sortWords(list, 'oldest')), ['arbre', 'Zut', 'école', 'boulot']);
  assert.deepEqual(words(sortWords(list, 'az')), ['arbre', 'boulot', 'école', 'Zut']);
  assert.deepEqual(words(sortWords(list, 'used')), ['boulot', 'école', 'Zut', 'arbre']);
  assert.equal(list[0].word, 'école', 'the input is left alone');
});

test('filters by level, source and a search in French or English', () => {
  assert.deepEqual(words(filterWords(list, { level: 0 })), ['boulot', 'Zut']);
  assert.deepEqual(words(filterWords(list, { source: 'look' })), ['école', 'arbre']);
  assert.deepEqual(words(filterWords(list, { term: 'ECOLE' })), ['école']);
  assert.deepEqual(words(filterWords(list, { term: 'job' })), ['boulot']);
  assert.deepEqual(words(filterWords(list, { level: 2, source: 'use' })), []);
  // A friend's words ({ w }) and phrases ({ fr, source }) work the same way.
  assert.equal(filterWords([{ w: 'pain', en: 'bread' }], { term: 'pain' }).length, 1);
  assert.equal(filterWords([{ fr: 'Ça marche', source: 'Notebook' }], { source: 'Notebook', term: 'ca' }).length, 1);
});

test('lists sources, most common first', () => {
  assert.deepEqual(sourcesIn(list), [['look', 2], ['use', 1], ['place', 1]]);
});

test('a selection becomes a shareable list without repeats, capped like the Worker', () => {
  assert.deepEqual(toShare([{ word: 'pain', en: 'bread' }, { fr: 'Pain' }, { w: 'eau' }]), [{ fr: 'pain', en: 'bread' }, { fr: 'eau', en: '' }]);
  const many = Array.from({ length: 300 }, (_, i) => ({ word: `mot${i}` }));
  assert.equal(toShare(many).length, SHARE_MAX);
  assert.equal(SHARE_MAX, LIMITS.shareWords);
});

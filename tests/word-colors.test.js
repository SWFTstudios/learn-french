// Word colours in chats: verb endings and agreement letters (anatomy.js), mistakes that are only in a
// word's ending (highlight.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse, annotate } from '../public/js/anatomy.js';
import { endingFix } from '../public/js/highlight.js';

const endings = (t) => analyse(t).endings.map((e) => `${e.kind}:${t.slice(e.start, e.end)}@${t.slice(0, e.end).split(/\s/).pop()}`);

test('verb endings: only the letters that say who and when', () => {
  assert.deepEqual(endings('Tu ferais le même choix ?'), ['end-verb:ais@ferais']);
  assert.deepEqual(endings('Tu rentres le dimanche.'), ['end-verb:es@rentres']);
  assert.deepEqual(endings('Nous allons partir, vous parlez, ils mangent.'), ['end-verb:ons@allons', 'end-verb:ir@partir', 'end-verb:ez@parlez', 'end-verb:ent@mangent']);
  assert.deepEqual(endings("J'ai vécu à Lyon."), ['end-verb:u@vécu']);
  // A word after the subject that isn't a verb gets nothing.
  assert.deepEqual(endings('Nous aussi.'), []);
});

test('agreement: the letters that match a feminine or plural word', () => {
  assert.deepEqual(endings('Je suis allée à Lyon.'), ['end-verb:s@suis', 'end-verb:é@allé', 'end-agree:e@allée']);
  assert.deepEqual(endings('une nouvelle expérience'), ['end-agree:elle@nouvelle']);
  assert.deepEqual(endings('Elle est contente.'), ['end-agree:e@contente']);
  assert.deepEqual(endings('Elles sont parties.'), ['end-verb:i@parti', 'end-agree:es@parties']);
  // "pris": the s belongs to the participle, it isn't agreement.
  assert.ok(!endings('Il a pris le train.').some((e) => e.startsWith('end-agree')));
});

test('endings come out as their own spans, inside the verb mark', () => {
  const html = annotate("J'ai vécu seule.");
  assert.match(html, /an-end-verb[^>]*>u</);
  assert.match(html, /an-end-agree[^>]*>e</);
  assert.ok(!annotate('<b>tu manges</b>').includes('<b>'), 'still escaped');
});

test('a mistake only in the ending marks just those letters', () => {
  assert.deepEqual(endingFix('parle', 'parles'), { keep: 'parl', wrong: 'e', add: 's' });
  assert.deepEqual(endingFix('allé', 'allée'), { keep: 'all', wrong: 'é', add: 'e' });
  assert.deepEqual(endingFix('mangez', 'mangent'), { keep: 'mange', wrong: 'z', add: 'nt' });
  assert.equal(endingFix('conduite', 'en voiture'), null, 'a different word');
  assert.equal(endingFix('le', 'la'), null, 'too short to be an ending');
  assert.equal(endingFix('Chaque 2 weekends', 'Tous les deux week-ends'), null);
});

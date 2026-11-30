import test from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../public/js/store.js';
import { tokenize, recordVocab, vocabSize, parseCsv, readWordList, importWordList, estimateLevel, vocabCsv, topWords } from '../public/js/vocab.js';

const reset = () => {
  state.vocab = {};
  state.notebook = [];
};

test('tokenize: lowercases, drops punctuation, and counts the word after an elision', () => {
  assert.deepEqual(tokenize("J'ai mangé l'ami d'Élodie, qu'il…"), ['ai', 'mangé', 'ami', 'élodie', 'il']);
  assert.deepEqual(tokenize("Aujourd'hui, c'est peut-être mieux ?"), ["aujourd'hui", 'est', 'peut-être', 'mieux']);
  assert.deepEqual(tokenize('Ça va ? Très bien, à bientôt !'), ['ça', 'va', 'très', 'bien', 'à', 'bientôt']);
  assert.deepEqual(tokenize('12345 x z'), [], 'numbers and stray letters are not words');
  assert.deepEqual(tokenize('Il a mal à y aller'), ['il', 'a', 'mal', 'à', 'y', 'aller'], 'but French one-letter words are');
  assert.deepEqual(tokenize(null), []);
});

test('recordVocab: counts uses, remembers first and last time, and a stronger source wins', () => {
  reset();
  assert.equal(recordVocab('Bonjour, bonjour tout le monde', 'i', 1000, { saveNow: false }), 4);
  assert.equal(state.vocab.bonjour[0], 0, 'imported words start with no uses');
  recordVocab('Bonjour !', 'u', 2000, { saveNow: false });
  const [n, last, first, src] = state.vocab.bonjour;
  assert.equal(src, 'u');
  assert.equal(last, 2000);
  assert.equal(first, 1000);
  assert.equal(n, 1);
  recordVocab('bonjour', 'i', 3000, { saveNow: false });
  assert.equal(state.vocab.bonjour[3], 'u', 'importing again does not downgrade a word you have used');
  assert.equal(vocabSize(), 4);
  assert.equal(recordVocab('', 'u'), 0);
});

test('recordVocab: words like constructor cannot touch the prototype', () => {
  reset();
  recordVocab('constructor toString hasOwnProperty __proto__', 'u', 1, { saveNow: false });
  assert.ok(Object.prototype.hasOwnProperty.call(state.vocab, 'constructor'));
  assert.equal({}.polluted, undefined);
  assert.equal(typeof Object.prototype.toString, 'function');
});

test('parseCsv: commas, semicolons, tabs, quotes and blank lines', () => {
  assert.deepEqual(parseCsv('a,b\n1,2\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('a;b\r\n"x;y";2'), [['a', 'b'], ['x;y', '2']]);
  assert.deepEqual(parseCsv('front\tback\nbonjour\thello'), [['front', 'back'], ['bonjour', 'hello']]);
  assert.deepEqual(parseCsv('"say ""hi""",ok\n\n\n'), [['say "hi"', 'ok']]);
  assert.deepEqual(parseCsv('﻿mot\nchat'), [['mot'], ['chat']]);
  assert.deepEqual(parseCsv(''), []);
});

test('readWordList: finds the French column by header, or takes the first column', () => {
  assert.deepEqual(readWordList('english,french\nhello,bonjour\ncat,chat'), [{ fr: 'bonjour', en: 'hello' }, { fr: 'chat', en: 'cat' }]);
  assert.deepEqual(readWordList('un chat\nune maison\n'), [{ fr: 'un chat', en: '' }, { fr: 'une maison', en: '' }]);
  assert.deepEqual(readWordList('Front;Back\n<b>le chien</b>;the dog'), [{ fr: 'le chien', en: 'the dog' }], 'Anki-style, with HTML stripped');
  assert.deepEqual(readWordList('mot\nchat'), [{ fr: 'chat', en: '' }]);
  assert.deepEqual(readWordList('   \n\n'), []);
});

test('importWordList: fills the vocabulary, sends phrases with meanings to the notebook, suggests a level', () => {
  reset();
  const r = importWordList([{ fr: 'maison', en: 'house' }, { fr: 'ça te dit de venir', en: 'do you fancy coming' }, { fr: 'chat', en: '' }], 5000);
  assert.equal(r.entries, 3);
  assert.equal(r.notebook, 1, 'only multi-word entries with a meaning become notebook phrases');
  assert.equal(state.notebook[0].fr, 'ça te dit de venir');
  assert.ok(state.vocab.maison && state.vocab.venir);
  assert.equal(r.suggestedLevel, 'A2');
  const again = importWordList([{ fr: 'ça te dit de venir', en: 'do you fancy coming' }], 6000);
  assert.equal(again.notebook, 0, 'no duplicate notebook phrases');
  assert.equal(again.newWords, 0);
});

test('estimateLevel: more distinct words, higher level', () => {
  assert.deepEqual([0, 1499, 1500, 3499, 3500, 6499, 6500, 20000].map(estimateLevel), ['A2', 'A2', 'B1', 'B1', 'B2', 'B2', 'C1', 'C1']);
});

test('vocabCsv: header, most-used first, and awkward characters quoted', () => {
  reset();
  state.vocab = { chat: [5, Date.UTC(2026, 11, 2), Date.UTC(2026, 11, 1), 'u'], 'peut-être': [2, 0, 0, 'l'], 'a,b': [9, 0, 0, 'i'] };
  const lines = vocabCsv().trim().split('\n');
  assert.equal(lines[0], 'word,times_used,last_used,first_seen,source');
  assert.equal(lines[1], '"a,b",9,,,imported');
  assert.equal(lines[2], 'chat,5,2026-12-02,2026-12-01,used');
  assert.deepEqual(topWords(1), ['a,b']);
});

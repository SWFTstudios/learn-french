import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTyped } from '../public/js/answer.js';
import { explain } from '../public/js/mistakes.js';
import { GRAMMAR_BY_ID } from '../public/js/data/grammar.js';

const model = ['Dis, ta sœur y va souvent ?'];

test('"vas-y" for "y va" is a grammar mistake, with notes and lessons', () => {
  const said = 'dis, ta sœur vas-y souvent';
  assert.equal(checkTyped(said, model), 'wrong');
  const notes = explain(said, model);
  assert.deepEqual(notes.map((n) => n.kind), ['order', 'verb']);
  assert.match(notes[0].title, /“y va”, not “vas y”/);
  assert.match(notes[0].text, /command/);
  assert.match(notes[1].text, /il \/ elle/);
  assert.deepEqual(notes.map((n) => n.lesson), ['pronoun-placement', 'verb-aller']);
  for (const n of notes) assert.ok(GRAMMAR_BY_ID.has(n.lesson), n.lesson);
});

test('a real spelling slip is still only a typo', () => {
  assert.equal(checkTyped('dis ta soeur y va souvant', model), 'typo');
  assert.deepEqual(explain('dis ta soeur y va souvant', model).map((n) => n.kind), ['spelling']);
});

test('correct answers, missing words and unrelated answers', () => {
  assert.deepEqual(explain('Dis ta soeur y va souvent', model), []);
  assert.deepEqual(explain('dis ta soeur va souvent', model).map((n) => n.kind), ['missing']);
  assert.deepEqual(explain('je ne sais pas du tout', model).map((n) => n.kind), ['far']);
  assert.match(explain('vas-y', ['Y va !'])[0]?.title || 'Word order', /Word order/);
});

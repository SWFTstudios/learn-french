import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSetup, cleanMessages, turnText, CEFR } from '../src/placement-input.js';
import { appLevel, chatStats, clock } from '../public/js/views/placement.js';

test('setup is sanitised and clamped', () => {
  const s = cleanSetup({ topic: '  le   foot  ', native: 'English<script>', minutes: 99, elapsed: -5 });
  assert.equal(s.topic, 'le foot');
  assert.equal(s.native, 'Englishscript');
  assert.equal(s.minutes, 30);
  assert.equal(s.elapsed, 0);
  assert.equal(cleanSetup({ topic: 'x', native: '', minutes: 0 }).native, 'English');
  assert.throws(() => cleanSetup({ topic: '   ' }));
});

test('translations are marked in the history the model sees', () => {
  const m = { role: 'assistant', segments: [{ lang: 'native', text: 'I asked where you live.' }, { lang: 'fr', text: 'Tu habites où ?' }] };
  assert.equal(turnText(m, 'English'), '[English] I asked where you live. Tu habites où ?');
});

test('the conversation must end with the learner, and starts with them', () => {
  const msgs = cleanMessages(
    [
      { role: 'assistant', segments: [{ lang: 'fr', text: 'Salut' }] },
      { role: 'user', text: 'Bonjour !' },
    ],
    'English',
  );
  assert.equal(msgs[0].role, 'user');
  assert.throws(() => cleanMessages([{ role: 'user', text: 'a' }, { role: 'assistant', segments: [] }], 'English'));
  assert.doesNotThrow(() => cleanMessages([{ role: 'user', text: 'a' }, { role: 'assistant', segments: [] }], 'English', { requireUserLast: false }));
});

test('placement levels map onto the coach levels', () => {
  assert.deepEqual(CEFR.map(appLevel), ['A2', 'A2', 'B1', 'B2', 'C1', 'C1']);
  assert.equal(clock(125), '2:05');
  assert.equal(clock(-3), '0:00');
});

test('chat stats count words and support', () => {
  const s = chatStats([
    { role: 'user', text: 'Salut, ça va ?' },
    { role: 'assistant', support: 'simplified', segments: [] },
    { role: 'user', text: 'Oui' },
    { role: 'assistant', support: 'translated', segments: [] },
  ]);
  assert.deepEqual(s, { turns: 2, words: 5, simplified: 1, translated: 1 });
});

import { cleanKey, keyShape } from '../src/key.js';

test('API keys pasted with quotes or whitespace are cleaned, and only their shape is logged', () => {
  const fake = 'sk-ant-api03-' + 'x'.repeat(20);
  assert.equal(cleanKey(`  "${fake}"\n`), fake);
  assert.equal(cleanKey(fake), fake);
  const shape = keyShape(` ${fake}\n`);
  assert.equal(shape.looksLikeApiKey, true);
  assert.equal(shape.hadWhitespaceOrQuotes, true);
  assert.equal(shape.length, fake.length);
  assert.ok(!JSON.stringify(shape).includes('xxxx'));
  assert.equal(keyShape('sk-ant-admin01-abc').isAdminKey, true);
});

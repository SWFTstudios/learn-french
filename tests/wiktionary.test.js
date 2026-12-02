// Dictionary lookups that fall back to Wiktionary when the AI can't help, against a stand-in
// Wiktionary (the real one's definition endpoint has this shape).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import worker from '../src/worker.js';
import { plain, wiktionaryEntry } from '../src/wiktionary.js';
import { prefillDictionary } from '../src/dictionary.js';
import { fakeEnv, req } from './support/fake-cloudflare.js';

const PAGES = {
  manger: { fr: [{ partOfSpeech: 'Verb', language: 'French', definitions: [{ definition: '<a href="/wiki/eat">to eat</a>', parsedExamples: [{ example: '<i>Je mange une pomme.</i>', translation: 'I am eating an apple.' }] }, { definition: '(figuratively) to <b>consume</b>' }] }] },
  mange: { fr: [{ partOfSpeech: 'Verb', language: 'French', definitions: [{ definition: 'first-person singular present indicative of <a>manger</a>' }] }] },
  boulot: { fr: [{ partOfSpeech: 'Noun', language: 'French', definitions: [{ definition: '(informal) work, job &amp; task' }] }], en: [{ partOfSpeech: 'Noun', definitions: [{ definition: 'not french' }] }] },
  chat: { en: [{ partOfSpeech: 'Verb', definitions: [{ definition: 'to talk' }] }] }, // an English word only
};

async function wiktionary({ down = false } = {}) {
  const hits = [];
  const server = createServer((r, res) => {
    const word = decodeURIComponent(r.url.split('/').pop()).replace(/_/g, ' ');
    hits.push(word);
    if (down) return res.writeHead(503).end();
    const page = PAGES[word];
    if (!page) return res.writeHead(404, { 'content-type': 'application/json' }).end('{"type":"not_found"}');
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(page));
  });
  await new Promise((ok) => server.listen(0, ok));
  return { base: `http://127.0.0.1:${server.address().port}`, hits, close: () => server.close() };
}

async function define(env, word, context = '') {
  const res = await worker.fetch(req('/api/define', { body: { word, context } }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

test('plain() turns Wiktionary HTML into text', () => {
  assert.equal(plain('<a href="/x">to eat</a> &amp; <b>drink</b>&nbsp;now'), 'to eat & drink now');
});

test('an entry is built from the French section only', async () => {
  const w = await wiktionary();
  try {
    const e = await wiktionaryEntry('boulot', { base: w.base });
    assert.deepEqual(e.translations, ['work, job & task']);
    assert.equal(e.register, 'casual');
    assert.equal(e.pos, 'noun');
    assert.equal(e.credit.name, 'Wiktionary');
    const m = await wiktionaryEntry('manger', { base: w.base });
    assert.deepEqual(m.translations, ['to eat', 'to consume']);
    assert.deepEqual(m.examples, [{ fr: 'Je mange une pomme.', en: 'I am eating an apple.' }]);
    assert.equal(await wiktionaryEntry('chat', { base: w.base }), null, 'an English-only page is not French');
    assert.equal(await wiktionaryEntry('zzz', { base: w.base }), null);
  } finally {
    w.close();
  }
});

test('an inflected form is explained through its lemma', async () => {
  const w = await wiktionary();
  try {
    const e = await wiktionaryEntry('mange', { base: w.base });
    assert.deepEqual(e.translations, ['to eat', 'to consume']);
    assert.equal(e.headword, 'manger');
    assert.match(e.form, /first-person singular present indicative of manger/);
  } finally {
    w.close();
  }
});

test('signed out, with no AI: the word is defined from Wiktionary, saved, and not fetched again', async () => {
  const w = await wiktionary();
  try {
    const env = fakeEnv({ WIKTIONARY_BASE: w.base }); // no ANTHROPIC_API_KEY: the AI is off
    const first = await define(env, 'manger');
    assert.equal(first.status, 200);
    assert.equal(first.body.from, 'wiktionary');
    assert.deepEqual(first.body.translations, ['to eat', 'to consume']);
    assert.equal(first.body.credit.name, 'Wiktionary');
    const again = await define(env, 'manger');
    assert.equal(again.body.from, 'library');
    assert.equal(w.hits.filter((x) => x === 'manger').length, 1);
    assert.equal(env.DB.raw.prepare('SELECT source FROM dict_entries WHERE key = ?').get('manger').source, 'wiktionary');
  } finally {
    w.close();
  }
});

test('a word Wiktionary does not have, or an outage, still ends in the old message', async () => {
  const w = await wiktionary();
  const down = await wiktionary({ down: true });
  try {
    const miss = await define(fakeEnv({ WIKTIONARY_BASE: w.base }), 'zzzz');
    assert.notEqual(miss.status, 200);
    const out = await define(fakeEnv({ WIKTIONARY_BASE: down.base }), 'manger');
    assert.notEqual(out.status, 200);
  } finally {
    w.close();
    down.close();
  }
});

test('the background job fills wanted words from Wiktionary when there is no AI, and keeps words it could not reach', async () => {
  const w = await wiktionary();
  try {
    const env = fakeEnv({ WIKTIONARY_BASE: w.base, DICT_PREFILL_PER_RUN: '5' });
    for (const k of ['manger', 'zzzz']) env.DB.raw.prepare('INSERT INTO dict_wanted (key, word, seen, first_seen) VALUES (?, ?, 1, 0)').run(k, k);
    const r = await prefillDictionary(env, { now: 5 });
    assert.equal(r.filled, 1);
    assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM dict_wanted').get().n, 0, 'manger was filled and zzzz (not French) dropped');

    const down = await wiktionary({ down: true });
    const env2 = fakeEnv({ WIKTIONARY_BASE: down.base, DICT_PREFILL_PER_RUN: '5' });
    env2.DB.raw.prepare("INSERT INTO dict_wanted (key, word, seen, first_seen) VALUES ('manger', 'manger', 1, 0)").run();
    await prefillDictionary(env2, { now: 5 });
    assert.equal(env2.DB.raw.prepare('SELECT COUNT(*) n FROM dict_wanted').get().n, 1, 'an outage must not drop the word');
    down.close();
  } finally {
    w.close();
  }
});

// The shared dictionary, run through the real Worker against the stand-in D1 (SQLite) and a
// stand-in Claude API: a word is written by the AI once, then served to everyone from the
// library without another AI call.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import worker from '../src/worker.js';
import { handleAuth } from '../src/auth.js';
import { dictKey, cleanTerm, prefillDictionary } from '../src/dictionary.js';
import { costMicros } from '../src/usage.js';
import { CHAT_MODEL, DICT_MODEL } from '../src/claude.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const URL_ = new URL('https://parlons.test/');

async function account(env, email) {
  await handleAuth(env, req('/api/auth/signup', { body: { email, password: 'correct horse battery' } }), URL_, 'signup');
  const res = await handleAuth(env, req('/api/auth/verify', { body: { email, code: env.EMAIL.lastCode() } }), URL_, 'verify');
  return cookieFrom(res);
}

async function call(env, path, { method = 'POST', body, cookie } = {}) {
  const res = await worker.fetch(req(path, { method, body: method === 'GET' ? undefined : body ?? {}, cookie }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

const ENTRY = {
  headword: 'boulot',
  pos: 'noun',
  gender: 'masculine',
  ipa: '/bu.lo/',
  translations: ['job', 'work'],
  form: '',
  register: 'casual',
  note: 'Casual for travail.',
  examples: [{ fr: "J'ai trouvé un boulot.", en: 'I found a job.' }],
  related: [{ fr: 'le travail', en: 'work' }],
};

// A stand-in Claude API: a full entry when asked for one, the in-this-sentence line otherwise.
async function fakeClaude() {
  const calls = [];
  const server = createServer((r, w) => {
    let body = '';
    r.on('data', (c) => (body += c));
    r.on('end', () => {
      const sent = JSON.parse(body);
      calls.push(sent);
      const full = 'headword' in sent.output_config.format.schema.properties;
      const reply = full ? { ...ENTRY, inContext: 'Here: his job.' } : { inContext: 'Here: her job.' };
      w.setHeader('Content-Type', 'application/json');
      w.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: sent.model, content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', usage: { input_tokens: 600, output_tokens: 300 } }));
    });
  });
  await new Promise((r) => server.listen(0, r));
  return { calls, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

test('conversations and the dictionary run on Haiku, billed at Haiku prices, without the refusal fallback', async () => {
  assert.equal(CHAT_MODEL, 'claude-haiku-5-5');
  assert.equal(DICT_MODEL, 'claude-haiku-5-5');
  assert.equal(costMicros('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 1_000_000 }), 600_000);
  const claude = await fakeClaude();
  try {
    const env = fakeEnv({ ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url });
    const ada = await account(env, 'ada@example.com');
    await call(env, '/api/define', { body: { word: 'boulot' }, cookie: ada });
    assert.equal(claude.calls[0].model, 'claude-haiku-5-5');
    assert.equal(claude.calls[0].fallbacks, undefined, 'Haiku has no server-side fallback');
  } finally {
    claude.close();
  }
});

test('keys: one entry per word or phrase however it was typed or selected', () => {
  assert.equal(dictKey('  Du   Coup '), 'du coup');
  assert.equal(dictKey('aujourd’hui'), "aujourd'hui");
  assert.equal(dictKey('Café'), dictKey('café'.normalize('NFD')));
  assert.deepEqual(cleanTerm('« je te l’accorde »,'), { word: 'je te l’accorde', key: "je te l'accorde", kind: 'phrase' });
  assert.throws(() => cleanTerm('<script>'));
  assert.throws(() => cleanTerm('a b c d e f g h i j k l'), 'too many words for a phrase');
});

test('a word is written by the AI once, then every learner gets it from the library', async () => {
  const claude = await fakeClaude();
  try {
    const env = fakeEnv({ ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url });
    const ada = await account(env, 'ada@example.com');
    const ben = await account(env, 'ben@example.com');
    const sentence = 'Il a trouvé un nouveau boulot.';

    const first = await call(env, '/api/define', { body: { word: 'boulot', context: sentence }, cookie: ada });
    assert.equal(first.status, 200);
    assert.equal(first.body.from, 'ai');
    assert.equal(first.body.inContext, 'Here: his job.');
    assert.deepEqual(first.body.translations, ['job', 'work']);
    assert.equal(claude.calls.length, 1);
    assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM usage_events').get().n, 1, 'the AI call is billed');

    // Ben, same word, same sentence: straight from the library, no AI, nothing billed.
    const second = await call(env, '/api/define', { body: { word: 'Boulot', context: sentence }, cookie: ben });
    assert.equal(second.body.from, 'library');
    assert.equal(second.body.inContext, 'Here: his job.');
    assert.equal(claude.calls.length, 1);
    assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM usage_events').get().n, 1);

    // Signed out, no sentence: still served from the library.
    const anon = await call(env, '/api/define', { body: { word: 'boulot' } });
    assert.equal(anon.status, 200);
    assert.equal(anon.body.from, 'library');

    // A new sentence: only the short in-this-sentence line is asked for.
    const other = await call(env, '/api/define', { body: { word: 'boulot', context: 'Elle adore son boulot.' }, cookie: ben });
    assert.equal(other.body.inContext, 'Here: her job.');
    assert.equal(claude.calls.length, 2);
    assert.ok(!('headword' in claude.calls[1].output_config.format.schema.properties), 'the small request, not a whole entry');

    // Signed out with a new sentence: the AI can't run, so the entry comes without that line.
    const anonNew = await call(env, '/api/define', { body: { word: 'boulot', context: 'Quel boulot !' } });
    assert.equal(anonNew.status, 200);
    assert.equal(anonNew.body.inContext, '');
    assert.equal(claude.calls.length, 2);

    // A word nobody has looked up, signed out: the usual "create an account" answer.
    assert.equal((await call(env, '/api/define', { body: { word: 'truc' } })).status, 401);

    const row = env.DB.raw.prepare('SELECT hits, kind FROM dict_entries WHERE key = ?').get('boulot');
    assert.equal(row.kind, 'word');
    assert.ok(row.hits >= 4);

    // Phrases are saved the same way.
    const phrase = await call(env, '/api/define', { body: { word: 'un nouveau boulot', context: sentence }, cookie: ada });
    assert.equal(phrase.body.kind, 'phrase');
    assert.equal(env.DB.raw.prepare('SELECT kind FROM dict_entries WHERE key = ?').get('un nouveau boulot').kind, 'phrase');
  } finally {
    claude.close();
  }
});

test('words on screen: library-only batch lookups, misses noted for the background job, popular list for offline', async () => {
  const claude = await fakeClaude();
  try {
    const env = fakeEnv({ ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_BASE_URL: claude.url, DICT_PREFILL_PER_RUN: '3' });
    const ada = await account(env, 'ada@example.com');
    await call(env, '/api/define', { body: { word: 'boulot' }, cookie: ada });
    const before = claude.calls.length;

    const got = await call(env, '/api/dictionary/lookup', { body: { words: ['boulot', 'bagnole', 'bagnole', 'du coup'] }, cookie: ada });
    assert.deepEqual(Object.keys(got.body.entries), ['boulot']);
    assert.equal(claude.calls.length, before, 'never calls the AI');
    await call(env, '/api/dictionary/lookup', { body: { words: ['bagnole'] }, cookie: ada });
    assert.deepEqual(env.DB.raw.prepare('SELECT key, seen FROM dict_wanted').all().map((r) => ({ ...r })), [{ key: 'bagnole', seen: 2 }], 'single words only, counted');

    // Signed out: answered, but nothing is queued.
    await call(env, '/api/dictionary/lookup', { body: { words: ['ouf'] } });
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM dict_wanted WHERE key = 'ouf'").get().n, 0);

    const pop = await call(env, '/api/dictionary/popular?limit=10', { method: 'GET' });
    assert.equal(pop.status, 200);
    assert.deepEqual(pop.body.entries.map((e) => e.key), ['boulot']);

    // The background job: the most-met word first, then common words, within the per-run cap.
    const r = await prefillDictionary(env);
    assert.equal(r.filled, 3);
    const keys = env.DB.raw.prepare("SELECT key FROM dict_entries WHERE source = 'prefill' ORDER BY created_at, key").all().map((x) => x.key);
    assert.ok(keys.includes('bagnole'));
    assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM dict_wanted').get().n, 0);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM usage_events WHERE route = 'cron:dictionary'").get().n, 3, 'billed to the app, not a learner');

    // Off by default when the setting is 0, and it stops at half the daily budget.
    assert.equal((await prefillDictionary({ ...env, DICT_PREFILL_PER_RUN: '0' })).filled, 0);
    assert.equal((await prefillDictionary({ ...env, DAILY_BUDGET_USD: '0.0001' })).reason, 'budget');
  } finally {
    claude.close();
  }
});

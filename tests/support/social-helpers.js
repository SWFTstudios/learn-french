// Helpers for tests that run two signed-in learners through the real Worker: accounts, friends,
// requests (JSON and raw) and a stand-in Claude API.

import { createServer } from 'node:http';
import worker from '../../src/worker.js';
import { handleAuth } from '../../src/auth.js';
import { fakeEnv, req, cookieFrom } from './fake-cloudflare.js';

export { fakeEnv };

export const URL_ = new URL('https://parlons.test/');
export const PASSWORD = 'correct horse battery';

export async function account(env, email) {
  await handleAuth(env, req('/api/auth/signup', { body: { email, password: PASSWORD } }), URL_, 'signup');
  const res = await handleAuth(env, req('/api/auth/verify', { body: { email, code: env.EMAIL.lastCode() } }), URL_, 'verify');
  return cookieFrom(res);
}

// A JSON request through the Worker: { status, body }.
export async function call(env, path, { method = 'POST', body, cookie } = {}) {
  const res = await worker.fetch(req(path, { method, body: method === 'GET' ? undefined : body ?? {}, cookie }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
}

// Any request through the Worker, with the response as it is (for images). `body` may be bytes.
export async function raw(env, path, { method = 'GET', body, cookie, type } = {}) {
  const headers = { 'CF-Connecting-IP': '1.2.3.4', 'User-Agent': 'test' };
  if (cookie) headers.Cookie = cookie;
  if (type) headers['Content-Type'] = type;
  return worker.fetch(new Request(`https://parlons.test${path}`, { method, headers, body }), env, { waitUntil() {} });
}

// Two signed-in learners with names, friends through Ada's invite link.
export async function friends(env = fakeEnv()) {
  const ada = await account(env, 'ada@example.com');
  const ben = await account(env, 'ben@example.com');
  await call(env, '/api/friends/name', { body: { name: 'Ada' }, cookie: ada });
  await call(env, '/api/friends/name', { body: { name: 'Ben' }, cookie: ben });
  const { code } = (await call(env, '/api/friends/code', { cookie: ada })).body;
  const accepted = await call(env, '/api/friends/accept', { body: { code }, cookie: ben });
  return { env, ada, ben, code, room: accepted.body.room };
}

// A stand-in for the Claude API. `reply` is the JSON it answers with: a value, or a function of the
// request body (so a test can change the answer per call). `delay` holds each answer back for a moment.
export async function fakeClaude(reply, { delay = 0 } = {}) {
  const calls = [];
  const server = createServer((r, w) => {
    let body = '';
    r.on('data', (c) => (body += c));
    r.on('end', async () => {
      const parsed = JSON.parse(body);
      calls.push(parsed);
      if (delay) await new Promise((ok) => setTimeout(ok, delay));
      w.setHeader('Content-Type', 'application/json');
      const answer = typeof reply === 'function' ? reply(parsed, calls.length) : reply;
      w.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 200 } }));
    });
  });
  await new Promise((r) => server.listen(0, r));
  return { calls, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

// A coach answer, with the parts a test doesn't care about filled in.
export const coachAnswer = ({ verdict = 'great', natural = '', note = '', issues = [], moves = [], upgrade, language } = {}) => ({
  feedback: { verdict, natural, note, issues, ...(language ? { language } : {}) },
  moves_used: moves,
  upgrade: upgrade || { plain: '', better: '', why: '' },
  evidence: [],
});

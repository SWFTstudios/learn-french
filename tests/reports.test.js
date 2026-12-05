// Issue reports: anyone can send one (with a screenshot), only the owner can read and triage them.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { handleAuth } from '../src/auth.js';
import { reportMessage } from '../src/mail.js';
import { decodeShot, LIMITS } from '../src/reports.js';
import { fakeEnv, req, cookieFrom } from './support/fake-cloudflare.js';

const URL_ = new URL('https://parlons.test/');
// A 1×1 JPEG's first bytes are enough for the signature check.
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]).toString('base64');

async function signedIn(env, email) {
  await handleAuth(env, req('/api/auth/signup', { body: { email, password: 'correct horse battery' } }), URL_, 'signup');
  const res = await handleAuth(env, req('/api/auth/verify', { body: { email, code: env.EMAIL.lastCode() } }), URL_, 'verify');
  return cookieFrom(res);
}
async function call(env, path, { method = 'POST', body, cookie, ip } = {}) {
  const res = await worker.fetch(req(path, { method, body, cookie, ip }), env, { waitUntil() {} });
  const type = res.headers.get('Content-Type') || '';
  return { status: res.status, type, body: type.includes('json') ? await res.json() : await res.arrayBuffer() };
}
const env0 = () => fakeEnv({ ADMIN_EMAILS: 'owner@example.com', APP_URL: 'https://parlons.test' });

test('a signed-in learner sends a bug with a screenshot; the owner is emailed and can review it', async () => {
  const env = env0();
  const ada = await signedIn(env, 'ada@example.com');
  const owner = await signedIn(env, 'owner@example.com');
  env.EMAIL.sent.length = 0;

  const sent = await call(env, '/api/reports', {
    cookie: ada,
    body: {
      kind: 'bug',
      note: 'The chat jumps <b>to the top</b>\nwhen I send.',
      screen: '/friends/g-abc',
      appVersion: 'parlons-v37',
      device: { ua: 'Safari', viewport: '390×844', theme: 'dark', evil: 'dropped' },
      context: { where: 'chat', messageId: 'm1', messageText: 'Salut !', roomId: 'g-abc' },
      screenshot: JPEG,
    },
  });
  assert.equal(sent.status, 201);
  const id = sent.body.id;
  assert.ok(env.PROGRESS.store.has(`reports/${id}`));

  // One email, to the owner, replying to Ada, with the note escaped and a link to the report.
  assert.equal(env.EMAIL.sent.length, 1);
  const mail = env.EMAIL.sent[0];
  assert.equal(mail.to, 'owner@example.com');
  assert.equal(mail.replyTo, 'ada@example.com');
  assert.match(mail.subject, /^New bug report: The chat jumps/);
  assert.ok(mail.html.includes('&lt;b&gt;to the top&lt;/b&gt;'));
  assert.ok(mail.text.includes(`https://parlons.test/#/admin/reports?id=${id}`));

  // Ada can't read the list; the owner can.
  assert.equal((await call(env, '/api/reports', { method: 'GET', cookie: ada })).status, 403);
  assert.equal((await call(env, '/api/reports', { method: 'GET' })).status, 401);
  const list = await call(env, '/api/reports', { method: 'GET', cookie: owner });
  assert.equal(list.status, 200);
  const [r] = list.body.reports;
  assert.equal(r.email, 'ada@example.com');
  assert.equal(r.status, 'new');
  assert.equal(r.screen, '/friends/g-abc');
  assert.deepEqual(r.device, { ua: 'Safari', viewport: '390×844', theme: 'dark' });
  assert.equal(r.context.messageText, 'Salut !');
  assert.equal(list.body.counts.new, 1);

  const shot = await call(env, r.shot, { method: 'GET', cookie: owner });
  assert.equal(shot.status, 200);
  assert.equal(shot.type, 'image/jpeg');
  assert.equal((await call(env, r.shot, { method: 'GET', cookie: ada })).status, 403);

  // Triage.
  const upd = await call(env, `/api/reports/${id}`, { method: 'PATCH', cookie: owner, body: { status: 'fixing', adminNote: 'Scroll anchor' } });
  assert.equal(upd.body.report.status, 'fixing');
  assert.equal((await call(env, `/api/reports/${id}`, { method: 'PATCH', cookie: owner, body: { status: 'lost' } })).status, 400);
  assert.equal((await call(env, `/api/reports/${id}`, { method: 'PATCH', cookie: ada, body: { status: 'done' } })).status, 403);
  const fixing = await call(env, '/api/reports?status=fixing', { method: 'GET', cookie: owner });
  assert.equal(fixing.body.reports.length, 1);
  assert.equal(fixing.body.reports[0].adminNote, 'Scroll anchor');
  assert.equal((await call(env, '/api/reports?status=new', { method: 'GET', cookie: owner })).body.reports.length, 0);
});

test('signed out works too, and REPORTS_EMAIL wins over ADMIN_EMAILS', async () => {
  const env = fakeEnv({ ADMIN_EMAILS: 'owner@example.com', REPORTS_EMAIL: 'hello@swft.test' });
  const sent = await call(env, '/api/reports', { body: { kind: 'idea', note: 'Dark mode for the dictionary' } });
  assert.equal(sent.status, 201);
  assert.equal(env.EMAIL.sent.at(-1).to, 'hello@swft.test');
  assert.equal(env.EMAIL.sent.at(-1).replyTo, undefined);
  assert.match(env.EMAIL.sent.at(-1).subject, /^New suggestion:/);
});

test('bad reports are refused', async () => {
  const env = env0();
  assert.equal((await call(env, '/api/reports', { body: { kind: 'rant', note: 'x' } })).body.error, 'bad-kind');
  assert.equal((await call(env, '/api/reports', { body: { kind: 'bug', note: '   ' } })).body.error, 'empty-report');
  const svg = 'data:image/png;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
  assert.equal((await call(env, '/api/reports', { body: { kind: 'bug', note: 'x', screenshot: svg } })).body.error, 'bad-screenshot');
  assert.equal((await call(env, '/api/reports', { body: { kind: 'bug', note: 'x', screenshot: 'data:image/svg+xml;base64,AAAA' } })).body.error, 'bad-screenshot');
  assert.throws(() => decodeShot('data:image/jpeg;base64,' + Buffer.alloc(LIMITS.shotBytes + 10, 0xff).toString('base64')), /screenshot-too-big/);
});

test('a daily cap per person; only the first few email the owner', async () => {
  const env = env0();
  for (let i = 0; i < LIMITS.perDay; i++) assert.equal((await call(env, '/api/reports', { body: { kind: 'bug', note: `n${i}` }, ip: '9.9.9.9' })).status, 201);
  assert.equal(env.EMAIL.sent.length, LIMITS.emailsPerDay);
  const over = await call(env, '/api/reports', { body: { kind: 'bug', note: 'one more' }, ip: '9.9.9.9' });
  assert.equal(over.status, 429);
  assert.equal(over.body.error, 'report-limit');
  // Someone else on another network is unaffected.
  assert.equal((await call(env, '/api/reports', { body: { kind: 'bug', note: 'hi' }, ip: '8.8.8.8' })).status, 201);
});

test('before the migration, sending says an update is pending', async () => {
  const { fakeD1 } = await import('./support/fake-cloudflare.js');
  const env = fakeEnv({ DB: fakeD1({ upTo: 9 }) });
  const res = await call(env, '/api/reports', { body: { kind: 'bug', note: 'x' } });
  assert.equal(res.status, 503);
  assert.equal(res.body.error, 'update-pending');
});

test('the email shows the message a report is about', () => {
  const m = reportMessage({ kind: 'bug', note: '', email: null, screen: '/coach/chat', device: {}, context: { messageText: 'Je suis allé' }, shot: true }, 'https://x/#/admin/reports?id=r1');
  assert.match(m.subject, /\(screenshot only\)/);
  assert.match(m.text, /Message: Je suis allé/);
  assert.match(m.text, /isn’t signed in/);
});

// Stand-ins for Cloudflare D1, R2 and Email Service, so the real account, sync and billing
// code runs in tests: D1 is backed by Node's built-in SQLite (same SQL), R2 is a Map with
// ETags and conditional writes, and the mailbox records every email "sent".

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// `upTo`: apply only the first N migrations (to test code running against an older database).
export function fakeD1({ upTo = Infinity } = {}) {
  const db = new DatabaseSync(':memory:');
  const dir = join(root, 'migrations');
  for (const f of readdirSync(dir).sort().slice(0, upTo)) db.exec(readFileSync(join(dir, f), 'utf8'));
  const statement = (sql) => ({
    args: [],
    bind(...a) {
      this.args = a.map((v) => (v === undefined ? null : v));
      return this;
    },
    async first() {
      return db.prepare(sql).get(...this.args) ?? null;
    },
    async all() {
      return { results: db.prepare(sql).all(...this.args) };
    },
    async run() {
      const info = db.prepare(sql).run(...this.args);
      return { success: true, meta: { changes: Number(info.changes) } };
    },
  });
  return {
    raw: db,
    prepare: statement,
    async batch(list) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of list) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

export function fakeR2() {
  const store = new Map();
  let n = 0;
  return {
    store,
    async get(key) {
      const o = store.get(key);
      if (!o) return null;
      const bytes = () => (typeof o.text === 'string' ? new TextEncoder().encode(o.text) : new Uint8Array(o.text));
      return {
        etag: o.etag,
        httpMetadata: o.meta,
        text: async () => (typeof o.text === 'string' ? o.text : new TextDecoder().decode(bytes())),
        arrayBuffer: async () => bytes().buffer.slice(bytes().byteOffset, bytes().byteOffset + bytes().byteLength),
      };
    },
    async put(key, text, opts = {}) {
      const cur = store.get(key);
      const c = opts.onlyIf;
      if (c?.etagMatches && cur?.etag !== c.etagMatches) return null;
      if (c?.etagDoesNotMatch === '*' && cur) return null;
      store.set(key, { text, etag: `e${++n}`, meta: opts.httpMetadata }); // `text` may also be bytes (profile photos)
      return { key };
    },
    async delete(keys) {
      for (const k of [].concat(keys)) store.delete(k);
    },
    async list({ prefix = '' } = {}) {
      return { objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false };
    },
  };
}

export function fakeMail() {
  const sent = [];
  return {
    sent,
    async send(message) {
      sent.push(message);
    },
    // The 6-digit code in the most recent email.
    lastCode: () => sent.at(-1)?.text.match(/Your code: (\d{6})/)?.[1],
  };
}

export function fakeEnv(extra = {}) {
  // WIKTIONARY_BASE points nowhere by default, so tests never reach the real Wiktionary (and pass offline).
  return { DB: fakeD1(), PROGRESS: fakeR2(), EMAIL: fakeMail(), WIKTIONARY_BASE: 'http://127.0.0.1:9', ...extra };
}

// A request the way the app sends one.
export function req(path, { method = 'POST', body, cookie, ip = '1.2.3.4' } = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, 'User-Agent': 'test' };
  if (cookie) headers.Cookie = cookie;
  return new Request(`https://parlons.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

export const cookieFrom = (res) => (res.headers.get('Set-Cookie') || '').split(';')[0];

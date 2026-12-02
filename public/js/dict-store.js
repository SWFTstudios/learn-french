// The dictionary on this device (IndexedDB), so a word looked up once opens instantly and
// offline, on a train or anywhere without signal. It holds three things: every entry you
// looked up yourself (kept), the app's most looked-up entries (downloaded from the shared
// library about once a day), and entries for words that have appeared on your screen,
// fetched quietly from the shared library in case you tap them later. None of this calls
// the AI: only a word nobody has ever looked up does, through /api/define.

const DB_NAME = 'parlons-dict';
const OLD_CACHE = 'parlons:dict:v1'; // the earlier localStorage cache, moved in once
const SYNC_AT = 'parlons:dict:synced';
const SYNC_EVERY = 20 * 3600 * 1000;
const KEEP_OTHERS = 5000; // entries you didn't look up yourself, newest kept

// Same key as the server (src/dictionary.js): one entry per word or phrase.
export const dictKey = (s) =>
  String(s ?? '')
    .normalize('NFC')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
export const contextKey = (key, sentence) => `${key}|${dictKey(sentence)}`;

// The part of an entry that is true of the word everywhere (no in-this-sentence line).
const general = ({ inContext, from, key, ...e }) => e;

// --- IndexedDB, with an in-memory stand-in where it isn't available ------------------------------

let dbp = null;
const memory = { entries: new Map(), contexts: new Map() };

function open() {
  dbp ||= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('entries', { keyPath: 'key' }).createIndex('at', 'at');
        db.createObjectStore('contexts', { keyPath: 'key' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = r.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }).then((db) => {
    if (db) migrate(db);
    return db;
  });
  return dbp;
}

const done = (req) => new Promise((resolve) => ((req.onsuccess = () => resolve(req.result)), (req.onerror = () => resolve(null))));
const finished = (tx) => new Promise((resolve) => ((tx.oncomplete = () => resolve(true)), (tx.onerror = tx.onabort = () => resolve(false))));

async function get(store, key) {
  const db = await open();
  if (!db) return memory[store].get(key) || null;
  try {
    return (await done(db.transaction(store).objectStore(store).get(key))) || null;
  } catch {
    return null;
  }
}

async function putAll(store, rows) {
  if (!rows.length) return;
  const db = await open();
  if (!db) return rows.forEach((r) => memory[store].set(r.key, r));
  try {
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const r of rows) os.put(r);
    await finished(tx);
  } catch {}
}

// --- Entries ------------------------------------------------------------------------------------

// { entry, mine, at } or null.
export const getEntry = (key) => get('entries', key);

// The in-this-sentence line: a string ('' if the AI had nothing to add), or null if unknown.
export async function getContext(ckey) {
  const row = await get('contexts', ckey);
  return row ? row.text : null;
}

// `mine`: you looked it up yourself, so it's never trimmed away.
export async function saveEntry(key, entry, { mine = true } = {}) {
  const old = mine ? null : await getEntry(key);
  await putAll('entries', [{ key, entry: general(entry), mine: mine || !!old?.mine, at: Date.now() }]);
}

export const saveContext = (ckey, text) => putAll('contexts', [{ key: ckey, text: text || '' }]);

// Which of these keys this device doesn't have yet.
export async function missing(keys) {
  const out = [];
  for (const k of keys) if (!(await getEntry(k))) out.push(k);
  return out;
}

// Entries from the shared library that aren't yours: keep any you already marked as yours.
async function saveShared(list) {
  const now = Date.now();
  const rows = [];
  for (const e of list) {
    const key = e.key || dictKey(e.word);
    if (!key) continue;
    const old = await getEntry(key);
    rows.push({ key, entry: general(e), mine: !!old?.mine, at: now });
  }
  await putAll('entries', rows);
}

async function trim() {
  const db = await open();
  if (!db) return;
  try {
    const os = db.transaction('entries', 'readwrite').objectStore('entries');
    const others = [];
    await new Promise((resolve) => {
      const cur = os.index('at').openCursor(null, 'prev');
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return resolve();
        if (!c.value.mine) others.push(c.primaryKey);
        c.continue();
      };
      cur.onerror = () => resolve();
    });
    for (const k of others.slice(KEEP_OTHERS)) os.delete(k);
  } catch {}
}

// --- Talking to the shared library (never the AI) -----------------------------------------------

const safeGet = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const safeSet = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

// Download the app's most looked-up entries, about once a day.
export async function syncPopular({ force = false } = {}) {
  if (!navigator.onLine) return 0;
  if (!force && Date.now() - Number(safeGet(SYNC_AT) || 0) < SYNC_EVERY) return 0;
  try {
    const res = await fetch('/api/dictionary/popular?limit=1500', { credentials: 'same-origin' });
    if (!res.ok) return 0;
    const { entries = [] } = await res.json();
    await saveShared(entries);
    await trim();
    safeSet(SYNC_AT, String(Date.now()));
    return entries.length;
  } catch {
    return 0;
  }
}

// Ask the shared library for words this device doesn't have yet.
export async function fetchShared(words) {
  const keys = await missing([...new Set(words.map(dictKey))].filter(Boolean));
  if (!keys.length || !navigator.onLine) return 0;
  try {
    const res = await fetch('/api/dictionary/lookup', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ words: keys.slice(0, 80) }),
    });
    if (!res.ok) return 0;
    const { entries = {} } = await res.json();
    await saveShared(Object.entries(entries).map(([key, e]) => ({ ...e, key })));
    return Object.keys(entries).length;
  } catch {
    return 0;
  }
}

// --- The earlier localStorage cache ---------------------------------------------------------------

function migrate(db) {
  const raw = safeGet(OLD_CACHE);
  if (!raw) return;
  try {
    const all = JSON.parse(raw) || {};
    const entries = [];
    const contexts = [];
    for (const [k, e] of Object.entries(all)) {
      const [w, ctx = ''] = k.split('|');
      const key = dictKey(w);
      if (!key || !e) continue;
      entries.push({ key, entry: general(e), mine: true, at: Date.now() });
      if (ctx && ctx.length < 200 && e.inContext) contexts.push({ key: contextKey(key, ctx), text: e.inContext });
    }
    const tx = db.transaction(['entries', 'contexts'], 'readwrite');
    for (const r of entries) tx.objectStore('entries').put(r);
    for (const r of contexts) tx.objectStore('contexts').put(r);
    tx.oncomplete = () => {
      try {
        localStorage.removeItem(OLD_CACHE);
      } catch {}
    };
  } catch {}
}

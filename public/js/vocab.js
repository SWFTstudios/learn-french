// The learner's vocabulary: every French word they have used, learned or imported.
// It lives in state.vocab as word → [times used, last used, first seen, source] and syncs
// with the rest of their progress. It is also the on-device word bank that offline
// conversation practice will be built from.
//
// Sources: 'u' used it in a chat or speaking test, 'l' learned it in a lesson, 'i' imported it.

import { state, save } from './store.js';
import { noteUse } from './knowledge.js';

const WORD = /[a-zàâäçéèêëîïôöùûüÿœæ]+(?:[-'’][a-zàâäçéèêëîïôöùûüÿœæ]+)*/gi;
// Elided articles and pronouns (l'ami, j'ai, qu'il): count the word that follows, not the l' or j'.
const ELISION = /^(?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu|quoiqu)['’]/i;

// The one-letter words of French; every other single letter is noise.
const ONE_LETTER = new Set(['a', 'à', 'y', 'ô']);

export function tokenize(text) {
  const out = [];
  for (const raw of String(text || '').toLowerCase().match(WORD) || []) {
    let w = raw;
    while (ELISION.test(w)) w = w.replace(ELISION, '');
    w = w.replace(/’/g, "'");
    if ((w.length >= 2 || ONE_LETTER.has(w)) && w.length <= 30 && !/^[-']/.test(w)) out.push(w);
  }
  return out;
}

const RANK = { u: 3, l: 2, i: 1 };

// Add the words in `text` to the vocabulary. Returns how many were new.
export function recordVocab(text, source = 'u', now = Date.now(), { saveNow = true } = {}) {
  const words = tokenize(text);
  if (!words.length) return 0;
  state.vocab ||= {};
  let added = 0;
  for (const w of words) {
    const cur = Object.prototype.hasOwnProperty.call(state.vocab, w) ? state.vocab[w] : null;
    if (!cur) {
      state.vocab[w] = [source === 'i' ? 0 : 1, now, now, source];
      added += 1;
    } else {
      if (source !== 'i') cur[0] += 1;
      cur[1] = Math.max(cur[1], now);
      if ((RANK[source] || 0) > (RANK[cur[3]] || 0)) cur[3] = source;
    }
  }
  if (source !== 'i') noteUse(words, source, now);
  if (saveNow) save();
  return added;
}

export const vocabSize = () => Object.keys(state.vocab || {}).length;
export const vocabCount = (source) => Object.values(state.vocab || {}).filter((v) => v[3] === source).length;

// The words used most, for a quick look and for offline practice.
export function topWords(limit = 50) {
  return Object.entries(state.vocab || {}).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1]).slice(0, limit).map(([w]) => w);
}

// A rough guide to level from how many different French words someone knows. Verb forms
// count separately, so these bands are generous; the placement conversation is the real test.
export function estimateLevel(words) {
  if (words < 1500) return 'A2';
  if (words < 3500) return 'B1';
  if (words < 6500) return 'B2';
  return 'C1';
}

// --- CSV ---------------------------------------------------------------------------------

// A small CSV/TSV reader: quoted fields, doubled quotes, commas, semicolons or tabs.
export function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] || '';
  const sep = [',', ';', '\t'].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') (field += '"', i++);
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) (row.push(field), (field = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const FRENCH_HEADERS = /^(french|français|francais|fr|word|mot|term|front|phrase|expression|vocab(ulary)?)$/i;
const MEANING_HEADERS = /^(english|anglais|en|meaning|translation|traduction|back|definition|definitions?)$/i;

// Read a word list from a CSV, a spreadsheet export, an Anki export or a plain text file
// (one word or phrase per line). Returns the entries found; nothing is saved yet.
export function readWordList(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  let fr = 0;
  let en = rows[0].length > 1 ? 1 : -1;
  const head = rows[0].map((h) => h.trim());
  const hasHeader = head.some((h) => FRENCH_HEADERS.test(h) || MEANING_HEADERS.test(h));
  if (hasHeader) {
    const f = head.findIndex((h) => FRENCH_HEADERS.test(h));
    const m = head.findIndex((h) => MEANING_HEADERS.test(h));
    fr = f >= 0 ? f : 0;
    en = m >= 0 ? m : head.length > 1 ? (fr === 0 ? 1 : 0) : -1;
  }
  const entries = [];
  for (const row of hasHeader ? rows.slice(1) : rows) {
    const phrase = (row[fr] || '').replace(/<[^>]+>/g, '').trim();
    if (!phrase || phrase.length > 200) continue;
    entries.push({ fr: phrase, en: en >= 0 ? (row[en] || '').replace(/<[^>]+>/g, '').trim().slice(0, 200) : '' });
  }
  return entries.slice(0, 20000);
}

// Fill the vocabulary from an imported list. Phrases with a meaning also go to the notebook
// so they can be practised. Returns what was added and a suggested level.
export function importWordList(entries, now = Date.now()) {
  const before = vocabSize();
  let notebook = 0;
  state.notebook ||= [];
  const have = new Set(state.notebook.map((n) => n.fr.toLowerCase()));
  for (const e of entries) {
    recordVocab(e.fr, 'i', now, { saveNow: false });
    if (e.en && /\s/.test(e.fr) && notebook < 300 && !have.has(e.fr.toLowerCase())) {
      state.notebook.unshift({ id: `mine.${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`, fr: e.fr, en: e.en, fn: '', context: '', note: '', source: 'import', created: now });
      have.add(e.fr.toLowerCase());
      notebook += 1;
    }
  }
  save();
  const total = vocabSize();
  return { entries: entries.length, newWords: total - before, total, notebook, suggestedLevel: estimateLevel(total) };
}

const csvCell = (v) => (/[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const dayOf = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');
const SOURCE_NAME = { u: 'used', l: 'learned', i: 'imported' };

export function vocabCsv() {
  const rows = Object.entries(state.vocab || {}).sort((a, b) => b[1][0] - a[1][0] || a[0].localeCompare(b[0], 'fr'));
  return ['word,times_used,last_used,first_seen,source', ...rows.map(([w, [n, last, first, src]]) => [w, n, dayOf(last), dayOf(first), SOURCE_NAME[src] || ''].map(csvCell).join(','))].join('\n') + '\n';
}

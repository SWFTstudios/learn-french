// What the learner knows: every French word (and, through practice cards, every phrase)
// gets one of three levels, filled in behind the scenes and correctable by hand.
//
//   KNOWN  "Known"          used it yourself several times, mastered it, or placement says so
//   SOME   "Getting there"  met it in a lesson, used it once or twice, or looked it up again
//   NEW    "New to you"     looked it up, or missed it in practice
//
// state.know: word → [level, when, why, english, uses since the level was set]
// Words with no entry fall back to state.vocab (see vocab.js): used 3+ times → KNOWN,
// otherwise SOME.

import { state, save } from './store.js';
import { tokenize } from './vocab.js';
import { isMastered } from './srs.js';
import { COMMON_WORDS, BAND_ORDER } from './data/common-words.js';

export const NEW = 0;
export const SOME = 1;
export const KNOWN = 2;
export const LEVEL_NAME = ['New to you', 'Getting there', 'Known'];
export const LEVEL_KEY = ['new', 'some', 'known'];
const WHY = {
  look: 'Looked it up',
  miss: 'Missed it in practice',
  use: 'You used it',
  learn: 'Got it right in a lesson',
  place: 'From your placement',
  you: 'Set by you',
};
export const whyText = (code) => WHY[code] || '';

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const key = (w) => String(w || '').toLowerCase().replace(/’/g, "'").trim();

// The learner's level for one word, or null if they've never met it.
export function wordLevel(word, s = state) {
  const w = key(word);
  const k = s.know && own(s.know, w) ? s.know[w] : null;
  if (k) return k[0];
  const v = s.vocab && own(s.vocab, w) ? s.vocab[w] : null;
  if (!v) return null;
  return v[3] === 'u' && v[0] >= 3 ? KNOWN : SOME;
}

export function setWord(word, level, why, { en, now = Date.now(), saveNow = true } = {}) {
  const w = key(word);
  if (!w || w.length > 40) return;
  state.know ||= {};
  const cur = own(state.know, w) ? state.know[w] : null;
  state.know[w] = [level, now, why, en || cur?.[3] || '', 0];
  if (saveNow) save();
}

// Keep the English gloss the dictionary found, without changing the level.
export function setEnglish(word, en) {
  const k = state.know?.[key(word)];
  if (k && en && k[3] !== en) {
    k[3] = String(en).slice(0, 80);
    save();
  }
}

// Looking a word up says you don't (fully) know it.
export function noteLookup(word, en) {
  const lvl = wordLevel(word);
  setWord(word, lvl === KNOWN ? SOME : NEW, 'look', { en });
}

// Words you used or got right move up: one good use lifts NEW to SOME; three uses after
// that lift SOME to KNOWN. Called by recordVocab.
export function noteUse(words, source, now = Date.now()) {
  if (!state.know) return;
  for (const w of words) {
    const k = own(state.know, w) ? state.know[w] : null;
    if (!k || k[0] === KNOWN) continue;
    k[4] = (k[4] || 0) + 1;
    const why = source === 'u' ? 'use' : 'learn';
    if (k[0] === NEW) state.know[w] = [SOME, now, why, k[3], 0];
    else if (k[4] >= 3 && source === 'u') state.know[w] = [KNOWN, now, why, k[3], 0];
  }
}

// A miss in practice: the words of a single-word item drop to NEW (or KNOWN to SOME).
export function noteMiss(text) {
  const words = tokenize(text);
  if (words.length !== 1) return;
  const lvl = wordLevel(words[0]);
  setWord(words[0], lvl === KNOWN ? SOME : NEW, 'miss');
}

// After a placement: bands below the learner's level are known, their own band is
// "getting there". Words the learner already has a level for are left alone.
export function seedFromPlacement(level, now = Date.now()) {
  const order = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const at = order.indexOf(String(level || '').toUpperCase());
  if (at < 0) return 0;
  state.know ||= {};
  let n = 0;
  for (const band of BAND_ORDER) {
    const b = order.indexOf(band);
    const lvl = b < at ? KNOWN : b === at ? SOME : null;
    if (lvl == null) continue;
    for (const raw of COMMON_WORDS[band]) {
      for (const w of tokenize(raw)) {
        if (own(state.know, w)) continue;
        state.know[w] = [lvl, now, 'place', '', 0];
        n += 1;
      }
    }
  }
  state.knowSeeded = level;
  save();
  return n;
}

// Every word the learner has a level for, with what we know about it.
export function wordList(s = state) {
  const out = new Map();
  for (const [w, v] of Object.entries(s.vocab || {})) out.set(w, { word: w, level: wordLevel(w, s), at: v[1], why: v[3] === 'u' ? 'use' : v[3] === 'l' ? 'learn' : '', uses: v[0], en: '' });
  for (const [w, k] of Object.entries(s.know || {})) out.set(w, { ...(out.get(w) || { word: w, uses: 0 }), level: k[0], at: k[1], why: k[2], en: k[3] || '' });
  return [...out.values()];
}

// Phrases: course items and notebook lines you have practised or met, levelled from
// their review cards (mastered → KNOWN, reviewed → SOME, added or missed → NEW).
export function phraseLevel(card, evidence) {
  if (card && isMastered(card)) return KNOWN;
  if (card && card.reps > 0 && !(card.lapses > 0 && card.interval <= 1)) return SOME;
  if (card || evidence) return NEW;
  return null;
}

export function counts(list) {
  const c = [0, 0, 0];
  for (const x of list) if (x.level != null) c[x.level] += 1;
  return c;
}

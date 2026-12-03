// Your rewrites as flashcards. When you rewrite a message in a friend chat until the coach finds
// nothing to fix, the app keeps two versions of one thought: how you first put it together, and
// how it is actually said. Side by side they are a lesson about your own habits, so each pair
// becomes a review card: the front is what you first wrote, and you say it again as natural
// spoken French; the back shows your perfect version and exactly what changed.
//
// Pure functions, shared by the Worker (GET /api/friends/rewrites, src/social.js) and the app
// (the cards and the Practice player); tested in tests/rewrites.test.js.

import { presentFeedback, isPerfect, KIND_LABEL } from './tips.js';

export const MAX_REWRITES = 200; // pairs kept (newest first)
export const PREFIX = 'rw.'; // card ids: rw.<message id>

const clip = (v, n = 600) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const same = (a, b) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

// One message as a card's data, or null when it doesn't make one: it was never rewritten, or the
// latest version isn't 100% yet (or hasn't been coached), or the rewrite changed nothing but
// capitals. `coach` is the stored coach JSON: `feedback` is about the current words and `was` about
// the first version.
export function rewritePair({ id, original, text, coach, at = null, editedAt = null, to = null }) {
  const first = clip(original);
  const perfect = clip(text);
  if (!id || !first || !perfect || same(first, perfect)) return null;
  const now = presentFeedback(perfect, coach?.feedback);
  if (!now || !isPerfect(now.pct)) return null;
  const was = coach?.was ? presentFeedback(first, coach.was) : null;
  return {
    id: `${PREFIX}${id}`,
    original: first,
    perfect,
    fixes: (was?.issues || []).map(({ wrong, fix, why, kind, start, end }) => ({ wrong, fix, why, kind, start, end })),
    firstPct: was ? was.pct : null,
    natural: was?.natural || '',
    at,
    editedAt,
    to: to ? clip(to, 40) : null,
  };
}

// A pair as an item the Practice player can schedule and ask.
export const rewriteItem = (p) => ({
  id: p.id,
  kind: 'rewrite',
  fr: p.perfect,
  en: '',
  original: p.original,
  fixes: Array.isArray(p.fixes) ? p.fixes : [],
  firstPct: p.firstPct ?? null,
  to: p.to || null,
  at: p.at || null,
  reg: 'cour',
  ex: null,
  note: '',
});

export const kindLabel = (k) => KIND_LABEL[k] || 'Grammar';

// --- What changed, word by word ---------------------------------------------------------------------
// For the back of the card (and for pairs the coach never explained): the first version with the
// words that went struck through, and the perfect version with the words that came in marked.
// Words are compared without capitals, accents or punctuation, so "Ça" and "ca," match.

const TOKEN = /\s+|[^\s]+/g;
const exact = (w) => w.normalize('NFC').toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}']/gu, '');
const key = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}']/gu, '');

export function wordDiff(before, after) {
  const a = String(before ?? '').match(TOKEN) || [];
  const b = String(after ?? '').match(TOKEN) || [];
  const wa = a.map((t, i) => [t, i]).filter(([t]) => t.trim());
  const wb = b.map((t, i) => [t, i]).filter(([t]) => t.trim());
  // Longest common subsequence of the words (messages are short: at most 600 characters).
  const n = wa.length;
  const m = wb.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = key(wa[i][0]) === key(wb[j][0]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const keptA = new Set();
  const keptB = new Set();
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (key(wa[i][0]) === key(wb[j][0])) {
      // Matched, but an accent changed ("ca" → "ça", "fatigue" → "fatigué"): that still shows.
      if (exact(wa[i][0]) === exact(wb[j][0])) (keptA.add(wa[i][1]), keptB.add(wb[j][1]));
      i++;
      j++;
    }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  const parts = (tokens, kept, flag) =>
    tokens.map((t, i) => (t.trim() && !kept.has(i) ? { text: t, [flag]: true } : { text: t }));
  const before_ = parts(a, keptA, 'gone');
  const after_ = parts(b, keptB, 'added');
  return { before: before_, after: after_, changed: before_.some((p) => p.gone) || after_.some((p) => p.added) };
}

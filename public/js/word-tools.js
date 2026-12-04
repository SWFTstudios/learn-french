// Sorting, filtering and picking words: shared by My words (your own list) and a friend's
// words (their list, on their profile). Pure functions, so the rules are easy to test.
//
// A word here is any of { word | fr | w, en, level, at, uses, why, source }.

export const SORTS = {
  level: 'Level',
  newest: 'Newest',
  oldest: 'Oldest',
  az: 'A to Z',
  used: 'Most used',
};

// How many words one shared list can carry (the Worker keeps the same cap: LIMITS.shareWords).
export const SHARE_MAX = 200;

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const textOf = (x) => x.word ?? x.fr ?? x.w ?? '';
const collator = typeof Intl !== 'undefined' ? new Intl.Collator('fr', { sensitivity: 'base' }) : null;
const alpha = (a, b) => (collator ? collator.compare(textOf(a), textOf(b)) : norm(textOf(a)).localeCompare(norm(textOf(b))));

// Returns a new array; the input is left alone. Ties fall back to A to Z so the order is stable.
export function sortWords(list, by = 'level') {
  const out = [...list];
  const cmp = {
    level: (a, b) => (a.level ?? 9) - (b.level ?? 9) || (b.at || 0) - (a.at || 0),
    newest: (a, b) => (b.at || 0) - (a.at || 0),
    oldest: (a, b) => (a.at || Infinity) - (b.at || Infinity),
    az: () => 0,
    used: (a, b) => (b.uses || 0) - (a.uses || 0) || (b.at || 0) - (a.at || 0),
  }[by] || (() => 0);
  return out.sort((a, b) => cmp(a, b) || alpha(a, b));
}

// level: one level or null for all. source: a `why` code (words) or a source name (phrases), or ''.
// term: matched against the French and the English, ignoring case and accents.
export function filterWords(list, { level = null, source = '', term = '' } = {}) {
  const t = norm(term.trim());
  return list.filter(
    (x) =>
      (level == null || x.level === level) &&
      (!source || (x.why ?? x.source ?? '') === source) &&
      (!t || norm(`${textOf(x)} ${x.en || ''}`).includes(t)),
  );
}

// The sources present in a list, most common first, for the filter menu: [[code, count]].
export function sourcesIn(list) {
  const n = new Map();
  for (const x of list) {
    const s = x.why ?? x.source ?? '';
    if (s) n.set(s, (n.get(s) || 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1]);
}

// The words to share from a selection: { fr, en }, no repeats (case-insensitive), at most `max`.
export function toShare(list, max = SHARE_MAX) {
  const seen = new Set();
  const out = [];
  for (const x of list) {
    const fr = String(textOf(x)).trim();
    if (!fr || seen.has(fr.toLowerCase())) continue;
    seen.add(fr.toLowerCase());
    out.push({ fr, en: x.en || '' });
    if (out.length >= max) break;
  }
  return out;
}

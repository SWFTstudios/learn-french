// Friend progress: a small, shareable summary of a learner's progress. Pure functions,
// shared by the Worker (which works the summary out when a learner syncs and keeps it in D1)
// and the app (which shows it). Only these numbers ever reach a friend: never the notebook,
// chats, words themselves or anything else in the progress document.
//
//   summarizeProgress(state, today)  → the row stored when a learner syncs
//   presentProgress(row, today)      → what a friend sees, aged to the viewer's day
//
// Days are the learner's local calendar days ('YYYY-MM-DD'), the keys of `state.days`.
// The streak follows `streak()` in store.js: today not practised yet doesn't break it.

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const toMs = (day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
export const isDay = (v) => typeof v === 'string' && DAY_RE.test(v) && !Number.isNaN(toMs(v)) && new Date(toMs(v)).toISOString().slice(0, 10) === v;
export const addDays = (day, n) => new Date(toMs(day) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((toMs(to) - toMs(from)) / DAY_MS);
export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

// The day a device says it is. Anywhere on Earth the local date is within a day of UTC's;
// anything else (a wrong clock, a made-up value) falls back to the UTC date.
export function clientDay(raw, now = Date.now()) {
  const utc = utcDay(now);
  return isDay(raw) && Math.abs(daysBetween(utc, raw)) <= 1 ? raw : utc;
}

const practised = (days, day) => isObj(days) && own(days, day) && Number(days[day]) > 0;

// The learner's level: their latest placement result, or the level they chose.
export function levelOf(state) {
  const placed = (Array.isArray(state?.placements) ? state.placements : [])
    .filter((p) => isObj(p) && LEVELS.includes(p.report?.level))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0];
  if (placed) return placed.report.level;
  const chosen = state?.settings?.level;
  return LEVELS.includes(chosen) ? chosen : null;
}

// Words at "Known" in My words (same rules as wordLevel() in knowledge.js).
export function knownWords(state) {
  const know = isObj(state?.know) ? state.know : {};
  const vocab = isObj(state?.vocab) ? state.vocab : {};
  let n = 0;
  for (const w of Object.keys(know)) if (Array.isArray(know[w]) && know[w][0] === 2) n += 1;
  for (const w of Object.keys(vocab)) {
    if (own(know, w)) continue;
    const v = vocab[w];
    if (Array.isArray(v) && v[3] === 'u' && Number(v[0]) >= 3) n += 1;
  }
  return n;
}

export const sharesProgress = (state) => state?.settings?.shareProgress !== false;
// "Share my words with friends": only ever while progress is shared too.
export const sharesWords = (state) => sharesProgress(state) && state?.settings?.shareWords !== false;

export const WORD_LIST_MAX = 600;

// The words friends can browse: from My words (same levels as wordList() in knowledge.js),
// newest first, at most WORD_LIST_MAX. Each is [word, level 0–2, english, when].
export function sharedWords(state) {
  const know = isObj(state?.know) ? state.know : {};
  const vocab = isObj(state?.vocab) ? state.vocab : {};
  const out = new Map();
  for (const w of Object.keys(vocab)) {
    const v = vocab[w];
    if (!Array.isArray(v)) continue;
    out.set(w, [w, v[3] === 'u' && Number(v[0]) >= 3 ? 2 : 1, '', Number(v[1]) || 0]);
  }
  for (const w of Object.keys(know)) {
    const k = know[w];
    if (!Array.isArray(k) || ![0, 1, 2].includes(k[0])) continue;
    out.set(w, [w, k[0], String(k[3] || '').slice(0, 80), Number(k[1]) || 0]);
  }
  const all = [...out.values()].filter((e) => e[0].length <= 40);
  all.sort((a, b) => b[3] - a[3] || (a[0] < b[0] ? -1 : 1));
  return { words: all.slice(0, WORD_LIST_MAX), total: all.length };
}

// Streak lengths worth telling friends about.
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 150, 200, 365, 500, 1000];
const MAX_XP_EVENT = 5000;

// What changed between two progress summaries, as items for friends' activity feed:
//   { kind: 'xp', day, xp }   { kind: 'words', day, n, words }   { kind: 'level', day, level }
//   { kind: 'streak', day, days }
// Nothing the first time (no earlier summary to compare with) or while sharing is off.
// `prevWords` / `nextWords`: the shared word lists, to name the newly known words.
export function progressEvents(prev, next, { prevWords = null, nextWords = null } = {}) {
  if (!prev || !next || !prev.share || !next.share || !isDay(prev.asOf) || !isDay(next.asOf)) return [];
  const out = [];
  const day = next.asOf;
  const prevWeek = Array.isArray(prev.week) ? prev.week : [];
  const nextWeek = Array.isArray(next.week) ? next.week : [];
  let xp = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(day, i - 6);
    const back = daysBetween(d, prev.asOf); // how many days before the earlier summary's day
    if (back > 6) continue; // older than the earlier summary saw: can't tell what's new
    const before = back < 0 ? 0 : Math.max(0, Number(prevWeek[6 - back]) || 0);
    xp += Math.max(0, (Number(nextWeek[i]) || 0) - before);
  }
  if (xp > 0) out.push({ kind: 'xp', day, xp: Math.min(MAX_XP_EVENT, Math.round(xp)) });

  const gained = (Number(next.known) || 0) - (Number(prev.known) || 0);
  if (gained > 0) {
    let words = [];
    if (Array.isArray(nextWords)) {
      const before = new Set((prevWords || []).filter((e) => e[1] === 2).map((e) => e[0]));
      words = nextWords.filter((e) => e[1] === 2 && !before.has(e[0])).slice(0, Math.min(gained, 12)).map((e) => e[0]);
    }
    out.push({ kind: 'words', day, n: gained, words });
  }

  const from = LEVELS.indexOf(prev.level);
  const to = LEVELS.indexOf(next.level);
  if (from >= 0 && to > from) out.push({ kind: 'level', day, level: next.level });

  const run = Number(next.run) || 0;
  const was = Number(prev.run) || 0;
  const hit = STREAK_MILESTONES.filter((m) => was < m && run >= m).at(-1);
  if (hit && next.lastDay && daysBetween(next.lastDay, day) <= 1) out.push({ kind: 'streak', day, days: hit });
  return out;
}

// The summary worked out at sync time. `today` is the learner's local day.
export function summarizeProgress(state, today) {
  const days = isObj(state?.days) ? state.days : {};
  const share = sharesProgress(state);
  // Practised days up to today (another device's clock may be ahead: ignore the future).
  const active = Object.keys(days).filter((d) => isDay(d) && d <= today && Number(days[d]) > 0).sort();
  const lastDay = active.at(-1) || null;
  let run = 0;
  if (lastDay) for (let d = lastDay; practised(days, d); d = addDays(d, -1)) run += 1;
  let best = 0;
  let cur = 0;
  for (let i = 0; i < active.length; i++) {
    cur = i && daysBetween(active[i - 1], active[i]) === 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
  }
  const week = [];
  for (let i = 6; i >= 0; i--) week.push(Math.max(0, Math.round(Number(days[addDays(today, -i)]) || 0)));
  const row = { share, asOf: today, lastDay, run, best, level: levelOf(state), week, known: knownWords(state) };
  // Sharing off: keep nothing but the choice itself.
  return share ? row : { share: false, asOf: today, lastDay: null, run: 0, best: 0, level: null, week: [0, 0, 0, 0, 0, 0, 0], known: 0 };
}

// What a friend sees on `today` (their own day). A summary computed on an earlier day is
// aged: the streak ends if a day was missed since, and the week moves on. If the learner is
// a day ahead (another time zone), their own day is used.
export function presentProgress(row, today) {
  if (!row || !row.share || !isDay(row.asOf)) return null;
  const day = isDay(today) && today > row.asOf ? today : row.asOf;
  const stored = Array.isArray(row.week) ? row.week : [];
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(day, -i);
    const back = daysBetween(d, row.asOf); // 0 = the summary's own day
    week.push({ day: d, xp: back >= 0 && back <= 6 ? Math.max(0, Number(stored[6 - back]) || 0) : 0 });
  }
  const alive = row.lastDay && isDay(row.lastDay) && daysBetween(row.lastDay, day) <= 1;
  const streak = alive ? Number(row.run) || 0 : 0;
  return {
    streak,
    best: Math.max(Number(row.best) || 0, streak),
    level: LEVELS.includes(row.level) ? row.level : null,
    weekXp: week.reduce((n, d) => n + d.xp, 0),
    week: week.map((d) => ({ day: d.day, on: d.xp > 0 })),
    today: week[6].xp > 0, // practised on their latest day
    known: Math.max(0, Number(row.known) || 0),
    lastDay: row.lastDay || null,
  };
}

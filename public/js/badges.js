// Badges, weekly challenges and stars (✦).
//
//   badges      each one counts something you did (longest streak, words known, perfect
//               messages…) and has tiers: Bronze, Silver, Gold, Platinum, Diamond, Legend, Myth.
//   challenges  three new ones every Monday (one easy, one medium, one hard), picked the same way
//               on every device, so there's nothing to store or sync.
//   stars ✦     tokens: every badge tier and every finished challenge earns some. They buy the
//               rarest colorways (see colorways.js). Spent stars are recorded in the ledger.
//
// Everything here is worked out from the progress you already have (days, study time, chats,
// scenes…), so it syncs and merges for free and can never be lost. Pure functions (tested).

const DAY = 86_400_000;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const dayKey = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const keyTime = (k) => Date.parse(`${k}T12:00:00Z`);
const keyAdd = (k, n) => new Date(keyTime(k) + n * DAY).toISOString().slice(0, 10);
const weekday = (k) => new Date(keyTime(k)).getUTCDay(); // 0 = Sunday
export const weekStart = (k) => keyAdd(k, -((weekday(k) + 6) % 7)); // that week's Monday

export const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Legend', 'Myth'];
export const TIER_STARS = [1, 2, 3, 5, 8, 13, 21];
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

// realm: mind (what you know), body (the daily habit), spirit (showing up for real conversations)
export const BADGES = [
  { id: 'streak', name: 'Flamme', what: 'Longest streak', unit: 'days in a row', realm: 'body', icon: 'flame', goals: [3, 7, 14, 30, 60, 100, 365] },
  { id: 'days', name: 'Habitude', what: 'Days with French', unit: 'days', realm: 'body', icon: 'calendar', goals: [5, 20, 50, 100, 200, 365, 730] },
  { id: 'minutes', name: 'Temps', what: 'Minutes in French', unit: 'minutes', realm: 'body', icon: 'clock', goals: [30, 120, 300, 600, 1500, 3000, 6000] },
  { id: 'goal', name: 'Objectif', what: 'Days you hit 30 XP', unit: 'days', realm: 'body', icon: 'target', goals: [1, 7, 30, 100, 250, 500] },
  { id: 'weekends', name: 'Week-end', what: 'Weekends with French on both days', unit: 'weekends', realm: 'body', icon: 'sun', goals: [1, 4, 12, 26, 52] },
  { id: 'xp', name: 'Élan', what: 'XP earned', unit: 'XP', realm: 'mind', icon: 'bolt', goals: [100, 500, 1000, 2500, 5000, 10000, 25000] },
  { id: 'words', name: 'Lexique', what: 'Words you know', unit: 'words', realm: 'mind', icon: 'book', goals: [50, 150, 300, 600, 1200, 2500, 5000] },
  { id: 'phrases', name: 'Répertoire', what: 'Phrases learned', unit: 'phrases', realm: 'mind', icon: 'layers', goals: [10, 40, 100, 250, 500, 1000] },
  { id: 'perfect', name: 'Sans faute', what: 'Perfect messages', unit: 'messages', realm: 'mind', icon: 'sparkle', goals: [1, 10, 50, 150, 400, 1000] },
  { id: 'level', name: 'Niveau', what: 'Placement level', unit: '', realm: 'mind', icon: 'trophy', goals: [3, 4, 5, 6], show: (n) => CEFR[n - 1] || '—' },
  { id: 'chats', name: 'Bavard', what: 'Conversations held', unit: 'conversations', realm: 'spirit', icon: 'coach', goals: [1, 5, 20, 50, 120, 300] },
  { id: 'scenes', name: 'Sur scène', what: 'Scenes played', unit: 'scenes', realm: 'spirit', icon: 'go', goals: [1, 10, 30, 75, 150, 300] },
  { id: 'dialogues', name: 'Oreille', what: 'Dialogues explored', unit: 'dialogues', realm: 'spirit', icon: 'dialogue', goals: [1, 5, 15, 30] },
  { id: 'challenges', name: 'Défis', what: 'Weekly challenges done', unit: 'challenges', realm: 'spirit', icon: 'star', goals: [1, 5, 15, 40, 100, 250] },
  { id: 'comeback', name: 'Retour', what: 'Came back after a week away', unit: 'times', realm: 'spirit', icon: 'back', goals: [1, 3] },
  { id: 'freeze', name: 'Sauvé', what: 'Streaks saved by a freeze', unit: 'times', realm: 'spirit', icon: 'snow', goals: [1, 5, 15] },
];
export const BADGE_BY_ID = new Map(BADGES.map((b) => [b.id, b]));
export const REALMS = [
  { id: 'mind', name: 'Mind', blurb: 'What French you carry with you.' },
  { id: 'body', name: 'Body', blurb: 'The daily habit, minute by minute.' },
  { id: 'spirit', name: 'Spirit', blurb: 'Showing up, speaking up, coming back.' },
];

// --- Weekly challenges ---------------------------------------------------------------------

export const CHALLENGES = [
  { id: 'days4', level: 0, text: 'Practise on 4 days', goal: 4, of: (w) => w.active },
  { id: 'xp150', level: 0, text: 'Earn 150 XP', goal: 150, of: (w) => w.xp },
  { id: 'min30', level: 0, text: 'Spend 30 minutes in French', goal: 30, of: (w) => w.minutes },
  { id: 'chat1', level: 0, text: 'Hold a conversation', goal: 1, of: (w) => w.chats },
  { id: 'weekend', level: 1, text: 'Practise on Saturday and Sunday', goal: 2, of: (w) => w.weekend },
  { id: 'big3', level: 1, text: 'Earn 30+ XP on 3 days', goal: 3, of: (w) => w.big },
  { id: 'chat2', level: 1, text: 'Hold 2 conversations', goal: 2, of: (w) => w.chats },
  { id: 'scene3', level: 1, text: 'Play 3 different scenes', goal: 3, of: (w) => w.scenes },
  { id: 'min60', level: 1, text: 'Spend 60 minutes in French', goal: 60, of: (w) => w.minutes },
  { id: 'perfect3', level: 2, text: 'Send 3 perfect messages', goal: 3, of: (w) => w.perfect },
  { id: 'days7', level: 2, text: 'Practise every day this week', goal: 7, of: (w) => w.active },
  { id: 'xp500', level: 2, text: 'Earn 500 XP', goal: 500, of: (w) => w.xp },
  { id: 'min120', level: 2, text: 'Spend 2 hours in French', goal: 120, of: (w) => w.minutes },
];
export const CHALLENGE_STARS = [1, 2, 3];
export const CHALLENGE_LEVEL = ['Easy', 'Medium', 'Hard'];

const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

// The three challenges for the week starting on Monday `monday`: one of each level.
export function challengesFor(monday) {
  return [0, 1, 2].map((lvl) => {
    const pool = CHALLENGES.filter((c) => c.level === lvl);
    return pool[hash(`${monday}:${lvl}`) % pool.length];
  });
}

// --- What you've done, day by day ----------------------------------------------------------

const userMessages = (chat) => (Array.isArray(chat?.messages) ? chat.messages.filter((m) => m?.role === 'user') : []);
const isPerfect = (m) => m?.fb?.feedback?.verdict === 'great';

function allChats(s) {
  const list = [...(Array.isArray(s.conversations) ? s.conversations : [])];
  if (isObj(s.chats)) list.push(...Object.values(s.chats));
  return list.filter(isObj);
}

// Per-day tallies of the things that carry a time: perfect messages, conversations, scenes.
function perDay(s) {
  const out = {};
  const bump = (t, k) => {
    if (!t) return;
    const d = dayKey(new Date(num(t)));
    (out[d] ||= { perfect: 0, chats: 0, scenes: 0 })[k] += 1;
  };
  for (const c of allChats(s)) {
    const mine = userMessages(c);
    if (mine.length >= 3) bump(c.startedAt || mine[0].at, 'chats');
    for (const m of mine) if (isPerfect(m)) bump(m.at || c.startedAt, 'perfect');
  }
  if (isObj(s.scenes)) for (const sc of Object.values(s.scenes)) bump(sc?.at, 'scenes');
  return out;
}

const activeDays = (s) => (isObj(s.days) ? Object.keys(s.days).filter((k) => num(s.days[k]) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(k)).sort() : []);

function bestStreak(s, active) {
  const covered = new Set([...active, ...Object.keys(isObj(s.frozen) ? s.frozen : {})]);
  const keys = [...covered].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of keys) {
    if (prev === null || keyAdd(prev, 1) !== k) run = 0;
    if (num(s.days?.[k]) > 0) run += 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

function wordsKnown(s) {
  const know = isObj(s.know) ? s.know : {};
  let n = Object.values(know).filter((v) => Array.isArray(v) && v[0] === 2).length;
  if (isObj(s.vocab)) for (const [w, v] of Object.entries(s.vocab)) if (!Object.prototype.hasOwnProperty.call(know, w) && Array.isArray(v) && v[3] === 'u' && num(v[0]) >= 3) n += 1;
  return n;
}

function weekStats(s, monday, tallies) {
  const w = { active: 0, xp: 0, minutes: 0, big: 0, weekend: 0, chats: 0, scenes: 0, perfect: 0 };
  for (let i = 0; i < 7; i++) {
    const k = keyAdd(monday, i);
    const xp = num(s.days?.[k]);
    if (xp > 0) w.active += 1;
    if (xp >= 30) w.big += 1;
    if (xp > 0 && i >= 5) w.weekend += 1;
    w.xp += Math.max(0, xp);
    w.minutes += Math.max(0, num(s.studyTime?.[k]));
    const t = tallies[k];
    if (t) {
      w.chats += t.chats;
      w.scenes += t.scenes;
      w.perfect += t.perfect;
    }
  }
  w.minutes = Math.floor(w.minutes);
  return w;
}

// One week's challenges with your progress: [{ ...challenge, have, done, stars }].
function weekChallenges(s, monday, tallies) {
  const w = weekStats(s, monday, tallies);
  return challengesFor(monday).map((c) => {
    const have = Math.min(c.goal, c.of(w));
    return { ...c, have, done: have >= c.goal, stars: CHALLENGE_STARS[c.level] };
  });
}

// Every number the badges count, worked out once per render.
let memo = null;
export const forgetMetrics = () => (memo = null);
export function metrics(s, now = new Date()) {
  const today = dayKey(now);
  if (memo && memo.s === s && memo.today === today) return memo.m;
  const active = activeDays(s);
  const tallies = perDay(s);
  const sum = (pick) => Object.values(tallies).reduce((t, d) => t + d[pick], 0);

  let weekends = 0;
  const set = new Set(active);
  for (const k of active) if (weekday(k) === 6 && set.has(keyAdd(k, 1))) weekends += 1;
  let comeback = 0;
  for (let i = 1; i < active.length; i++) if (keyTime(active[i]) - keyTime(active[i - 1]) >= 8 * DAY) comeback += 1;

  // Challenges finished in every week since you started (at most the last three years).
  let challengesDone = 0;
  let challengeStars = 0;
  const thisWeek = weekStart(today);
  if (active.length) {
    let monday = weekStart(active[0]);
    if (keyTime(thisWeek) - keyTime(monday) > 156 * 7 * DAY) monday = keyAdd(thisWeek, -156 * 7);
    for (; monday <= thisWeek; monday = keyAdd(monday, 7)) {
      for (const c of weekChallenges(s, monday, tallies)) if (c.done) (challengesDone += 1), (challengeStars += c.stars);
    }
  }

  const best = (Array.isArray(s.placements) ? s.placements : []).reduce((b, p) => Math.max(b, CEFR.indexOf(p?.report?.level) + 1), 0);
  const m = {
    streak: bestStreak(s, active),
    days: active.length,
    minutes: Math.floor(Object.values(isObj(s.studyTime) ? s.studyTime : {}).reduce((t, n) => t + Math.max(0, num(n)), 0)),
    goal: active.filter((k) => num(s.days[k]) >= 30).length,
    weekends,
    xp: Object.values(isObj(s.days) ? s.days : {}).reduce((t, n) => t + Math.max(0, num(n)), 0),
    words: wordsKnown(s),
    phrases: Object.values(isObj(s.cards) ? s.cards : {}).filter((c) => c?.last != null).length,
    perfect: sum('perfect'),
    level: best,
    chats: sum('chats'),
    scenes: Object.values(isObj(s.scenes) ? s.scenes : {}).reduce((t, sc) => t + Math.max(1, num(sc?.runs)), 0),
    dialogues: Object.values(isObj(s.dialogues) ? s.dialogues : {}).filter((d) => d?.read || num(d?.spotted) > 0).length,
    challenges: challengesDone,
    comeback,
    freeze: Object.keys(isObj(s.frozen) ? s.frozen : {}).length,
    challengeStars,
    week: weekChallenges(s, thisWeek, tallies),
    weekEnds: keyAdd(thisWeek, 6),
  };
  memo = { s, today, m };
  // The state changes in place, so the memo only lives for this turn of the event loop.
  (globalThis.queueMicrotask || ((f) => Promise.resolve().then(f)))(() => (memo = null));
  return m;
}

// The highest tier reached for one badge: -1 for none, 0 for Bronze…
export function tierOf(s, id, now = new Date()) {
  const b = BADGE_BY_ID.get(id);
  if (!b) return -1;
  const have = metrics(s, now)[id] || 0;
  let t = -1;
  b.goals.forEach((g, i) => have >= g && (t = i));
  return t;
}

// Every badge with your progress: { ...badge, have, tier, next, pct } (pct towards the next tier).
export function badgeList(s, now = new Date()) {
  const m = metrics(s, now);
  return BADGES.map((b) => {
    const have = m[b.id] || 0;
    const tier = tierOf(s, b.id, now);
    const next = b.goals[tier + 1] ?? null;
    const from = tier >= 0 ? b.goals[tier] : 0;
    const pct = next == null ? 100 : Math.max(0, Math.min(99, Math.floor(((have - from) / (next - from)) * 100)));
    return { ...b, have, tier, next, pct, maxed: next == null };
  });
}

// The badges closest to their next tier, for "almost there" nudges.
export const almostThere = (s, n = 3, now = new Date()) =>
  badgeList(s, now)
    .filter((b) => !b.maxed && b.pct > 0)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, n);

export const badgeStars = (s, now = new Date()) => badgeList(s, now).reduce((t, b) => t + TIER_STARS.slice(0, b.tier + 1).reduce((x, y) => x + y, 0), 0);
export const starsEarned = (s, now = new Date()) => badgeStars(s, now) + metrics(s, now).challengeStars;
export const starsSpent = (s) => Object.values(isObj(s.ledger) ? s.ledger : {}).reduce((t, e) => t + Math.max(0, num(e?.s)), 0);
export const starsLeft = (s, now = new Date()) => Math.max(0, starsEarned(s, now) - starsSpent(s));
export const tiersEarned = (s, now = new Date()) => badgeList(s, now).reduce((t, b) => t + b.tier + 1, 0);

// Tiers reached since you last looked: [{ badge, tier, stars }]. `seen` is state.badgeSeen.
export function newTiers(s, now = new Date()) {
  const seen = isObj(s.badgeSeen) ? s.badgeSeen : {};
  const out = [];
  for (const b of badgeList(s, now)) {
    const was = Object.prototype.hasOwnProperty.call(seen, b.id) ? num(seen[b.id]) : -1;
    for (let t = was + 1; t <= b.tier; t++) out.push({ badge: b, tier: t, stars: TIER_STARS[t] });
  }
  return out;
}

export function markSeen(s, now = new Date()) {
  s.badgeSeen = { ...(isObj(s.badgeSeen) ? s.badgeSeen : {}) };
  for (const b of badgeList(s, now)) if (b.tier > num(s.badgeSeen[b.id] ?? -1)) s.badgeSeen[b.id] = b.tier;
}

// "30 days in a row", "B2"
export const goalText = (b, n) => (b.show ? b.show(n) : `${n.toLocaleString('en-US')} ${n === 1 ? b.unit.replace(/s\b/, '') : b.unit}`.trim());

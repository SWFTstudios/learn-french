// Progress forecast and the placement-test plan. Pure functions (tested), shared by the
// Progress page and the Today screen. Everything is worked out from what's saved on the
// device, so it works offline and for learners without an account.
//
// How the forecast works
// - Where you are: your last placement result (level and where within it), plus the study
//   time since. Without a placement it starts from the level you picked, and says it's a guess.
// - Your pace: average minutes a day over the last two weeks, rest days included, so it is
//   what "if you keep going like this" really means. Minutes come from time actively spent in
//   the app; for days before that was measured, they're estimated from the XP earned.
// - How far each level is: typical guided-learning hours for French (Alliance Française and
//   CEFR guidance). People vary a lot, so dates are shown as months, never as exact days.
//
// The placement-test plan
// - Never tested: take one now, to have a real starting point.
// - Otherwise: when your forecast says you're reaching the next level, and at least once a
//   month, but not sooner than two weeks after the last test (levels don't move that fast).
// - The learner can pick another day, or take it right now; their choice wins until they test.

export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const CEFR_NAME = { A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper intermediate', C1: 'Advanced', C2: 'Mastery' };

// Typical total hours of study to reach each level from zero.
export const HOURS = { A1: 80, A2: 180, B1: 375, B2: 600, C1: 825, C2: 1100 };

// "Fluent" means different things: B2 is comfortable conversation, C1 is real fluency.
export const TARGETS = { B2: 'Conversational', C1: 'Fluent' };
export const DEFAULT_TARGET = 'C1';

export const XP_PER_MIN = 4; // a typical rate across reviews, sprints and chats, for days with no time measured
export const PACE_DAYS = 14;
export const TEST_MIN_GAP = 14; // days between placement tests, at least
export const TEST_MAX_GAP = 30; // …and at most, unless the learner chooses otherwise
const BAND_AT = { low: 0.15, mid: 0.5, high: 0.85 };
export const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365, 500, 730, 1000];

// --- Dates: local calendar days as 'YYYY-MM-DD' ------------------------------------------------

export const dayKey = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const parseDay = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // midday, so daylight-saving changes never move the day
};
export const addDays = (key, n) => {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
export const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 86_400_000);
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// --- Study time ---------------------------------------------------------------------------------

// Minutes studied on a day: measured time, or (for days before it was measured) an estimate from XP.
export function dayMinutes(state, key) {
  const measured = Number(state.studyTime?.[key]) || 0;
  const fromXp = (Number(state.days?.[key]) || 0) / XP_PER_MIN;
  return Math.max(measured, fromXp);
}

export function firstDay(state) {
  const keys = Object.keys(state.days || {}).filter((k) => isDay(k) && state.days[k] > 0);
  for (const k of Object.keys(state.studyTime || {})) if (isDay(k) && state.studyTime[k] > 0) keys.push(k);
  return keys.length ? keys.sort()[0] : null;
}

// Average minutes a day over the last two weeks (yesterday and before, so a day that has only
// just started doesn't drag it down). A learner in their first days gets their days so far.
export function pace(state, todayKey) {
  const first = firstDay(state);
  if (!first) return { minutes: 0, days: 0 };
  const start = first > addDays(todayKey, -PACE_DAYS) ? first : addDays(todayKey, -PACE_DAYS);
  let end = addDays(todayKey, -1);
  if (start > end) end = todayKey; // started today
  const n = daysBetween(start, end) + 1;
  let total = 0;
  for (let k = start; k <= end; k = addDays(k, 1)) total += dayMinutes(state, k);
  return { minutes: total / n, days: n };
}

export function minutesSince(state, fromKey, toKey) {
  let total = 0;
  const keys = new Set([...Object.keys(state.days || {}), ...Object.keys(state.studyTime || {})]);
  for (const k of keys) if (isDay(k) && k >= fromKey && k <= toKey) total += dayMinutes(state, k);
  return total;
}

// --- Where you are ------------------------------------------------------------------------------

export const lastPlacement = (state) => (state.placements || []).filter((p) => p?.report?.level && CEFR.includes(p.report.level)).sort((a, b) => b.at - a.at)[0] || null;

const levelSpan = (lvl) => {
  const i = CEFR.indexOf(lvl);
  const lo = HOURS[lvl];
  const hi = i < CEFR.length - 1 ? HOURS[CEFR[i + 1]] : HOURS.C2 + 300;
  return [lo, hi];
};

export function levelAt(hours) {
  let lvl = null;
  for (const l of CEFR) if (hours >= HOURS[l]) lvl = l;
  if (!lvl) return { level: 'A1', progress: hours / HOURS.A1, pre: true };
  const [lo, hi] = levelSpan(lvl);
  return { level: lvl, progress: Math.min(1, (hours - lo) / (hi - lo)) };
}

export function position(state, todayKey) {
  const placed = lastPlacement(state);
  let level;
  let frac;
  let since;
  if (placed) {
    level = placed.report.level;
    frac = BAND_AT[placed.report.band] ?? 0.3;
    since = dayKey(new Date(placed.at));
  } else {
    level = CEFR.includes(state.settings?.level) ? state.settings.level : 'B1';
    frac = 0.3;
    since = firstDay(state) || todayKey;
  }
  const [lo, hi] = levelSpan(level);
  const studied = minutesSince(state, since, todayKey) / 60;
  const hours = lo + frac * (hi - lo) + studied;
  return { ...levelAt(hours), hours, measured: !!placed, placedAt: placed?.at || null, placedLevel: placed?.report.level || null, studiedHours: studied };
}

// --- Forecast -----------------------------------------------------------------------------------

// When each level up to the target is reached at `minutesPerDay`.
export function forecast(state, todayKey, { minutesPerDay, target } = {}) {
  const pos = position(state, todayKey);
  const goal = TARGETS[target] ? target : state.plan?.target && TARGETS[state.plan.target] ? state.plan.target : DEFAULT_TARGET;
  const p = minutesPerDay ?? pace(state, todayKey).minutes;
  const milestones = [];
  for (const l of CEFR) {
    if (HOURS[l] <= pos.hours || CEFR.indexOf(l) > CEFR.indexOf(goal)) continue;
    const days = p >= 1 ? Math.ceil(((HOURS[l] - pos.hours) * 60) / p) : null;
    milestones.push({ level: l, days, date: days == null ? null : addDays(todayKey, days) });
  }
  const reached = HOURS[goal] <= pos.hours;
  const fluent = reached ? { level: goal, days: 0, date: todayKey } : milestones.find((m) => m.level === goal);
  return { ...pos, target: goal, pace: p, milestones, fluent, reached, hoursLeft: Math.max(0, HOURS[goal] - pos.hours) };
}

// "about 14 months", "about 3 weeks" (forecasts are rough, so never "in 417 days").
export function roughly(days) {
  if (days == null) return null;
  if (days <= 1) return 'now';
  if (days < 14) return `about ${days} days`;
  if (days < 60) return `about ${Math.round(days / 7)} weeks`;
  if (days < 730) return `about ${Math.round(days / 30.4)} months`;
  const years = Math.round((days / 365) * 2) / 2;
  return `about ${years} years`;
}

// --- Placement tests ----------------------------------------------------------------------------

// The next test: the learner's own date if they set one (and haven't tested since), otherwise
// the recommended one.
export function testPlan(state, todayKey) {
  const placed = lastPlacement(state);
  const lastKey = placed ? dayKey(new Date(placed.at)) : null;
  const plan = state.plan || {};
  const chosen = isDay(plan.testDate) && !(placed && placed.at >= (plan.testSetAt || 0)) ? plan.testDate : null;

  let suggested;
  let reason;
  if (!placed) {
    suggested = todayKey;
    reason = 'A first placement gives your forecast a real starting point.';
  } else {
    const f = forecast(state, todayKey);
    const next = f.milestones[0];
    const earliest = addDays(lastKey, TEST_MIN_GAP);
    const monthly = addDays(lastKey, TEST_MAX_GAP);
    if (next?.date && next.date < monthly) {
      suggested = next.date < earliest ? earliest : next.date;
      reason = `Around when you should be reaching ${next.level}.`;
    } else {
      suggested = monthly;
      reason = 'A monthly check-in keeps your forecast honest.';
    }
    if (suggested < todayKey) {
      suggested = todayKey;
      reason = 'It’s been a while: a fresh result will sharpen your forecast.';
    }
  }
  const date = chosen || suggested;
  return {
    date,
    chosen: !!chosen,
    suggested,
    reason: chosen ? 'The day you picked.' : reason,
    overdue: date < todayKey,
    last: placed ? { date: lastKey, level: placed.report.level } : null,
    earliestUseful: lastKey ? addDays(lastKey, TEST_MIN_GAP) : todayKey,
  };
}

// --- Streaks ------------------------------------------------------------------------------------

const practised = (state, key) => (Number(state.days?.[key]) || 0) > 0;

// For each practised day: which day of its streak it is (1, 2, 3…), and the streak's length.
export function streakMap(state) {
  const keys = Object.keys(state.days || {}).filter((k) => isDay(k) && practised(state, k)).sort();
  const map = {};
  let run = [];
  const close = () => {
    run.forEach((k, i) => (map[k] = { n: i + 1, len: run.length, start: i === 0, end: i === run.length - 1 }));
    run = [];
  };
  for (const k of keys) {
    if (run.length && addDays(run[run.length - 1], 1) !== k) close();
    run.push(k);
  }
  close();
  return map;
}

// The streak right now (today not done yet doesn't break it), and the longest ever.
export function streaks(state, todayKey) {
  const map = streakMap(state);
  const todayDone = practised(state, todayKey);
  const ref = todayDone ? todayKey : addDays(todayKey, -1);
  const current = map[ref] ? map[ref].n : 0;
  const best = Object.values(map).reduce((m, v) => Math.max(m, v.len), 0);
  return { current, best, todayDone };
}

// How warm a streak day looks: the longer the streak gets, the hotter the colour.
export const heat = (n) => (n >= 30 ? 5 : n >= 14 ? 4 : n >= 7 ? 3 : n >= 3 ? 2 : 1);

// Upcoming streak milestones if you keep going every day.
export function streakMilestones(state, todayKey, count = 3) {
  const { current, todayDone } = streaks(state, todayKey);
  const out = [];
  for (const m of STREAK_MILESTONES) {
    if (m <= current) continue;
    const days = todayDone ? m - current : m - current - 1;
    out.push({ n: m, date: addDays(todayKey, days) });
    if (out.length >= count) break;
  }
  return out;
}

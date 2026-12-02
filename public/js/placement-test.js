// The placement test that needs no AI: an adaptive multiple-choice test over a fixed question
// bank (data/placement-items.js). It estimates ability on a 1–5 scale (A1…C1) after every answer
// and picks the next question closest to that estimate, so it homes in on your level instead of
// asking everyone the same questions. The learner chooses the time; the test uses all of it
// (or stops early once it is sure). Pure logic, no DOM: the screen is views/placement-test.js.

import { ITEMS } from './data/placement-items.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
export const SKILLS = { vocab: 'Vocabulary', grammar: 'Grammar', reading: 'Reading' };
export const MINUTES = [3, 5, 10, 15];
const SECONDS = { vocab: 14, grammar: 18, reading: 32 }; // typical time per question, used to size the test
const GUESS = 0.25; // four options
const SLOPE = 1.7;
const MIN_ANSWERS = 6; // fewer than this is not enough to place anyone
const GRID = Array.from({ length: 121 }, (_, i) => 0.4 + i * 0.05); // ability 0.4 … 6.4

// Chance of a right answer for ability `theta` on an item of level `b`.
const pCorrect = (theta, b) => GUESS + (1 - GUESS) / (1 + Math.exp(-SLOPE * (theta - b)));

// Mean and spread of the ability estimate after the given answers: [{ item, ok }].
export function estimate(answers) {
  let total = 0;
  let mean = 0;
  const post = GRID.map((theta) => {
    let ll = -((theta - 2.5) ** 2) / (2 * 3 ** 2); // a very gentle prior centred on A2/B1: the answers decide
    for (const { item, ok } of answers) {
      const p = pCorrect(theta, item.level);
      ll += Math.log(ok ? p : 1 - p);
    }
    return ll;
  });
  const top = Math.max(...post);
  const w = post.map((ll) => Math.exp(ll - top));
  w.forEach((x, i) => {
    total += x;
    mean += x * GRID[i];
  });
  mean /= total;
  const variance = w.reduce((s, x, i) => s + x * (GRID[i] - mean) ** 2, 0) / total;
  return { theta: mean, sd: Math.sqrt(variance) };
}

// 'A1'…'C1' and how far through it: low / mid / high. Each level owns the half step either side
// of its difficulty, so someone who handles B1 questions well but not B2 ones is placed at B1.
export function levelOf(theta) {
  const x = Math.min(5.999, Math.max(1, theta + 0.5));
  const at = Math.floor(x);
  const frac = x - at;
  return { level: LEVELS[at - 1], band: frac < 0.33 ? 'low' : frac < 0.67 ? 'mid' : 'high', index: at - 1 };
}

const shuffle = (a, rng) => {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// How many questions fit the time the learner chose.
export function plannedQuestions(minutes) {
  const avg = (SECONDS.vocab + SECONDS.grammar + SECONDS.reading) / 3;
  return Math.max(MIN_ANSWERS, Math.min(ITEMS.length, Math.round((minutes * 60) / avg)));
}

export function createTest({ minutes = 5, rng = Math.random, items = ITEMS } = {}) {
  const t = {
    minutes,
    planned: plannedQuestions(minutes),
    answers: [], // { item, ok, picked, ms }
    used: new Set(),
    current: null,
  };

  t.next = () => {
    if (t.done()) return (t.current = null);
    const { theta } = estimate(t.answers);
    const last = t.answers.slice(-2).map((a) => a.item.skill);
    const pool = items.filter((i) => !t.used.has(i.id));
    // Closest to the current estimate carries the most information; a small penalty keeps the
    // skills mixed, and a little noise keeps retakes from repeating.
    const score = (i) => Math.abs(i.level - theta) + (last.length === 2 && last.every((s) => s === i.skill) ? 0.7 : 0) + rng() * 0.25;
    const best = pool.sort((a, b) => score(a) - score(b))[0];
    if (!best) return (t.current = null);
    t.used.add(best.id);
    const order = shuffle(best.options.map((text, i) => ({ text, right: i === 0 })), rng);
    t.current = { ...best, order };
    return t.current;
  };

  // `choice` is an index into current.order, or null for "I don't know".
  t.answer = (choice, ms = 0) => {
    const q = t.current;
    if (!q) return;
    const ok = choice != null && q.order[choice]?.right === true;
    t.answers.push({ item: q, ok, picked: choice == null ? null : q.order[choice]?.text ?? null, ms });
    t.current = null;
  };

  t.done = () => {
    if (t.answers.length >= t.planned) return true;
    if (t.answers.length >= 12 && estimate(t.answers).sd < 0.3) return true; // sure enough already
    return t.used.size >= items.length;
  };

  t.enough = () => t.answers.length >= MIN_ANSWERS;
  t.progress = () => Math.min(1, t.answers.length / t.planned);
  t.report = () => report(t);
  return t;
}

const SKILL_NOTE = {
  vocab: ['Learn the most common words first: the Words library starts from your level.', 'Your vocabulary is a strength at this level.'],
  grammar: ['Work through the Moves and Grammar pages at your level.', 'Your grammar holds up well at this level.'],
  reading: ['Read short texts every day; tap any word you don’t know.', 'You follow written French well at this level.'],
};

export function report(t) {
  const { theta, sd } = estimate(t.answers);
  const { level, band, index } = levelOf(theta);
  const n = t.answers.length;
  const confidence = n < MIN_ANSWERS ? 'low' : sd < 0.3 && n >= 12 ? 'high' : sd < 0.5 ? 'medium' : 'low';

  const skills = {};
  for (const key of Object.keys(SKILLS)) {
    const mine = t.answers.filter((a) => a.item.skill === key);
    if (mine.length < 3) continue;
    const s = estimate(mine);
    const lv = levelOf(s.theta);
    // A skill estimate from a few answers is rough: show it, but never more than a level from the overall one.
    const clamped = Math.max(index - 1, Math.min(index + 1, lv.index));
    skills[key] = { level: LEVELS[clamped], answered: mine.length, correct: mine.filter((a) => a.ok).length };
  }
  const ranked = Object.entries(skills).sort((a, b) => LEVELS.indexOf(a[1].level) - LEVELS.indexOf(b[1].level));
  const weakest = ranked[0]?.[0];
  const strongest = ranked.at(-1)?.[0];

  const missed = t.answers
    .filter((a) => !a.ok)
    .map((a) => ({ id: a.item.id, level: LEVELS[a.item.level - 1], skill: a.item.skill, passage: a.item.passage || '', q: a.item.q, picked: a.picked, right: a.item.options[0] }));

  return {
    kind: 'test',
    level,
    band,
    confidence,
    theta: Math.round(theta * 100) / 100,
    answered: n,
    correct: t.answers.filter((a) => a.ok).length,
    skills,
    weakest: weakest && ranked.length > 1 && skills[weakest].level !== skills[strongest].level ? weakest : null,
    strongest: strongest && ranked.length > 1 && skills[weakest].level !== skills[strongest].level ? strongest : null,
    missed,
    atCeiling: theta >= 5.3, // answered even the C1 questions: C1 or above
    notes: SKILL_NOTE,
  };
}

// Merging two copies of a learner's progress (this device and the server, or two
// devices) without losing either. Runs in the browser and in the Worker, so both sides
// agree. Every rule below is safe to repeat: merging the same data twice changes nothing.
//
//   cards / evidence / XP    keep the furthest progress
//   notebook / conversations keep everything (union), minus anything deleted on purpose
//   customScenes             union by id; the newer copy of a scene wins; newest 12 kept
//   lessonPlans              union by id; a polished copy beats a plain one; newest 6 kept
//   settings / plan          the most recently changed copy wins; device-only keys stay put
//   study time               the most minutes recorded for each day

import { cleanPlans, MAX_PLANS } from './lesson-plans.js';

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const num = (v) => (Number.isFinite(v) ? v : 0);

export const LIMITS = { cards: 20000, notebook: 2000, conversations: 60, placements: 50, vocab: 30000, know: 30000, days: 4000, scenes: 2000, customScenes: 12 };

// Settings that follow the learner across devices. (The coach access code and voice pick are per device.)
export const SYNCED_SETTINGS = ['level', 'goal', 'rate', 'nativeLanguage', 'anatomy', 'theme', 'chatTheme', 'onboarded', 'showEn', 'seenLegend', 'shareProgress', 'shareWords', 'colorway', 'lava', 'seenNews', 'readNews', 'seenPlan', 'readPlan', 'colorVerbs', 'colorAgree', 'colorCasual'];

function mapMerge(a, b, pick) {
  const out = {};
  for (const src of [a, b]) {
    if (!isObj(src)) continue;
    for (const k of Object.keys(src)) {
      if (BAD_KEYS.has(k)) continue;
      out[k] = own(out, k) ? pick(out[k], src[k]) : src[k];
    }
  }
  return out;
}

const maxNum = (x, y) => Math.max(num(x), num(y));
const later = (field) => (x, y) => (num(y?.[field]) > num(x?.[field]) ? y : x);

function pickCard(x, y) {
  const lx = x?.last ?? -1;
  const ly = y?.last ?? -1;
  if (lx !== ly) return ly > lx ? y : x;
  return num(y?.reps) > num(x?.reps) ? y : x;
}

function pickEvidence(x, y) {
  const out = {};
  for (const k of ['seen', 'help', 'independent', 'review', 'miss', 'last']) out[k] = maxNum(x?.[k], y?.[k]);
  return out;
}

function pickChat(x, y) {
  const nx = x?.messages?.length || 0;
  const ny = y?.messages?.length || 0;
  if (nx !== ny) return ny > nx ? y : x;
  return num(y?.startedAt) > num(x?.startedAt) ? y : x;
}

// A word's level: the most recent judgement wins.
const pickKnow = (x, y) => (num(y?.[1]) > num(x?.[1]) ? y : x);

const pickDialogue = (x, y) => ({ ...x, ...y, spotted: Math.max(num(x?.spotted), num(y?.spotted)), read: !!(x?.read || y?.read) });
const pickScene = (x, y) => (num(y?.at) !== num(x?.at) ? (num(y?.at) > num(x?.at) ? y : x) : num(y?.runs) > num(x?.runs) ? y : x);

// Union of two lists by id; when both have an entry, `prefer` picks one. Newest first, capped.
function unionById(a, b, { idOf = (e) => e?.id, prefer = (x) => x, sortBy, limit, drop }) {
  const byId = new Map();
  for (const list of [a, b]) {
    if (!Array.isArray(list)) continue;
    for (const e of list) {
      const id = idOf(e);
      if (!id || BAD_KEYS.has(id) || (drop && drop(e))) continue;
      byId.set(id, byId.has(id) ? prefer(byId.get(id), e) : e);
    }
  }
  return [...byId.values()].sort((x, y) => num(y?.[sortBy]) - num(x?.[sortBy])).slice(0, limit);
}

// Vocabulary: word → [times used, last used, first seen, source]. Source: u = used in chat,
// l = learned in a lesson, i = imported. A stronger source wins.
const RANK = { u: 3, l: 2, i: 1 };
function pickWord(x, y) {
  const [nx = 0, lx = 0, fx = 0, sx = 'i'] = Array.isArray(x) ? x : [];
  const [ny = 0, ly = 0, fy = 0, sy = 'i'] = Array.isArray(y) ? y : [];
  const first = fx && fy ? Math.min(fx, fy) : fx || fy;
  return [Math.max(num(nx), num(ny)), Math.max(num(lx), num(ly)), first, (RANK[sy] || 0) > (RANK[sx] || 0) ? sy : sx];
}

function mergeSettings(a, b) {
  const sa = isObj(a) ? a : {};
  const sb = isObj(b) ? b : {};
  const [loser, winner] = num(sb.settingsAt) > num(sa.settingsAt) ? [sa, sb] : [sb, sa];
  return { ...loser, ...winner };
}

export function mergeState(a = {}, b = {}) {
  return {
    cards: mapMerge(a.cards, b.cards, pickCard),
    skillEvidence: mapMerge(a.skillEvidence, b.skillEvidence, pickEvidence),
    days: mapMerge(a.days, b.days, maxNum),
    chatXp: mapMerge(a.chatXp, b.chatXp, maxNum),
    ledger: mapMerge(a.ledger, b.ledger, (x, y) => (num(y?.t) < num(x?.t) ? y : x)), // only grows: two devices never double-spend
    frozen: mapMerge(a.frozen, b.frozen, (x) => x),
    studyTime: mapMerge(a.studyTime, b.studyTime, maxNum),
    badgeSeen: mapMerge(a.badgeSeen, b.badgeSeen, maxNum), // badge tiers already celebrated
    removed: mapMerge(a.removed, b.removed, maxNum),
    notebook: unionById(a.notebook, b.notebook, {
      prefer: later('updated'),
      sortBy: 'created',
      limit: LIMITS.notebook,
      drop: (e) => num(mapMerge(a.removed, b.removed, maxNum)[e.id]) > num(e.updated || e.created),
    }),
    chats: mapMerge(a.chats, b.chats, pickChat),
    dialogues: mapMerge(a.dialogues, b.dialogues, pickDialogue),
    scenes: mapMerge(a.scenes, b.scenes, pickScene),
    conversations: unionById(a.conversations, b.conversations, { prefer: later('endedAt'), sortBy: 'endedAt', limit: LIMITS.conversations }),
    placements: unionById(a.placements, b.placements, { prefer: later('at'), sortBy: 'at', limit: LIMITS.placements }),
    customScenes: unionById(a.customScenes, b.customScenes, { prefer: later('at'), sortBy: 'at', limit: LIMITS.customScenes }),
    lessonPlans: unionById(a.lessonPlans, b.lessonPlans, { prefer: (x, y) => (!!y?.ai !== !!x?.ai ? (y?.ai ? y : x) : x), sortBy: 'at', limit: MAX_PLANS }), // the AI-polished copy wins
    vocab: mapMerge(a.vocab, b.vocab, pickWord),
    know: mapMerge(a.know, b.know, pickKnow),
    coachHistory: (b.coachHistory?.length || 0) > (a.coachHistory?.length || 0) ? b.coachHistory : a.coachHistory || [],
    settings: mergeSettings(a.settings, b.settings),
    plan: cleanPlan(later('setAt')(a.plan, b.plan)),
  };
}

const TARGET_LEVELS = new Set(['B2', 'C1']);
function cleanPlan(p) {
  const v = isObj(p) ? p : {};
  return {
    testDate: typeof v.testDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.testDate) ? v.testDate : null,
    testSetAt: num(v.testSetAt), // when the test day was picked (a placement after this fulfils it)
    setAt: num(v.setAt),
    target: TARGET_LEVELS.has(v.target) ? v.target : 'C1',
  };
}

// Bought rewards: only known shapes, sane costs.
function cleanLedger(v) {
  const out = {};
  if (!isObj(v)) return out;
  for (const k of Object.keys(v).slice(0, 200)) {
    const e = v[k];
    if (BAD_KEYS.has(k) || !/^(fz\.[a-z0-9]{4,24}|th\.[a-z]{2,16}|cw\.[a-z]{2,16})$/.test(k) || !isObj(e)) continue;
    out[k] = { c: Math.min(1000, Math.max(0, Math.round(num(e.c)))), t: num(e.t) };
    if (num(e.s) > 0) out[k].s = Math.min(100, Math.round(num(e.s))); // stars (✦) spent on a colorway
  }
  return out;
}
function cleanFrozen(v) {
  const out = {};
  if (!isObj(v)) return out;
  for (const k of Object.keys(v).slice(0, 400)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v[k] === 'string' && v[k].length <= 40) out[k] = v[k];
  return out;
}

function cleanSeen(v) {
  const out = {};
  if (!isObj(v)) return out;
  for (const k of Object.keys(v).slice(0, 60)) if (/^[a-z]{2,16}$/.test(k) && Number.isInteger(v[k]) && v[k] >= -1 && v[k] < 10) out[k] = v[k];
  return out;
}

// Whatever a client sends is reduced to the shapes above before it is stored or merged.
export function sanitizeState(input) {
  const s = isObj(input) ? input : {};
  const map = (v, limit) => {
    const out = {};
    if (!isObj(v)) return out;
    for (const k of Object.keys(v).slice(0, limit)) if (!BAD_KEYS.has(k) && k.length <= 80) out[k] = v[k];
    return out;
  };
  const list = (v, limit) => (Array.isArray(v) ? v.filter((e) => isObj(e)).slice(0, limit) : []);
  const settings = {};
  if (isObj(s.settings)) {
    for (const k of [...SYNCED_SETTINGS, 'settingsAt']) if (own(s.settings, k)) settings[k] = s.settings[k]; // never the access code
  }
  const vocab = {};
  if (isObj(s.vocab)) {
    for (const k of Object.keys(s.vocab).slice(0, LIMITS.vocab)) if (!BAD_KEYS.has(k) && k.length <= 40 && Array.isArray(s.vocab[k])) vocab[k] = s.vocab[k].slice(0, 4);
  }
  const know = {};
  if (isObj(s.know)) {
    for (const k of Object.keys(s.know).slice(0, LIMITS.know)) {
      const v = s.know[k];
      if (!BAD_KEYS.has(k) && k.length <= 40 && Array.isArray(v) && [0, 1, 2].includes(v[0])) know[k] = [v[0], num(v[1]), String(v[2] || '').slice(0, 8), String(v[3] || '').slice(0, 80), num(v[4])];
    }
  }
  return {
    cards: map(s.cards, LIMITS.cards),
    skillEvidence: map(s.skillEvidence, LIMITS.cards),
    days: map(s.days, LIMITS.days),
    chatXp: map(s.chatXp, LIMITS.days),
    ledger: cleanLedger(s.ledger),
    frozen: cleanFrozen(s.frozen),
    studyTime: map(s.studyTime, LIMITS.days),
    badgeSeen: cleanSeen(s.badgeSeen),
    removed: map(s.removed, LIMITS.notebook),
    notebook: list(s.notebook, LIMITS.notebook),
    chats: map(s.chats, 200),
    dialogues: map(s.dialogues, 200),
    scenes: map(s.scenes, LIMITS.scenes),
    conversations: list(s.conversations, LIMITS.conversations),
    placements: list(s.placements, LIMITS.placements),
    customScenes: list(s.customScenes, LIMITS.customScenes),
    lessonPlans: cleanPlans(s.lessonPlans),
    vocab,
    know,
    coachHistory: Array.isArray(s.coachHistory) ? s.coachHistory.slice(0, 200) : [],
    settings,
    plan: cleanPlan(s.plan),
  };
}

// Key-order-independent JSON, for "did anything change?" checks.
export function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

export function summarize(state) {
  const days = isObj(state.days) ? Object.values(state.days) : [];
  const cards = isObj(state.cards) ? Object.values(state.cards) : [];
  return {
    level: state.settings?.level || null,
    nativeLanguage: state.settings?.nativeLanguage || null,
    xpTotal: days.reduce((t, n) => t + num(n), 0),
    cardsLearned: cards.filter((c) => c?.last != null).length,
    vocabSize: isObj(state.vocab) ? Object.keys(state.vocab).length : 0,
  };
}

// Local state: everything is saved on this device first, so the app works offline and
// without an account. When signed in, account.js syncs it to the server in the background.
// Use Settings → Export to back it up or move it to another device.

import { newCard, schedule, isDue, isMastered } from './srs.js';
import { recordEvidence } from './adaptive.js';

const KEY = 'learn-french:v1';
const listeners = new Set();

const defaults = () => ({
  cards: {},
  skillEvidence: {},
  days: {}, // 'YYYY-MM-DD' → xp
  notebook: [],
  chats: {}, // scenario id → [{ role, text, data? }]
  dialogues: {}, // id → { spotted: best fraction 0–1, read: true }
  scenes: {}, // id → { at, score, runs } (built-in and "Made for you" scenes)
  customScenes: [], // "Made for you" scenes, newest first, at most 12; see custom-scenes.js
  lessonPlans: [], // plans built from your own mistakes, newest first, at most 6; see lesson-plans.js
  settings: { level: 'B2', goal: 30, rate: 0.95, voice: '', accessCode: '', showEn: false, chatTheme: 'blue', nativeLanguage: 'English', anatomy: true, theme: 'auto', shareProgress: true, shareWords: true, colorway: 'parlons', lava: true, colorVerbs: true, colorAgree: true, colorCasual: true },
  conversations: [], // archived coach chats: [{ id, scenario, startedAt, endedAt, messages, xp, done }]
  chatXp: {}, // 'YYYY-MM-DD' → XP earned by texting (for the daily half-rate)
  ledger: {}, // XP rewards bought: id → { c: cost, t: when }; see rewards.js
  frozen: {}, // 'YYYY-MM-DD' → id of the streak freeze that covered that missed day
  badgeSeen: {}, // badge id → highest tier already celebrated; see badges.js
  placements: [], // [{ id, at, topic, minutes, native, elapsed, messages, report }]
  coachHistory: [],
  vocab: {}, // word → [times used, last used, first seen, source]; see vocab.js
  know: {}, // word → [level 0–2, when, why, english, uses]; see knowledge.js
  removed: {}, // notebook id → when it was deleted, so a deletion survives syncing
  studyTime: {}, // 'YYYY-MM-DD' → minutes actively spent in the app (activity.js)
  plan: { testDate: null, testSetAt: 0, setAt: 0, target: 'C1' }, // the next placement test, if you picked a day; your fluency goal
  owner: null, // id of the account this device's data belongs to (never synced)
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = JSON.parse(raw);
    const d = defaults();
    return { ...d, ...data, settings: { ...d.settings, ...(data.settings || {}) } };
  } catch {
    return defaults();
  }
}

export const state = load();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked (private mode): the app keeps working for this visit.
  }
  for (const fn of listeners) fn();
}

export const onChange = (fn) => listeners.add(fn);

export const today = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

export function addXp(n) {
  const t = today();
  state.days[t] = (state.days[t] || 0) + n;
  save();
}

// XP from conversations also counts towards the daily chat total.
export function addChatXp(n) {
  if (!n) return;
  const t = today();
  state.chatXp ||= {};
  state.chatXp[t] = (state.chatXp[t] || 0) + n;
  addXp(n);
}
export const chatXpToday = () => (state.chatXp || {})[today()] || 0;

// "Start over" keeps the old chat in the library instead of deleting it.
export function archiveChat(scenarioId) {
  const chat = state.chats[scenarioId];
  if (chat?.messages?.some((m) => m.role === 'user')) {
    state.conversations ||= [];
    state.conversations.unshift({
      id: chat.id || `chat.${Date.now().toString(36)}`,
      scenario: scenarioId,
      startedAt: chat.startedAt || Date.now(),
      endedAt: Date.now(),
      messages: chat.messages,
      xp: chat.xp || 0,
      done: !!chat.done,
    });
    state.conversations = state.conversations.slice(0, 60);
  }
  delete state.chats[scenarioId];
  save();
}

export function streak() {
  let n = 0;
  const d = new Date();
  if (!state.days[today(d)]) d.setDate(d.getDate() - 1); // today not done yet doesn't break it
  // A day covered by a streak freeze keeps the run going without adding to it.
  while (state.days[today(d)] || state.frozen?.[today(d)]) {
    if (state.days[today(d)]) n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function lastDays(count = 7) {
  const out = [];
  const d = new Date();
  d.setDate(d.getDate() - (count - 1));
  for (let i = 0; i < count; i++) {
    out.push({ date: today(d), xp: state.days[today(d)] || 0, label: d.toLocaleDateString('en', { weekday: 'narrow' }) });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function grade(id, g, now = Date.now()) {
  const card = state.cards[id] || newCard(id, now);
  state.cards[id] = schedule(card, g, now);
  recordEvidence(state,id,g > 0 ? 'review' : 'miss',now);
  save();
}

// Some cards only count while their content is on this device (rewrite cards: see rewrite-store.js).
let counts = () => true;
export const setCardFilter = (fn) => (counts = fn);
export const dueCount = (now = Date.now()) => Object.values(state.cards).filter((c) => isDue(c, now) && counts(c.id)).length;
export const learnedCount = () => Object.values(state.cards).filter((c) => c.last != null).length;
export const masteredCount = () => Object.values(state.cards).filter(isMastered).length;

export function addToNotebook({ fr, en = '', fn = '', context = '', note = '', source = '', photo = '' }) {
  fr = String(fr).trim();
  if (!fr) return null;
  const existing = state.notebook.find((n) => n.fr.toLowerCase() === fr.toLowerCase());
  if (existing) {
    if (photo) {
      existing.photo = photo; // the same word saved again with a picture: the card gets the picture
      existing.updated = Date.now();
      save();
    }
    return existing;
  }
  const entry = { id: `mine.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, fr, en, fn, context, note, source, created: Date.now(), ...(photo ? { photo } : {}) };
  state.notebook.unshift(entry);
  save();
  return entry;
}

export function removeFromNotebook(id) {
  state.notebook = state.notebook.filter((n) => n.id !== id);
  state.removed ||= {};
  state.removed[id] = Date.now();
  delete state.cards[id];
  save();
}

export function exportData() {
  return JSON.stringify({ app: 'learn-french', version: 1, exported: new Date().toISOString(), ...state }, null, 2);
}

export function importData(text) {
  const data = JSON.parse(text);
  if (data?.app !== 'learn-french') throw new Error('This file is not a Learn French backup.');
  const d = defaults();
  for (const k of Object.keys(d)) state[k] = data[k] ?? d[k];
  state.settings = { ...d.settings, ...(data.settings || {}) };
  save();
}

export function resetAll() {
  const d = defaults();
  for (const k of Object.keys(d)) state[k] = d[k];
  save();
}

// Record that settings were just changed, so the newest choice wins when devices sync.
export function touchSettings() {
  state.settings.settingsAt = Date.now();
}

// Swap in a merged copy from the server (or another account's data) without losing
// the device-only parts of the state.
export function replaceState(next, { owner } = {}) {
  const d = defaults();
  const keepOwner = owner === undefined ? state.owner : owner;
  const localOnly = { accessCode: state.settings.accessCode, voice: state.settings.voice };
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, d, next);
  state.settings = { ...d.settings, ...(next.settings || {}), ...localOnly };
  state.owner = keepOwner ?? null;
  save();
}

// The saved state, as the string localStorage holds. Used to tell whether anything changed.
export const snapshot = () => JSON.stringify(state);

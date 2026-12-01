// "Made for you": Sprint scenes that form quietly from what the learner talks about and
// learns. At natural moments (after a Sprint, a chat or a placement, and on app start) the
// app sends a small, capped profile to /api/scene and keeps the scene it gets back, checked
// twice (on the Worker and here), in state.customScenes. Nothing here ever blocks the UI or
// shows an error: if anything fails, there's simply no new scene this time.

import { SCENARIO_BY_ID } from './data/scenarios.js';
import { state, save } from './store.js';
import { priorityIds } from './adaptive.js';
import { aiStatus, post } from './api.js';
import { account } from './account.js';
import { cleanScene, cleanText, isCustomId, sceneLevel } from './scene-rules.js';

export const MAX_CUSTOM = 12;
export const PROFILE_MAX = 4000; // characters of JSON sent to the Worker
const HOUR = 3600 * 1000;
const TRY_KEY = 'learn-french:scene-try'; // per device: when we last asked, so failures aren't retried in a loop

// --- Reading what's stored --------------------------------------------------------------------

// A stored scene, checked again (it may have come from another device or an old version).
export function cleanStored(raw) {
  const scene = cleanScene(raw);
  if (!scene || !isCustomId(raw.id) || !/^my\.[a-z0-9]{4,24}$/.test(raw.id) || !Number.isFinite(raw.at)) return null;
  return { ...scene, id: raw.id, at: raw.at, custom: true, reason: scene.reason || 'Made from what you’ve been practising.' };
}

export function customScenes(st = state) {
  const list = Array.isArray(st.customScenes) ? st.customScenes : [];
  return list.map(cleanStored).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, MAX_CUSTOM);
}

export const unplayedCustom = (st = state) => customScenes(st).filter((s) => !st.scenes?.[s.id]);

export function addCustomScene(st, scene, now = Date.now(), rand = Math.random) {
  const id = `my.${now.toString(36)}${Math.floor(rand() * 1296).toString(36).padStart(2, '0')}`;
  const stored = cleanStored({ ...scene, id, at: now });
  if (!stored) return null;
  const others = (Array.isArray(st.customScenes) ? st.customScenes : []).filter((s) => s?.title?.toLowerCase() !== stored.title.toLowerCase());
  st.customScenes = [stored, ...others].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, MAX_CUSTOM);
  return stored;
}

// --- The profile: what the learner chose to talk about and what they're working on ---------------

const recentChats = (st) =>
  Object.entries(st.chats || {})
    .filter(([, c]) => c?.messages?.some((m) => m.role === 'user'))
    .map(([id, c]) => ({ id, at: c.updatedAt || c.startedAt || 0, messages: c.messages }))
    .concat((st.conversations || []).map((c) => ({ id: c.scenario, at: c.endedAt || 0, messages: c.messages || [] })))
    .sort((a, b) => b.at - a.at);

export function buildProfile(st = state) {
  const chats = recentChats(st);
  const partners = [];
  for (const c of chats) {
    const s = SCENARIO_BY_ID.get(c.id);
    if (s && !partners.some((p) => p.name === s.name)) partners.push({ name: s.name, role: s.role, mission: cleanText(s.mission || '', 200) });
    if (partners.length >= 3) break;
  }
  const placements = (st.placements || []).filter((p) => p?.topic);
  const topics = [...new Set(placements.map((p) => cleanText(p.topic, 60)).filter(Boolean))].slice(0, 4);
  const said = [];
  for (const c of [...chats.slice(0, 3), ...placements.slice(0, 1)]) {
    const mine = (c.messages || []).filter((m) => m.role === 'user' && typeof m.text === 'string').slice(-2);
    for (const m of mine) {
      const t = cleanText(m.text.slice(0, 160), 160);
      if (t && !said.includes(t)) said.push(t);
    }
  }
  const notebook = (st.notebook || [])
    .slice(0, 8)
    .map((n) => ({ fr: cleanText(String(n.fr || '').slice(0, 80), 80), en: cleanText(String(n.en || '').slice(0, 80), 80) }))
    .filter((n) => n.fr);
  const focus = priorityIds(st, 6);
  const recent = Object.entries(st.skillEvidence || {})
    .sort((a, b) => (b[1]?.last || 0) - (a[1]?.last || 0))
    .map(([id]) => id)
    .filter((id) => !focus.includes(id))
    .slice(0, 6);
  const avoid = customScenes(st).map((s) => s.title).slice(0, MAX_CUSTOM);

  const profile = { level: sceneLevel(st.settings?.level), topics, partners, said: said.slice(0, 6), notebook, focus, recent, avoid };
  // Keep it small: drop the least important material until it fits.
  for (const key of ['notebook', 'said', 'avoid', 'partners', 'recent']) {
    while (JSON.stringify(profile).length > PROFILE_MAX && profile[key].length) profile[key].pop();
  }
  return profile;
}

export const hasSignal = (p) => !!(p.topics.length || p.partners.length || p.said.length || p.notebook.length || p.focus.length || p.recent.length);

// --- Asking for one, at the right moment ----------------------------------------------------------

function lastTry() {
  try {
    return Number(localStorage.getItem(TRY_KEY)) || 0;
  } catch {
    return 0;
  }
}
function markTry(now) {
  try {
    localStorage.setItem(TRY_KEY, String(now));
  } catch {
    /* private mode: fine */
  }
}

// Whether a trigger should ask for a scene now (pure, tested). On app start: fewer than two
// scenes waiting and nothing made in the last 12 hours. After a Sprint, chat or placement:
// fewer than three waiting and nothing made or tried in the last 2 hours.
export function shouldGenerate(st, trigger, { now = Date.now(), tried = 0 } = {}) {
  const waiting = unplayedCustom(st).length;
  const newest = Math.max(tried, ...customScenes(st).map((s) => s.at), 0);
  if (trigger === 'start') return waiting < 2 && now - newest >= 12 * HOUR;
  return waiting < 3 && now - newest >= 2 * HOUR;
}

let busy = false;

export async function maybeGenerateScene(trigger = 'start') {
  if (busy) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  busy = true;
  try {
    if (!shouldGenerate(state, trigger, { tried: lastTry() })) return null;
    const profile = buildProfile(state);
    if (!hasSignal(profile)) return null;
    const status = await aiStatus();
    if (!status?.ai) return null;
    // Only ask when the request can be allowed: signed in, the owner's code, or an open server.
    const open = !status.accounts && !status.code;
    if (!account.user && !state.settings.accessCode && !open) return null;
    markTry(Date.now());
    const res = await post('/api/scene', { profile }, { quiet: true });
    const scene = cleanScene(res?.scene);
    if (!scene) return null;
    const added = addCustomScene(state, scene);
    if (added) save();
    return added;
  } catch {
    return null; // quietly: try again at the next natural moment
  } finally {
    busy = false;
  }
}

// Your lesson plans on this device: building one in the background while you practise, the
// popup and banner that tell you a new one is ready, and the cards it adds to Practice.
//
// Plans live in your progress (state.lessonPlans) and sync like everything else, so a plan
// built overnight by the Worker (src/lesson-plan.js) arrives with your next sync. What you've
// seen syncs through two settings, like What's new:
//   settings.seenPlan  the newest plan whose popup you've answered (Open, Later or close)
//   settings.readPlan  the newest plan you've opened or dismissed (clears the Today banner)

import { state, save, touchSettings } from './store.js';
import { account } from './account.js';
import { aiStatus, post } from './api.js';
import { chatMistakes, shouldBuild, tooSoon, draftPlan, cleanPlan, cleanPlans, planItems, planProgress, latestPlan, LOOKBACK_DAYS } from './lesson-plans.js';

export const plans = (st = state) => cleanPlans(st.lessonPlans);
export const planById = (id, st = state) => plans(st).find((p) => p.id === id) || null;
export const allPlanItems = (st = state) => plans(st).flatMap(planItems);
export const progressOf = (plan, st = state) => planProgress(plan, st.cards || {});

// The plan to show on Today: the newest one you haven't finished.
export function currentPlan(st = state) {
  const p = latestPlan(plans(st));
  return p && !progressOf(p, st).finished ? p : null;
}

// --- Is there something new to tell them? ----------------------------------------------------------

export const unseenPlan = (st = state) => {
  const p = latestPlan(plans(st));
  return p && st.settings?.seenPlan !== p.id ? p : null;
};
export const unreadPlan = (st = state) => {
  const p = latestPlan(plans(st));
  return p && st.settings?.seenPlan === p.id && st.settings?.readPlan !== p.id && !progressOf(p, st).finished ? p : null;
};

export function markPlan(id, { seen = false, read = false } = {}) {
  let changed = false;
  if (seen && state.settings.seenPlan !== id) (state.settings.seenPlan = id), (changed = true);
  if (read && state.settings.readPlan !== id) (state.settings.readPlan = id), (changed = true);
  if (!changed) return;
  touchSettings();
  save();
}

// --- Building one while you practise -------------------------------------------------------------

let busy = false;
let lastTry = 0;
const TRY_GAP = 10 * 60_000;

async function friendChatMistakes() {
  if (!account.user) return [];
  try {
    const r = await fetch('/api/lessons/mistakes', { credentials: 'same-origin' });
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data?.mistakes) ? data.mistakes : [];
  } catch {
    return [];
  }
}

// Quietly, after a coached message (and on app start). Nothing is shown if anything fails.
export async function maybeBuildPlan({ now = Date.now() } = {}) {
  if (busy || now - lastTry < TRY_GAP) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  busy = true;
  lastTry = now;
  try {
    const existing = plans();
    const since = now - LOOKBACK_DAYS * 86_400_000;
    const local = chatMistakes(state, since);
    // Too soon after the last plan: don't even ask the server for friend-chat mistakes.
    if (tooSoon(existing, { now, mode: 'practice' })) return null;
    const mistakes = [...local, ...(await friendChatMistakes())];
    if (!shouldBuild(existing, mistakes, { now, mode: 'practice' })) return null;
    let plan = draftPlan(mistakes, { now, by: 'practice', plans: existing });
    if (!plan) return null;
    // The AI's polish, when it's available to them; the plain plan otherwise.
    try {
      const status = await aiStatus();
      if (status?.ai && account.user) {
        const res = await post('/api/lessons/polish', { plan, level: state.settings.level, native: state.settings.nativeLanguage }, { quiet: true });
        plan = cleanPlan(res?.plan) || plan;
      }
    } catch {
      /* the plain plan is still a plan */
    }
    const clean = cleanPlan(plan);
    if (!clean) return null;
    state.lessonPlans = cleanPlans([clean, ...existing]);
    save();
    return clean;
  } catch {
    return null;
  } finally {
    busy = false;
  }
}

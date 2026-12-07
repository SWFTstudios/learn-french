// This device's copy of your rewrite cards (see rewrites.js). The server is the source: the pairs
// live in your friend chats, so they are fetched, not synced. Only the cards' schedules sync, with
// every other review card (state.cards, ids rw.<message id>).
//
// The copy is tagged with the account it came from, so a device that changes hands never shows
// someone else's sentences.

import { state, setCardFilter } from './store.js';
import { rewriteItem, PREFIX } from './rewrites.js';
import { isPlanId, planIdOf, cleanPlans } from './lesson-plans.js';

const KEY = 'learn-french:rewrites';
const REFRESH_EVERY = 60_000;

let copy = read();
let ids = new Set(copy.list.map((p) => p.id));
let lastFetch = 0;
let inflight = null;

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && Array.isArray(v.list)) return v;
  } catch {
    /* no storage, or a corrupt copy */
  }
  return { owner: null, list: [] };
}

const mine = () => !!state.owner && copy.owner === state.owner;

// The pairs, newest first (none while signed out, or if they belong to another account).
export const rewriteList = () => (mine() ? copy.list : []);
export const rewriteItems = () => rewriteList().map(rewriteItem);

// Is this card's rewrite here? Cards whose message was deleted (or not fetched yet on this
// device) are left out of reviews and the due count rather than shown broken.
export const isRewriteId = (id) => typeof id === 'string' && id.startsWith(PREFIX);
export const hasRewrite = (id) => mine() && ids.has(id);
// Lesson-plan cards count while their plan is kept (the newest six).
let planIds = { from: null, ids: new Set() };
const hasPlan = (id) => {
  if (planIds.from !== state.lessonPlans) planIds = { from: state.lessonPlans, ids: new Set(cleanPlans(state.lessonPlans).map((p) => p.id)) };
  return planIds.ids.has(planIdOf(id));
};
setCardFilter((id) => (isRewriteId(id) ? hasRewrite(id) : isPlanId(id) ? hasPlan(id) : true));

// Fetch the latest pairs. Resolves to true when the list changed. Quiet: offline, signed out or
// any error just keeps what is here.
export function refreshRewrites({ force = false } = {}) {
  if (inflight) return inflight;
  if (!state.owner || (!force && Date.now() - lastFetch < REFRESH_EVERY) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve(false);
  lastFetch = Date.now();
  const owner = state.owner;
  inflight = fetch('/api/friends/rewrites', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data || !Array.isArray(data.rewrites) || state.owner !== owner) return false;
      const before = JSON.stringify(rewriteList());
      copy = { owner, list: data.rewrites };
      ids = new Set(copy.list.map((p) => p.id));
      try {
        localStorage.setItem(KEY, JSON.stringify(copy));
      } catch {
        /* storage full: the copy still lasts this visit */
      }
      return JSON.stringify(copy.list) !== before;
    })
    .catch(() => false)
    .finally(() => (inflight = null));
  return inflight;
}

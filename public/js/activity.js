// Study time: minutes actively spent in the app each day, for the progress forecast.
// Time counts while the app is on screen and you've touched, typed or scrolled in the last
// 90 seconds, so leaving it open on a table doesn't count. It's saved every couple of minutes
// (and when you leave), into state.studyTime, which syncs like the rest of your progress.

import { state, save, today } from './store.js';

const TICK = 15_000;
const IDLE = 90_000;
const FLUSH_EVERY = 120_000;

let lastInput = Date.now();
let pending = 0; // ms not yet saved
let lastFlush = Date.now();
let started = false;

export function flushActivity() {
  if (pending < 5000) return;
  const t = today();
  state.studyTime ||= {};
  state.studyTime[t] = Math.round(((Number(state.studyTime[t]) || 0) + pending / 60000) * 100) / 100;
  pending = 0;
  lastFlush = Date.now();
  save();
}

// Seconds counted today that haven't been saved yet (so a page can show a live number).
export const unsavedMinutes = () => pending / 60000;

export function startActivity() {
  if (started) return;
  started = true;
  const touch = () => (lastInput = Date.now());
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) addEventListener(type, touch, { passive: true, capture: true });
  setInterval(() => {
    if (document.visibilityState !== 'visible' || Date.now() - lastInput > IDLE) return;
    pending += TICK;
    if (Date.now() - lastFlush >= FLUSH_EVERY) flushActivity();
  }, TICK);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushActivity());
  addEventListener('pagehide', flushActivity);
}

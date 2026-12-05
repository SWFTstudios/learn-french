// Calls to the AI coach endpoints on the Worker.

import { state } from './store.js';
import { reportFailure } from './connectivity.js';

const MESSAGES = {
  off: "The AI coach isn't switched on yet. Add an Anthropic API key to the Worker (see the README).",
  code: 'This coach needs an access code. Add it in Settings.',
  login: 'Create a free account to use the AI coach.',
  'trial-ended': 'Your free AI trial has ended. Parlons Pro turns the AI coach back on.',
  'monthly-limit': 'You’ve reached this month’s fair-use limit for the AI. It resets on the 1st.',
  'daily-limit': 'You’ve reached today’s limit for the free trial. It resets tomorrow.',
  budget: 'The AI coach is resting for today. Please try again tomorrow.',
  busy: 'The coach is busy right now. Try again in a minute.',
  refused: "The coach couldn't answer that one. Try rephrasing.",
  muddled: 'The coach got muddled. Please try again.',
  connection: "Couldn't reach the coach. Check your connection and try again.",
  unavailable: 'The coach is unavailable at the moment.',
  'too-long': 'That message is too long. Try something shorter.',
};

export const errorText = (code) => MESSAGES[code] || code || MESSAGES.connection;

let statusPromise = null;
export function aiStatus() {
  statusPromise ||= fetch('/api/status')
    .then((r) => (r.ok ? r.json() : { ai: false }))
    .catch(() => ({ ai: false, offline: true }));
  return statusPromise;
}

// { quiet: true } is for background requests: an account reason (signed out, trial over…)
// is thrown like any other error instead of opening the account sheet.
export async function post(path, body, { quiet = false } = {}) {
  if (!navigator.onLine) throw new Error("You're offline. The AI coach needs a connection.");
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': state.settings.accessCode || '' },
      body: JSON.stringify({ ...body, level: state.settings.level }),
    });
  } catch {
    reportFailure();
    throw new Error(errorText('connection'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Account reasons (not signed in, trial over, daily limit) open a friendly sheet from main.js.
    if (!quiet && ['login', 'trial-ended', 'daily-limit', 'monthly-limit', 'budget'].includes(data.error)) window.dispatchEvent(new CustomEvent('parlons:gate', { detail: data.error }));
    throw Object.assign(new Error(errorText(data.error)), { code: data.error });
  }
  return data;
}

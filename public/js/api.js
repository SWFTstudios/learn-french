// Calls to the AI coach endpoints on the Worker.

import { state } from './store.js';

const MESSAGES = {
  off: "The AI coach isn't switched on yet. Add an Anthropic API key to the Worker (see the README).",
  code: 'This coach needs an access code. Add it in Settings.',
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

export async function post(path, body) {
  if (!navigator.onLine) throw new Error("You're offline. The AI coach needs a connection.");
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': state.settings.accessCode || '' },
      body: JSON.stringify({ ...body, level: state.settings.level }),
    });
  } catch {
    throw new Error(errorText('connection'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errorText(data.error));
  return data;
}

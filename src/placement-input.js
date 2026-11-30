// Input checks for the placement conversation. No dependencies, so the tests
// can run without installing the Claude SDK.

import { HttpError } from './http.js';

export const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const SUPPORT = ['none', 'simplified', 'translated'];
const MAX_MESSAGES = 60;
const MAX_TEXT = 900;
const MAX_USER_TEXT = 600;

// --- Input hygiene -----------------------------------------------------------------

export function cleanSetup(body) {
  const topic = String(body.topic || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const native = String(body.native || 'English').replace(/[^\p{L}\p{M} ()'-]/gu, '').trim().slice(0, 40) || 'English';
  const minutes = Math.min(30, Math.max(1, Math.round(Number(body.minutes) || 5)));
  const elapsed = Math.min(minutes * 60 + 120, Math.max(0, Math.round(Number(body.elapsed) || 0)));
  if (!topic) throw new HttpError(400, 'Choose a topic first.');
  return { topic, native, minutes, elapsed };
}

// Assistant turns are stored as segments; the model sees the translation marked.
export const turnText = (m, native) =>
  m.role === 'assistant' && Array.isArray(m.segments)
    ? m.segments.map((s) => (s.lang === 'native' ? `[${native}] ${s.text}` : s.text)).join(' ')
    : String(m.text || '');

export function cleanMessages(raw, native, { requireUserLast = true } = {}) {
  if (!Array.isArray(raw) || !raw.length) throw new HttpError(400, 'Send a message first.');
  const msgs = raw.slice(-MAX_MESSAGES).map((m) => {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) throw new HttpError(400, 'Invalid conversation.');
    return { role: m.role, content: turnText(m, native).slice(0, MAX_TEXT), meta: m };
  });
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length) throw new HttpError(400, 'Send a message first.');
  if (requireUserLast) {
    const last = raw[raw.length - 1];
    if (last.role !== 'user' || !String(last.text || '').trim()) throw new HttpError(400, 'Send a message first.');
    if (String(last.text).length > MAX_USER_TEXT) throw new HttpError(400, 'too-long');
  }
  return msgs;
}

export const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

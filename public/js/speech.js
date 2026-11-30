// Text-to-speech (every modern browser) and speech recognition (Chrome, Edge,
// Safari) for listening and speaking practice. Both run in the browser: free.

import { state } from './store.js';

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let voices = [];

function loadVoices() {
  if (!synth) return;
  voices = synth.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('fr'));
}
if (synth) {
  loadVoices();
  synth.addEventListener?.('voiceschanged', loadVoices);
}

export const canSpeak = () => !!synth;
export const frenchVoices = () => voices;

// Prefer the chosen voice, then natural-sounding fr-FR voices.
function pickVoice(alt = false) {
  if (!voices.length) loadVoices();
  const chosen = voices.find((v) => v.name === state.settings.voice);
  const fr = voices.filter((v) => v.lang.toLowerCase().startsWith('fr-fr'));
  const ranked = [...fr, ...voices].sort((a, b) => score(b) - score(a));
  const primary = chosen || ranked[0] || null;
  if (!alt) return primary;
  return ranked.find((v) => v !== primary) || primary;
}
const score = (v) => (/(natural|neural|premium|enhanced|google)/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1) + (v.lang.toLowerCase() === 'fr-fr' ? 1 : 0);

export function stop() {
  synth?.cancel();
}

const clean = (t) => String(t).replace(/\[([a-z]+):([^\]]+)\]/g, '$2').replace(/[«»]/g, '').replace(/\s*\/\s*/g, ', ');

// Speak text; resolves when finished (or immediately if TTS is unavailable).
export function speak(text, { alt = false, rate } = {}) {
  return new Promise((resolve) => {
    if (!synth) return resolve(false);
    synth.cancel();
    const u = new SpeechSynthesisUtterance(clean(text));
    u.lang = 'fr-FR';
    const v = pickVoice(alt);
    if (v) u.voice = v;
    u.rate = rate ?? state.settings.rate ?? 0.95;
    // A second speaker without a second voice: shift the pitch.
    if (alt && v === pickVoice(false)) u.pitch = 0.8;
    // Some browsers never fire onend (no voice installed, tab in background): don't hang.
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      resolve(ok);
    };
    const guard = setTimeout(() => finish(false), 1500 + String(text).length * 110);
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    synth.speak(u);
  });
}

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const canListen = () => !!Recognition;

// Continuous dictation in French. Returns a controller with stop().
export function listen({ onText, onEnd, continuous = true }) {
  if (!Recognition) return null;
  const rec = new Recognition();
  rec.lang = 'fr-FR';
  rec.interimResults = true;
  rec.continuous = continuous;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript + ' ';
      else interim += r[0].transcript;
    }
    onText?.((finalText + interim).trim());
  };
  rec.onerror = (e) => onEnd?.(finalText.trim(), e.error);
  rec.onend = () => onEnd?.(finalText.trim());
  try {
    rec.start();
  } catch {
    return null;
  }
  return { stop: () => rec.stop() };
}

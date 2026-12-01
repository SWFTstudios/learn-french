// Input and output checks for personalised Sprint scenes (/api/scene). No dependencies, so the
// tests can run without the Claude SDK. Everything from the learner is reduced to short plain
// strings and known ids before it reaches the prompt; everything from the model goes through
// the same checker the app uses before it can be played.

import { HttpError } from './http.js';
import { PATTERNS } from '../public/js/data/functions.js';
import { cleanScene, cleanText, sceneLevel } from '../public/js/scene-rules.js';

const PATTERN_IDS = new Set(PATTERNS.map((p) => p.id));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const text = (v, n) => (typeof v === 'string' ? cleanText(v.slice(0, n), n) : '');
const ids = (v, n) => [...new Set(list(v, n * 2).filter((id) => typeof id === 'string' && PATTERN_IDS.has(id)))].slice(0, n);

export function cleanProfile(raw, level) {
  const p = isObj(raw) ? raw : {};
  const profile = {
    level: sceneLevel(level || p.level),
    topics: list(p.topics, 6).map((t) => text(t, 60)).filter(Boolean),
    partners: list(p.partners, 4)
      .map((x) => ({ name: text(x?.name, 40), role: text(x?.role, 80), mission: text(x?.mission, 200) }))
      .filter((x) => x.name),
    said: list(p.said, 8).map((t) => text(t, 160)).filter(Boolean),
    notebook: list(p.notebook, 10)
      .map((n) => ({ fr: text(n?.fr, 80), en: text(n?.en, 80) }))
      .filter((n) => n.fr),
    focus: ids(p.focus, 8),
    recent: ids(p.recent, 8),
    avoid: list(p.avoid, 12).map((t) => text(t, 60)).filter(Boolean),
  };
  const signal = profile.topics.length + profile.partners.length + profile.said.length + profile.notebook.length + profile.focus.length + profile.recent.length;
  if (!signal) throw new HttpError(400, 'Nothing to personalise yet.');
  return profile;
}

// The model's answer → a playable scene at the learner's level, or null.
export function sceneFromModel(out, level) {
  if (!isObj(out)) return null;
  return cleanScene({ ...out, level: sceneLevel(level) }, { patternIds: PATTERN_IDS });
}

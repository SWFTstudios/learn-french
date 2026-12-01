// Library → Scenes: "Made for you" first, then the built-in scenes grouped by level,
// with the learner's level before the others.

import { SCENES } from '../data/scenes.js';
import { state } from '../store.js';
import { LEVELS, sceneLevel } from '../scene-rules.js';
import { customScenes } from '../custom-scenes.js';
import { esc, fr, icon } from '../ui.js';

export const LEVEL_NAMES = { A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper intermediate', C1: 'Advanced' };

// Built-in scenes finished (personal ones are counted separately).
export function sceneProgress(st = state) {
  const done = SCENES.filter((s) => st.scenes?.[s.id]).length;
  return { done, total: SCENES.length };
}

// The learner's level, then the others from A1 up.
export function levelGroups(scenes = SCENES, level = state.settings.level) {
  const mine = sceneLevel(level);
  return [mine, ...LEVELS.filter((l) => l !== mine)]
    .map((l) => ({ level: l, scenes: scenes.filter((s) => s.level === l) }))
    .filter((g) => g.scenes.length);
}

const card = (sc, n) => {
  const done = state.scenes?.[sc.id];
  return `<a class="scene-card${done ? ' done' : ''}${sc.custom ? ' made' : ''}" href="#/sprint?scene=${encodeURIComponent(sc.id)}">
    <span class="mono muted">${sc.custom ? `${icon('sparkle')} ${esc(sc.level)}` : String(n + 1).padStart(2, '0')}${done ? ` · ${icon('check')} done` : ''}</span>
    <h3 class="voice">${fr(sc.title)}</h3>
    <p>${esc(sc.custom ? sc.reason : sc.en)}</p>
    <div class="caption sm">“${esc(sc.say.en)}”</div>
  </a>`;
};

export function scenesShelfHtml(head) {
  const mine = customScenes();
  const mineLevel = sceneLevel(state.settings.level);
  return `
  ${head}
  <p class="lede">Learn the thought, not just the translation. Each scene starts with something you want to say, then shows the natural French and the near-alternatives that would change the meaning.</p>
  ${
    mine.length
      ? `<section class="scene-group made-group">
    <h2 class="section-title">${icon('sparkle')}Made for you</h2>
    <p class="group-sub">Formed from what you talk about and practise. They take every other Sprint.</p>
    <div class="scene-grid">${mine.map(card).join('')}</div>
  </section>`
      : ''
  }
  ${levelGroups(SCENES, state.settings.level)
    .map((g) => {
      const done = g.scenes.filter((s) => state.scenes?.[s.id]).length;
      return `<section class="scene-group" data-level="${g.level}">
    <h2 class="section-title"><span class="level-tag">${g.level}</span>${esc(LEVEL_NAMES[g.level])}${g.level === mineLevel ? '<span class="pill">Your level</span>' : ''}</h2>
    <p class="group-sub">${done} of ${g.scenes.length} done</p>
    <div class="scene-grid">${g.scenes.map(card).join('')}</div>
  </section>`;
    })
    .join('')}`;
}

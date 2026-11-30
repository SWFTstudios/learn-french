// Everything that can go into practice, in one place.

import { PATTERNS, FUNCTIONS, FN_BY_ID } from './data/functions.js';
import { WORDS, WORD_SETS } from './data/words.js';
import { UPGRADES } from './data/upgrades.js';
import { FRAMES, frameSentence } from './data/frames.js';

const upgradeItems = UPGRADES.map((u) => ({
  ...u,
  kind: 'upgrade',
  fr: u.natural[0],
  ex: null,
  reg: 'fam',
}));

// Fill the frame: one item per swap. You see the frame, you supply the slot.
const frameItems = FRAMES.flatMap((f) =>
  f.swaps.map((sw, i) => ({ id: `frame.${f.id}.${i}`, kind: 'frame', frame: f.id, fill: sw.fill, fr: frameSentence(f, sw.fill), en: sw.en, reg: 'cour', ex: null, note: f.note })),
);

export const ITEMS = [...PATTERNS, ...WORDS, ...upgradeItems, ...frameItems];
export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

// Practice tracks: each is a pool of new items you can learn from.
export const TRACKS = [
  ...FUNCTIONS.map((f) => ({ id: `fn:${f.id}`, group: 'Conversation moves', name: f.name, hue: f.hue, ids: PATTERNS.filter((p) => p.fn === f.id).map((p) => p.id) })),
  ...WORD_SETS.map((s) => ({ id: `set:${s.id}`, group: 'Vocabulary', name: s.name, hue: 200, ids: s.items.map((w) => w.id) })),
  { id: 'upgrades', group: 'Say it better', name: 'Plain → natural upgrades', hue: 30, ids: UPGRADES.map((u) => u.id) },
  // Interleaved across frames (one swap of each, then the next) so drills mix.
  { id: 'frames', group: 'Sentence frames', name: 'Fill the frame: all frames', hue: 233, ids: [0, 1, 2].flatMap((i) => FRAMES.map((f) => `frame.${f.id}.${i}`)) },
  ...FRAMES.map((f) => ({ id: `frame:${f.id}`, group: 'Sentence frames', name: f.frame.replace('[]', '…'), hue: 233, ids: f.swaps.map((_, i) => `frame.${f.id}.${i}`), hidden: true })),
];
export const TRACK_BY_ID = new Map(TRACKS.map((t) => [t.id, t]));

export function itemLabel(item) {
  if (item.kind === 'pattern') return FN_BY_ID.get(item.fn)?.name || '';
  if (item.kind === 'word') return WORD_SETS.find((s) => s.id === item.set)?.name || '';
  if (item.kind === 'upgrade') return 'Say it better';
  if (item.kind === 'mine') return 'My notebook';
  if (item.kind === 'frame') return FRAMES.find((f) => f.id === item.frame)?.frame.replace('[]', '…') || 'Fill the frame';
  return '';
}

// Notebook entries become practice items too.
export function notebookItem(n) {
  return { id: n.id, kind: 'mine', fr: n.fr, en: n.en || '', fn: n.fn || '', reg: 'cour', ex: n.context ? { fr: n.context, en: '' } : null, note: n.note || '' };
}

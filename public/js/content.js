// Everything that can go into practice, in one place.

import { PATTERNS, FUNCTIONS, FN_BY_ID } from './data/functions.js';
import { WORDS, WORD_SETS } from './data/words.js';
import { UPGRADES } from './data/upgrades.js';

const upgradeItems = UPGRADES.map((u) => ({
  ...u,
  kind: 'upgrade',
  fr: u.natural[0],
  ex: null,
  reg: 'fam',
}));

export const ITEMS = [...PATTERNS, ...WORDS, ...upgradeItems];
export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

// Practice tracks: each is a pool of new items you can learn from.
export const TRACKS = [
  ...FUNCTIONS.map((f) => ({ id: `fn:${f.id}`, group: 'Conversation moves', name: f.name, hue: f.hue, ids: PATTERNS.filter((p) => p.fn === f.id).map((p) => p.id) })),
  ...WORD_SETS.map((s) => ({ id: `set:${s.id}`, group: 'Vocabulary', name: s.name, hue: 200, ids: s.items.map((w) => w.id) })),
  { id: 'upgrades', group: 'Say it better', name: 'Plain → natural upgrades', hue: 30, ids: UPGRADES.map((u) => u.id) },
];
export const TRACK_BY_ID = new Map(TRACKS.map((t) => [t.id, t]));

export function itemLabel(item) {
  if (item.kind === 'pattern') return FN_BY_ID.get(item.fn)?.name || '';
  if (item.kind === 'word') return WORD_SETS.find((s) => s.id === item.set)?.name || '';
  if (item.kind === 'upgrade') return 'Say it better';
  if (item.kind === 'mine') return 'My notebook';
  return '';
}

// Notebook entries become practice items too.
export function notebookItem(n) {
  return { id: n.id, kind: 'mine', fr: n.fr, en: n.en || '', fn: n.fn || '', reg: 'cour', ex: n.context ? { fr: n.context, en: '' } : null, note: n.note || '' };
}

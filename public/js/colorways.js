// Colorways: the lava-lamp background behind the whole app. Each one has a light and a dark
// version (the base it floats on) and four blobs of colour that drift like a lava lamp.
//
// How you get one:
//   free                 yours from the start
//   { xp, opens? }       buy with XP; some only open once you've earned `opens` XP in total
//   { stars }            buy with stars (✦), the tokens you earn from badges and weekly challenges
//   { badge, tier }      earned, never bought: reach that tier of a badge (see badges.js)
//
// A bought colorway is a ledger entry `cw.<id>` (see rewards.js), so it syncs and merges like
// every other reward. An earned one is worked out from your progress, so it needs no storage.
// Pure functions (tested), apart from applyColorway(), which touches the page.

import { balance } from './rewards.js';
import { tierOf, starsLeft } from './badges.js';

// [id, name, vibe, unlock, blobs (4 colours), light base [top, bottom], dark base [top, bottom]]
const RAW = [
  ['parlons', 'Parlons', 'Klein blue and violet. The glow shifts with each place in the app.', { free: true }, ['#5263ff', '#1f8c80', '#8c6eff', '#ffd23f'], ['#f6f4ef', '#ebe8e0'], ['#0e0f15', '#07080b']],
  ['aube', 'Aube', 'First light: peach, rose and a little gold. For early mornings.', { free: true }, ['#ff9a7a', '#ff7eb3', '#ffc861', '#b9a3ff'], ['#fbf4ef', '#f3e8e2'], ['#1a1214', '#0d090b']],
  ['brume', 'Brume', 'Morning mist on the Seine. Quiet greys and the palest blue.', { free: true }, ['#9fb4d6', '#c3c7d6', '#a9c6c4', '#b7aed4'], ['#f3f4f6', '#e7e9ed'], ['#111318', '#08090c']],

  ['ardoise', 'Ardoise', 'Paris rooftops: slate, zinc and rain. Calm and serious.', { xp: 150 }, ['#5b6b80', '#8494a8', '#3e4a5c', '#a3b1c2'], ['#f1f2f4', '#e3e6ea'], ['#0f1115', '#07080a']],
  ['lavande', 'Lavande', 'A field in Provence in July. Lavender, sage and dusk pink.', { xp: 150 }, ['#9b7bff', '#c58fd6', '#8fb59a', '#e7a3c4'], ['#f6f3fa', '#ece6f3'], ['#15111d', '#0a080f']],
  ['citron', 'Citron pressé', 'Lemon, lime and mint on a café terrace. Bright and awake.', { xp: 150 }, ['#ffe14d', '#b4e04a', '#6fe0b0', '#ffc24d'], ['#fbfaee', '#f2f0dc'], ['#13140c', '#090a05']],
  ['lagon', 'Lagon', 'Turquoise water over white sand. Breathe out.', { xp: 200 }, ['#2fd3c6', '#1f8fd6', '#7fe6d9', '#f2d6a2'], ['#eff8f7', '#e0efee'], ['#08151a', '#040b0e']],
  ['menthe', 'Menthe à l’eau', 'A cold mint cordial: fresh greens and clear aqua.', { xp: 200 }, ['#4fe0a6', '#5cc8e6', '#a6f07a', '#2fb39a'], ['#f0f8f3', '#e2f0e8'], ['#08150f', '#040b08']],
  ['pivoine', 'Pivoine', 'Peonies at the market: pink, magenta and cream.', { xp: 250 }, ['#ff5fa2', '#ff8f7a', '#d65fff', '#ffc2d6'], ['#fbf1f5', '#f3e3ea'], ['#1b0d14', '#0e060a']],
  ['mistral', 'Mistral', 'The wind that clears the sky. Cobalt, cyan and white.', { xp: 300 }, ['#2f7bff', '#4fd2ff', '#9fc2ff', '#2a4fd6'], ['#f0f5fb', '#e1eaf5'], ['#08101e', '#04080f']],
  ['foret', 'Forêt', 'Fontainebleau in autumn: moss, fern, pine and amber.', { xp: 300, opens: 1000 }, ['#3f9a5c', '#8fbf4f', '#1f5c45', '#e0a63f'], ['#f2f5ef', '#e4eadf'], ['#0b130d', '#050a06']],
  ['terre', 'Terre cuite', 'Sun-baked tiles in the south: terracotta, ochre and olive.', { xp: 400, opens: 1500 }, ['#e0703f', '#e6a84f', '#8f9a4f', '#c2523a'], ['#faf3ee', '#f1e5dc'], ['#1a0f0a', '#0d0705']],
  ['nuit', 'Nuit étoilée', 'Indigo night with a few gold stars. For late study.', { xp: 500, opens: 2500 }, ['#3a3fd6', '#6a3df0', '#ffd23f', '#1f2a8f'], ['#f0f0f8', '#e2e2f0'], ['#080a1c', '#03040d']],
  ['bordeaux', 'Bordeaux', 'A glass of red by the fire: wine, plum and rose gold.', { xp: 600, opens: 3000 }, ['#a3264f', '#6a2a6f', '#e08f7a', '#d64f5c'], ['#f8f0f2', '#efe1e5'], ['#160810', '#0b0408']],
  ['riviera', 'Riviera', 'The Côte d’Azur in August: azure, coral and sunshine.', { xp: 750, opens: 5000 }, ['#1fa3ff', '#ff7a5c', '#ffd23f', '#2fd3c6'], ['#f0f7fb', '#e3eef5'], ['#06121c', '#03090f']],

  ['aurore', 'Aurore boréale', 'Northern lights: green and violet curtains in a dark sky.', { stars: 8 }, ['#3ae0a0', '#6a5cff', '#ff6ab8', '#ff6ad5'], ['#eff8f4', '#e2efea'], ['#050f14', '#02070a']],
  ['opale', 'Opale', 'Iridescent pastels that change as they move.', { stars: 15 }, ['#a4e2dc', '#eeb6d6', '#f6e2ae', '#e0c2ff'], ['#f8f5fa', '#eeeaf3'], ['#100e16', '#07060b']],
  ['velours', 'Velours', 'Deep velvet: crimson and purple, rich and slow.', { stars: 25 }, ['#c2185b', '#7b1fa2', '#ff4f6a', '#4a148c'], ['#f8eff3', '#eee0e8'], ['#12050c', '#080206']],
  ['or', 'Feuille d’or', 'Gold leaf, champagne and bronze. You earned the shine.', { stars: 40 }, ['#ffcf4d', '#e6a23f', '#fff0b3', '#b8862f'], ['#fbf7ec', '#f2ead6'], ['#141006', '#0a0803']],

  ['cafe', 'Café crème', 'Coffee, caramel and cream: a reward for a week in a row.', { badge: 'streak', tier: 1 }, ['#a0673f', '#e0b07a', '#f2dcc2', '#6b3f26'], ['#f8f3ee', '#efe5db'], ['#140d09', '#0a0604']],
  ['braise', 'Braise', 'Glowing embers for a 30-day streak. Keep the fire going.', { badge: 'streak', tier: 3 }, ['#ff5a1f', '#ff9f1c', '#e0262f', '#ffd23f'], ['#fbf2ec', '#f3e3d9'], ['#170a05', '#0c0402']],
  ['glacier', 'Glacier', 'Ice blue, for the day a streak freeze saved you.', { badge: 'freeze', tier: 0 }, ['#8fe0ff', '#c2f0ff', '#4fa8e6', '#e6f6ff'], ['#f0f7fa', '#e1eef4'], ['#06121a', '#02080d']],
  ['jardin', 'Jardin du Luxembourg', 'Chestnut trees and flower beds, for knowing 300 words.', { badge: 'words', tier: 2 }, ['#4fbf6a', '#ff8fb3', '#ffd23f', '#2f8f5c'], ['#f1f7f1', '#e3eee3'], ['#08130b', '#040a06']],
  ['neon', 'Néon', 'Pigalle at midnight: hot pink and electric blue, for 10 perfect messages.', { badge: 'perfect', tier: 1 }, ['#ff2fa8', '#2f6bff', '#b4ff3f', '#a33fff'], ['#f6f1f8', '#ebe3f0'], ['#0c0614', '#05020a']],
  ['orage', 'Orage', 'A summer storm, for coming back after a week away. Welcome back.', { badge: 'comeback', tier: 0 }, ['#4f5cd6', '#8f9aa8', '#2f3f6b', '#ffd23f'], ['#eff1f5', '#e0e4ec'], ['#0a0c14', '#04050a']],
  ['solstice', 'Solstice', 'The longest day: 100 days with French behind you.', { badge: 'days', tier: 3 }, ['#ffb03f', '#ff6a57', '#ffe07a', '#ff8fc2'], ['#fbf5ec', '#f3e9d9'], ['#160d05', '#0b0602']],
  ['cerisier', 'Cerisier', 'Cherry blossom, for finishing 5 weekly challenges.', { badge: 'challenges', tier: 1 }, ['#ffb3c7', '#ff7aa3', '#fff0f5', '#c27aff'], ['#fbf2f5', '#f3e4ea'], ['#170b10', '#0b0508']],
  ['cosmos', 'Cosmos', 'Deep space and nebula dust, for 10,000 XP.', { badge: 'xp', tier: 5 }, ['#6a3df0', '#ff4fa8', '#2fd3ff', '#1f1a6b'], ['#f2f0f8', '#e4e0f0'], ['#06041a', '#02010b']],
  ['champagne', 'Champagne', 'Pale gold and cream, poured slowly. For the long haul.', { xp: 900, opens: 8000 }, ['#f2dcae', '#d6b37a', '#fff4dc', '#a3825a'], ['#faf6ee', '#f1eadc'], ['#13100b', '#090705']],
  ['obsidienne', 'Obsidienne', 'Volcanic glass: near black with a violet edge.', { stars: 50 }, ['#5b2a86', '#1e1b3a', '#9b6bff', '#0b0a14'], ['#f3f1f6', '#e7e3ee'], ['#08070d', '#030206']],
  ['platine', 'Platine', 'Brushed platinum. A cool sheen passes through now and then.', { stars: 60 }, ['#c9d2dc', '#8a96a8', '#eef2f6', '#3c4656'], ['#f3f4f6', '#e6e9ed'], ['#0c0e11', '#060708']],
  ['lumiere', 'Ville lumière', 'Paris at night from the rooftops: deep blue, gold and a slow glitter.', { stars: 100 }, ['#1f2a8f', '#ffd23f', '#6a3df0', '#0b0f2a'], ['#f2f1f7', '#e5e3ef'], ['#05071a', '#02030c']],
  ['ambre', 'Ambre', 'Warm amber with a glow that moves. For a 60-day streak.', { badge: 'streak', tier: 4 }, ['#e8962e', '#b8561f', '#f6cf86', '#7a2e0e'], ['#faf3ea', '#f2e6d6'], ['#150b03', '#0a0501']],
  ['emeraude', 'Émeraude', 'Deep emerald with a thread of gold, for knowing 1,200 words.', { badge: 'words', tier: 4 }, ['#1f9d6b', '#0b5c45', '#7fe0b8', '#d4af37'], ['#eff6f2', '#e0ece5'], ['#03110b', '#010805']],
  ['saphir', 'Saphir', 'Sapphire blue and silver, for 500 phrases learned.', { badge: 'phrases', tier: 4 }, ['#1f4fd6', '#0b2a7a', '#7fa8ff', '#c9d2dc'], ['#eff2f8', '#e1e7f2'], ['#030816', '#01040b']],
  ['rubis', 'Rubis', 'Ruby red with a spark of gold, for 120 conversations.', { badge: 'chats', tier: 4 }, ['#d6204f', '#7a0b2a', '#ff7a9a', '#ffd23f'], ['#f8eff2', '#efe0e5'], ['#14030a', '#0a0105']],
  ['eclair', 'Éclair', 'A storm sky that lights up now and then. For 150 perfect messages.', { badge: 'perfect', tier: 3 }, ['#f2e35a', '#6b54ff', '#9ae8ff', '#1a1446'], ['#f0f2f9', '#e2e6f3'], ['#05061a', '#02020b']],
  ['ormassif', 'Or massif', 'Solid gold, with light that moves across it. For 25,000 XP.', { badge: 'xp', tier: 6 }, ['#d9ad4c', '#8f6a24', '#f4e2b0', '#6b4510'], ['#faf6ea', '#f1e9d3'], ['#120d03', '#080601']],
  ['eclipse', 'Éclipse', 'A ring of fire around a black sun. For reaching C2.', { badge: 'level', tier: 3 }, ['#ff9a3a', '#1c1a2c', '#6a3aff', '#000000'], ['#f7f1ec', '#ece3dc'], ['#0a0503', '#030100']],
  ['diamant', 'Diamant', 'Light split into every colour, always shifting. For a 365-day streak.', { badge: 'streak', tier: 6 }, ['#bfe6ff', '#e2c6ff', '#fff0c4', '#7fb2ff'], ['#f4f6fa', '#e8ecf3'], ['#070a12', '#020409']],

  // Added with the colour-wheel library.
  ['pastel', 'Pastel', 'Sugared almonds from a pâtisserie window: sky, rose and butter.', { xp: 120 }, ['#a8c8f0', '#f0b0c8', '#f0e0a0', '#c8b8f0'], ['#f3f3f0', '#e7e7e3'], ['#1a1d24', '#0d0f13']],
  ['miel', 'Miel', 'Honey on warm bread: gold, caramel and cream. Analogous and soft.', { xp: 250 }, ['#e2a54a', '#c9773a', '#f0d49a', '#8a5a2a'], ['#f6f1e8', '#ebe4d7'], ['#1f1a15', '#100d0a']],
  ['sauge', 'Sauge', 'Sage, olive leaves and old stone. Green that never shouts.', { xp: 300 }, ['#8fae8b', '#5f8a72', '#d6cf9e', '#3f5a4a'], ['#f2f1eb', '#e5e5dc'], ['#181b1b', '#0c0d0e']],
  ['encre', 'Encre', 'Ink on good paper: navy in every depth. Quiet and serious.', { xp: 400, opens: 2500 }, ['#2c3e78', '#1a2650', '#5a70b0', '#0e1530'], ['#edecea', '#dfdddb'], ['#0f1019', '#07080d']],
  ['mer', 'Mer et sable', 'Atlantic blue held against warm sand. Complementary, kept calm.', { xp: 450, opens: 1500 }, ['#2a7fb8', '#e0b070', '#a8d0d8', '#1a4a6a'], ['#edefed', '#dee2df'], ['#0f161f', '#070b10']],
  ['corail', 'Corail', 'Coral and rose at golden hour, side by side on the wheel.', { xp: 500, opens: 2000 }, ['#f08a6c', '#d9607e', '#f7c2a0', '#a0405a'], ['#f7f0e9', '#ece2da'], ['#211718', '#110c0c']],
  ['lagune', 'Lagune', 'Deep lagoon blue with a sunset of apricot and gold on the far side.', { xp: 700, opens: 4000 }, ['#2a9fd6', '#e8875a', '#f2c86a', '#1a5a8a'], ['#edf1ef', '#dee4e1'], ['#0f1922', '#070d11']],
  ['rouille', 'Rouille', 'Rust and slate: an old Paris balcony after rain.', { xp: 800, opens: 6000 }, ['#b8552e', '#4a6a8a', '#e0b090', '#5a2a1a'], ['#f4ede6', '#e8dfd5'], ['#1b1313', '#0e0909']],
  ['figue', 'Figue', 'Ripe fig, its leaf and a drizzle of honey.', { xp: 1000, opens: 10000 }, ['#8a3a6a', '#8ab04a', '#e0a04a', '#4a1a3a'], ['#f2ece9', '#e5ddda'], ['#171018', '#0c080c']],
  ['perle', 'Perle', 'Pearl, oyster and the faintest lilac. Light at every depth.', { stars: 15 }, ['#e6ddd2', '#cfc4d8', '#f6f0e6', '#a89cb0'], ['#f6f4ee', '#ece8e1'], ['#201f21', '#101011']],
  ['agrume', 'Agrume', 'Orange zest against a blue and violet dusk.', { stars: 20 }, ['#f0a030', '#3a7ad6', '#8a5ad6', '#a0501a'], ['#f7f1e6', '#ece4d6'], ['#211913', '#110d09']],
  ['prune', 'Prune', 'Plum and saffron, opposite on the wheel, kept far apart.', { stars: 25 }, ['#6e3a80', '#e0a43a', '#c8a0c8', '#3a1a4a'], ['#f0ecea', '#e3dddb'], ['#15101a', '#0a080d']],
  ['cuivre', 'Cuivre et pin', 'Copper pans and pine green: a country kitchen in winter.', { stars: 30 }, ['#c8733e', '#2e6b58', '#e8c49a', '#6a3a1a'], ['#f5eee7', '#e9e1d7'], ['#1d1514', '#0f0a0a']],
  ['minuit', 'Minuit néon', 'Teal and pink neon on a midnight-blue street.', { stars: 40 }, ['#26d0c0', '#ff5f8a', '#3a3fd6', '#0e1a3a'], ['#edf3ee', '#dee7e0'], ['#0e1e20', '#070f10']],
  ['vitrail', 'Vitrail', 'Sainte-Chapelle at noon: ruby, sapphire and gold glass.', { stars: 50 }, ['#b8374a', '#2f66c8', '#e2b23a', '#4a1a3a'], ['#f4ece8', '#e8ddd7'], ['#1b1015', '#0e080a']],
  ['tourmaline', 'Tourmaline', 'Watermelon tourmaline: rose, green and a cool blue. For 50 conversations.', { badge: 'chats', tier: 3 }, ['#d4467a', '#3fb896', '#6fa0e0', '#6a1a3a'], ['#f5ecea', '#eadedb'], ['#1e111a', '#0f080d']],
  ['jade', 'Jade', 'Carved jade with coral and amber, for knowing 2,500 words.', { badge: 'words', tier: 5 }, ['#2fae84', '#d65a6a', '#e0a85a', '#0e4a3a'], ['#edf1eb', '#dfe5db'], ['#0f1b1a', '#070d0d']],
  ['bauhaus', 'Bauhaus', 'Red, blue and yellow, with one in charge. For a 100-day streak.', { badge: 'streak', tier: 5 }, ['#d64a32', '#2a4ab8', '#f0c030', '#1a1a2a'], ['#f5ece6', '#eaded6'], ['#1e1213', '#0f0809']],
];

// Rarity, from what it takes to get one. You can tell someone's progress at a glance from theirs.
export const RARITIES = [
  { id: 'common', name: 'Common' },
  { id: 'rare', name: 'Rare' },
  { id: 'epic', name: 'Epic' },
  { id: 'legendary', name: 'Legendary' },
  { id: 'mythic', name: 'Mythic' },
];
const FIXED_RARITY = { lumiere: 'legendary', eclair: 'legendary', ormassif: 'legendary', ambre: 'epic', eclipse: 'mythic', diamant: 'mythic', cosmos: 'legendary', or: 'epic', velours: 'epic', platine: 'epic', obsidienne: 'epic' };
function rarityFor(id, u) {
  if (FIXED_RARITY[id]) return FIXED_RARITY[id];
  if (u.free) return 'common';
  if (u.xp) return u.xp < 400 ? 'common' : 'rare';
  if (u.stars) return u.stars < 20 ? 'rare' : 'epic';
  return u.tier <= 2 ? 'rare' : 'epic';
}
// Each colorway is built on one colour-wheel harmony, shown in its sheet.
export const FAMILIES = [
  { id: 'analogous', name: 'Analogous', blurb: 'Neighbours on the colour wheel. The calmest kind of colour.' },
  { id: 'complementary', name: 'Complementary', blurb: 'Opposites, held far apart: one fills the sky, the other touches a corner.' },
  { id: 'split', name: 'Split complementary', blurb: 'One hue and the two either side of its opposite. Lively but balanced.' },
  { id: 'triadic', name: 'Triadic', blurb: 'Three hues evenly spaced. One leads and two stay quiet.' },
  { id: 'mono', name: 'Monochrome', blurb: 'One hue across many depths. You notice the depth before the colour.' },
  { id: 'iridescent', name: 'Iridescent', blurb: 'Hues that drift into each other as the background moves.' },
];
const FAMILY_OF = {
  analogous: 'aube brume lavande citron lagon menthe pivoine mistral foret terre cafe braise glacier solstice cerisier miel sauge corail ambre ormassif or',
  complementary: 'nuit orage mer rouille prune cuivre minuit eclair neon',
  split: 'parlons lagune figue agrume tourmaline jade emeraude rubis',
  triadic: 'riviera jardin pastel bauhaus vitrail cosmos',
  mono: 'ardoise bordeaux champagne perle obsidienne platine encre saphir velours',
  iridescent: 'aurore opale lumiere eclipse diamant',
};
const FAMILY = Object.fromEntries(Object.entries(FAMILY_OF).flatMap(([f, ids]) => ids.split(' ').map((id) => [id, f])));
export const familyOf = (c) => FAMILIES.find((f) => f.id === c.family);

// A moving effect on top of the aura, for the rarest: a sheen of light, a flash of lightning,
// or an iridescent shimmer.
const FX = { or: 'sheen', ormassif: 'sheen', platine: 'sheen', ambre: 'sheen', champagne: 'sheen', eclair: 'flash', lumiere: 'shimmer', diamant: 'shimmer', cosmos: 'shimmer', eclipse: 'sheen', opale: 'shimmer', aurore: 'shimmer' };

export const COLORWAYS = RAW.map(([id, name, vibe, unlock, blobs, light, dark]) => ({ id, name, vibe, unlock, blobs, light, dark, rarity: rarityFor(id, unlock), fx: FX[id] || '', family: FAMILY[id] || 'analogous' }));
export const rarityName = (c) => RARITIES.find((r) => r.id === c.rarity)?.name || 'Common';
export const DEFAULT = 'parlons';
const BY_ID = new Map(COLORWAYS.map((c) => [c.id, c]));
export const colorway = (id) => BY_ID.get(id) || BY_ID.get(DEFAULT);

const owns = (s, id) => !!(s.ledger || {})[`cw.${id}`];
const earnedXp = (s) => Object.values(s.days || {}).reduce((t, n) => t + Math.max(0, Number(n) || 0), 0);

// How a colorway is unlocked, in a few words: "Free", "300 XP", "✦ 15", "30-day streak".
export function unlockLabel(c, badgeName = (b, t) => `${b} tier ${t + 1}`) {
  const u = c.unlock;
  if (u.free) return 'Free';
  if (u.xp) return `${u.xp} XP`;
  if (u.stars) return `✦ ${u.stars}`;
  return badgeName(u.badge, u.tier);
}

// Is it yours to use?
export function unlocked(s, c, now = new Date()) {
  const u = c.unlock;
  if (u.free) return true;
  if (u.xp || u.stars) return owns(s, c.id);
  return tierOf(s, u.badge, now) >= u.tier;
}

// Why it can't be bought right now ('' if it can). Earned colorways can't be bought.
export function whyNotColorway(s, c, now = new Date()) {
  const u = c.unlock;
  if (unlocked(s, c, now)) return 'Yours';
  if (u.badge) return 'Earn it';
  if (u.opens && earnedXp(s) < u.opens) return `Opens at ${u.opens.toLocaleString('en-US')} XP`;
  if (u.xp && balance(s) < u.xp) return `${u.xp - balance(s)} XP to go`;
  if (u.stars && starsLeft(s, now) < u.stars) return `✦ ${u.stars - starsLeft(s, now)} to go`;
  return '';
}

// Buy one. Returns true if it worked.
export function buyColorway(s, id, now = Date.now()) {
  const c = BY_ID.get(id);
  if (!c || (!c.unlock.xp && !c.unlock.stars) || whyNotColorway(s, c, new Date(now))) return false;
  s.ledger = { ...(s.ledger || {}), [`cw.${id}`]: { c: c.unlock.xp || 0, s: c.unlock.stars || 0, t: now } };
  return true;
}

// The colorway to show: the chosen one if it's yours, otherwise the default.
export function activeColorway(s, now = new Date()) {
  const c = BY_ID.get(s.settings?.colorway);
  return c && unlocked(s, c, now) ? c : colorway(DEFAULT);
}

export const unlockedCount = (s, now = new Date()) => COLORWAYS.filter((c) => unlocked(s, c, now)).length;

// "#5263ff" → "82 99 255", for rgb(var(--x) / alpha).
export const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

// The CSS custom properties a colorway sets, for light or dark. The default colorway sets none,
// so the stylesheet's own tokens (and each tab's glow) show through.
export function colorwayVars(c, dark) {
  if (c.id === DEFAULT) return {};
  const [top, bottom] = dark ? c.dark : c.light;
  const vars = { '--bg': bottom, '--bg-top': top, '--bg-bottom': bottom };
  c.blobs.forEach((hex, i) => (vars[`--cw${i + 1}`] = rgb(hex)));
  return vars;
}

const VAR_NAMES = ['--bg', '--bg-top', '--bg-bottom', '--cw1', '--cw2', '--cw3', '--cw4'];
const CACHE_KEY = 'parlons:colorway';

// Paint the page with a colorway (browser only). Also remembers it for theme.js, which applies it
// before the first paint next time, so the background never flashes.
export function applyColorway(c, dark) {
  const root = document.documentElement;
  const vars = colorwayVars(c, dark);
  for (const k of VAR_NAMES) root.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.cw = c.id;
  if (c.fx) root.dataset.fx = c.fx;
  else delete root.dataset.fx;
  try {
    if (c.id === DEFAULT) localStorage.removeItem(CACHE_KEY);
    else localStorage.setItem(CACHE_KEY, JSON.stringify({ light: colorwayVars(c, false), dark: colorwayVars(c, true), fx: c.fx }));
  } catch {
    // Storage blocked: the colorway still applies once the app loads.
  }
  return vars['--bg-top'];
}

// A small static preview of a colorway, as the app draws it: one aura of light from above,
// a quieter counter-glow, the colour pulled towards the base.
export function previewStyle(c, dark) {
  const [top, bottom] = dark ? c.dark : c.light;
  const k = dark ? 72 : 46; // a swatch is small: show the colour a little stronger than the page does
  const mix = (hex, p) => `color-mix(in oklab, ${hex} ${p}%, ${bottom})`;
  const [b1, b2, b3] = c.blobs;
  return `background:radial-gradient(170% 110% at 30% -10%, ${mix(b1, k)} 0%, transparent 70%),radial-gradient(120% 80% at 105% 108%, ${mix(b2, Math.round(k * 0.7))} 0%, transparent 70%),radial-gradient(90% 60% at -10% 75%, ${mix(b3, Math.round(k * 0.4))} 0%, transparent 70%),linear-gradient(180deg, ${top}, ${bottom})`;
}

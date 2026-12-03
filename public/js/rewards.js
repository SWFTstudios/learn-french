// XP rewards: XP you earn can be spent. Nothing about earning changes: your XP total only goes
// up. What you've bought is a ledger (id → { c: cost, t: when }) that only ever grows, so it
// merges between devices without double-spending: balance = XP earned − cost of everything in it.
//
//   streak freeze  bridges one missed day so your streak survives (up to 2 held at once)
//   chat colours   new bubble colours for your messages
//
// Everything here is kept on the device and synced with the rest of your progress. It is
// cosmetic and motivational: nothing here costs the server anything.

export const MAX_FREEZES = 2;
const DAY = 86_400_000;

export const CATALOG = [
  { id: 'freeze', kind: 'freeze', name: 'Streak freeze', cost: 50, blurb: 'Miss a day and your streak survives. It’s used automatically, only if it saves a streak.' },
  { id: 'th.violet', kind: 'theme', theme: 'violet', name: 'Violet bubbles', cost: 120, blurb: 'Your chat bubbles in deep violet.' },
  { id: 'th.sunset', kind: 'theme', theme: 'sunset', name: 'Sunset bubbles', cost: 120, blurb: 'Your chat bubbles in warm coral.' },
];
export const FREE_THEMES = ['blue', 'green'];
export const THEMES = [...FREE_THEMES, ...CATALOG.filter((i) => i.kind === 'theme').map((i) => i.theme)];

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const dayKey = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const earned = (s) => Object.values(s.days || {}).reduce((t, n) => t + Math.max(0, num(n)), 0);
export const spent = (s) => Object.values(s.ledger || {}).reduce((t, e) => t + Math.max(0, num(e?.c)), 0);
export const balance = (s) => Math.max(0, earned(s) - spent(s));

const usedFreezeIds = (s) => new Set(Object.values(s.frozen || {}));
export const freezeIds = (s) => Object.keys(s.ledger || {}).filter((k) => k.startsWith('fz.'));
export const freezesLeft = (s) => freezeIds(s).filter((id) => !usedFreezeIds(s).has(id)).length;
export const owns = (s, id) => !!(s.ledger || {})[id];

// Why an item can't be bought right now, or '' if it can.
export function whyNot(s, item) {
  if (item.kind === 'theme' && owns(s, item.id)) return 'Owned';
  if (item.kind === 'freeze' && freezesLeft(s) >= MAX_FREEZES) return `You hold ${MAX_FREEZES} already`;
  if (balance(s) < item.cost) return `${item.cost - balance(s)} XP to go`;
  return '';
}

// Buy one. Returns the ledger id, or null if it can't be bought.
export function buy(s, itemId, now = Date.now()) {
  const item = CATALOG.find((i) => i.id === itemId);
  if (!item || whyNot(s, item)) return null;
  const id = item.kind === 'freeze' ? `fz.${now.toString(36)}${Math.random().toString(36).slice(2, 6)}` : item.id;
  s.ledger = { ...(s.ledger || {}), [id]: { c: item.cost, t: now } };
  return id;
}

// The bubble colour to show: the chosen one if it's free or owned, otherwise blue.
export function chatTheme(s) {
  const t = s.settings?.chatTheme;
  return FREE_THEMES.includes(t) || owns(s, `th.${t}`) ? t : 'blue';
}
export const ownedThemes = (s) => THEMES.filter((t) => FREE_THEMES.includes(t) || owns(s, `th.${t}`));

// Called when the app opens: if the days since you last practised (not counting today) can all
// be covered by freezes you hold, spend them so the streak continues. All or nothing: freezes
// are never used on a gap that would break the streak anyway.
export function applyFreezes(s, now = new Date()) {
  const last = Object.keys(s.days || {}).filter((k) => num(s.days[k]) > 0).sort().at(-1);
  if (!last) return 0;
  const missed = [];
  for (let t = Date.parse(`${last}T12:00:00Z`) + DAY; ; t += DAY) {
    const key = new Date(t).toISOString().slice(0, 10);
    if (key >= dayKey(now)) break; // today isn't missed yet
    if (!num(s.days[key]) && !(s.frozen || {})[key]) missed.push(key);
    if (missed.length > MAX_FREEZES + 1) return 0;
  }
  if (!missed.length) return 0;
  const free = freezeIds(s).filter((id) => !usedFreezeIds(s).has(id));
  if (missed.length > free.length) return 0;
  s.frozen = { ...(s.frozen || {}) };
  missed.forEach((key, i) => (s.frozen[key] = free[i]));
  return missed.length;
}

// What you've bought, newest first: { id, name, cost, at, usedOn }. A freeze shows the day it covered, once used.
export function history(s, names = {}) {
  const usedOn = {};
  for (const [day, id] of Object.entries(s.frozen || {})) usedOn[id] = day;
  return Object.entries(s.ledger || {})
    .map(([id, e]) => {
      const item = CATALOG.find((i) => i.id === (id.startsWith('fz.') ? 'freeze' : id));
      const name = item?.name || (id.startsWith('cw.') ? `${names[id.slice(3)] || 'A'} colorway` : 'Reward');
      return { id, name, cost: Math.max(0, num(e?.c)), stars: Math.max(0, num(e?.s)), at: num(e?.t), usedOn: usedOn[id] || null };
    })
    .sort((a, b) => b.at - a.at);
}

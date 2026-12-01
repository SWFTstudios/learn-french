// Portraits for the conversation partners: small, original illustrations drawn in SVG,
// so they work offline and in both themes. Each character gets a face, hair, skin tone
// and outfit of their own; anyone without a portrait falls back to their initial.

import { esc } from './ui.js';

// skin, hair colour, hair style, outfit colour, extras
const PEOPLE = {
  cafe: { name: 'Léa', skin: '#f1c4a1', hair: '#8b3a1d', style: 'long', shirt: '#ff7a5c', extras: ['earrings'] },
  debat: { name: 'Marc', skin: '#e8b48c', hair: '#3a281d', style: 'short', shirt: '#2f3f8f', extras: ['glasses', 'beard'] },
  plans: { name: 'Inès', skin: '#c68a5e', hair: '#22140e', style: 'curlyLong', shirt: '#1f9c86', extras: ['hoops'] },
  entretien: { name: 'Mme Bernard', skin: '#efc8a6', hair: '#b8b2aa', style: 'bob', shirt: '#4b3a8f', extras: ['glasses', 'collar'] },
  diner: { name: 'Sophie', skin: '#f6d2b8', hair: '#d9ab4e', style: 'bun', shirt: '#d9467f', extras: [] },
  proprio: { name: 'M. Leroy', skin: '#e3ae86', hair: '#c4bdb4', style: 'bald', shirt: '#8a6a3e', extras: ['mustache', 'collar'] },
  conseil: { name: 'Yanis', skin: '#8a5636', hair: '#140d09', style: 'fade', shirt: '#3a62d6', extras: [] },
  cousin: { name: 'Joey', skin: '#d6a079', hair: '#5a3a22', style: 'beanie', shirt: '#5aa0e6', extras: ['stubble'] },
  libre: { name: 'Camille', skin: '#b5764f', hair: '#2a1911', style: 'pixie', shirt: '#3f9a4f', extras: ['earrings'] },
  placement: { name: 'Chloé', skin: '#f2cbae', hair: '#3b2418', style: 'bangs', shirt: '#f0a04b', extras: [] },
};

// Hair behind the head (long styles) and in front of it (fringes, caps).
const HAIR_BACK = {
  long: 'M18.5 29C17 14 47 14 45.5 29L47 50Q40 53 37 49L37 37H27V49Q24 53 17 50Z',
  curlyLong: 'M16 30C13 12 51 12 48 30C51 36 49 44 46 49Q39 52 37 47V37H27V47Q25 52 18 49C15 44 13 36 16 30Z',
  bob: 'M18.5 28C18.5 13 45.5 13 45.5 28L46 40Q41 42.5 38 40V36H26V40Q23 42.5 18 40Z',
  bangs: 'M19 28C19 13 45 13 45 28L45.5 44Q40 46 37.5 43V36H26.5V43Q24 46 18.5 44Z',
};
const HAIR_FRONT = {
  long: 'M20.5 28C20 15.5 44 15.5 43.5 28C41 21 35 19.5 30 20.5C26.5 21.2 22.5 23.5 20.5 28Z',
  curlyLong: 'M20 27.5C19.5 15 44.5 15 44 27.5C42 22 38 20 33 20.5C28 20 23 22 20 27.5Z',
  short: 'M20.6 27C19.8 14.5 44.2 14.5 43.4 27C42.6 22.5 39 19.6 33 19.8C28 19.6 23.5 21 21.8 24.5Q21 25.6 20.6 27Z',
  bob: 'M20.5 26.5C21 15.5 43 15.5 43.5 26.5Q38 22.5 31 22.8Q24.5 23 20.5 26.5Z',
  bangs: 'M20.5 26.8C20.5 15 43.5 15 43.5 26.8Q42 24.5 40 24.6Q38 25 36 23.8Q34 25 31.5 24.2Q29 25 27 23.9Q24.5 25.2 22.5 24.4Q21.2 25 20.5 26.8Z',
  bun: 'M20.7 27C20.2 15.5 43.8 15.5 43.3 27C41.5 21.5 37 19.6 32 19.6C27 19.6 22.5 21.5 20.7 27Z',
  fade: 'M21.2 25.5C21 16.5 43 16.5 42.8 25.5C41 21.5 37 20 32 20C27 20 23 21.5 21.2 25.5Z',
};

// A darker version of a hex colour (for the neck and ears).
function darken(hex, k = 0.82) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v * k + [90, 46, 26][i] * (1 - k)));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

const curls = (pts, r, fill) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`).join('');

function portrait(p) {
  const shade = darken(p.skin);
  const back = HAIR_BACK[p.style] ? `<path d="${HAIR_BACK[p.style]}" fill="${p.hair}"/>` : '';
  let front = HAIR_FRONT[p.style] ? `<path d="${HAIR_FRONT[p.style]}" fill="${p.hair}"/>` : '';
  if (p.style === 'curlyLong') front += curls([[21, 20], [26, 16], [32, 15], [38, 16], [43, 20]], 3.6, p.hair);
  if (p.style === 'bun') front = `<circle cx="32" cy="11.5" r="5.2" fill="${p.hair}"/>` + front;
  if (p.style === 'pixie') front = curls([[21.5, 24], [22.5, 19], [26.5, 15.8], [32, 14.6], [37.5, 15.8], [41.5, 19], [42.5, 24], [29, 18.5], [35, 18.5]], 3.7, p.hair);
  if (p.style === 'bald') front = `<path d="M20.4 30C20 25 21 22.5 22.6 21.5L23.2 30Z" fill="${p.hair}"/><path d="M43.6 30C44 25 43 22.5 41.4 21.5L40.8 30Z" fill="${p.hair}"/><ellipse cx="28" cy="18.5" rx="3.2" ry="1.4" fill="#fff" opacity="0.28"/>`;
  if (p.style === 'beanie')
    front = `<path d="M21.5 25.5C21.5 22.5 24 21.5 26 21.6L38 21.6C40 21.5 42.5 22.5 42.5 25.5Z" fill="${p.hair}"/><path d="M19.8 24C19.5 10 44.5 10 44.2 24Z" fill="#ffd23f"/><rect x="19" y="21.5" width="26" height="5" rx="2.5" fill="#f0c016"/><circle cx="32" cy="9.6" r="3" fill="#ffe27d"/>`;

  const x = new Set(p.extras);
  const extras = [
    x.has('beard') ? `<path d="M21.6 31C22 41 27 44.5 32 44.5C37 44.5 42 41 42.4 31Q40.5 37 37 38Q32 36 27 38Q23.5 37 21.6 31Z" fill="${p.hair}"/>` : '',
    x.has('stubble') ? `<path d="M22.5 33C24 41 28 43.5 32 43.5C36 43.5 40 41 41.5 33Q39 39 32 39.5Q25 39 22.5 33Z" fill="${p.hair}" opacity="0.35"/>` : '',
    x.has('mustache') ? `<path d="M26.8 34.6Q29.5 32 32 33.6Q34.5 32 37.2 34.6Q34.5 35.4 32 34.6Q29.5 35.4 26.8 34.6Z" fill="${p.hair}"/>` : '',
    x.has('glasses') ? '<g fill="none" stroke="#1d1d24" stroke-width="1.2"><circle cx="27.6" cy="29" r="3.4"/><circle cx="36.4" cy="29" r="3.4"/><path d="M31 29h2M20.8 28.4l3.4.4M43.2 28.4l-3.4.4"/></g>' : '',
    x.has('earrings') ? '<circle cx="21" cy="34.2" r="1.1" fill="#ffd23f"/><circle cx="43" cy="34.2" r="1.1" fill="#ffd23f"/>' : '',
    x.has('hoops') ? '<g fill="none" stroke="#ffd23f" stroke-width="1"><circle cx="20.8" cy="35.4" r="2"/><circle cx="43.2" cy="35.4" r="2"/></g>' : '',
  ].join('');
  const collar = x.has('collar') ? '<path d="M26 46.5L32 53L38 46.5L35.5 45L32 48.5L28.5 45Z" fill="#f4f1ea"/>' : '';

  return `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><radialGradient id="bg-${p.id}-${p.hue}" cx="35%" cy="25%" r="85%"><stop offset="0" stop-color="hsl(${p.hue} 75% 70%)"/><stop offset="1" stop-color="hsl(${p.hue} 55% 38%)"/></radialGradient></defs>
    <rect width="64" height="64" fill="url(#bg-${p.id}-${p.hue})"/>
    ${back}
    <path d="M9 66C10 52 20 46 32 46C44 46 54 52 55 66Z" fill="${p.shirt}"/>
    ${collar}
    <path d="M27.5 37h9v7.5Q32 47.5 27.5 44.5Z" fill="${shade}"/>
    <ellipse cx="21" cy="30.5" rx="2.2" ry="3" fill="${shade}"/><ellipse cx="43" cy="30.5" rx="2.2" ry="3" fill="${shade}"/>
    <ellipse cx="32" cy="29" rx="11" ry="12.8" fill="${p.skin}"/>
    ${front}
    <ellipse cx="27.6" cy="29.4" rx="1.3" ry="1.5" fill="#2a1d17"/><ellipse cx="36.4" cy="29.4" rx="1.3" ry="1.5" fill="#2a1d17"/>
    <ellipse cx="25.5" cy="34" rx="2.2" ry="1.3" fill="#ff8a7a" opacity="0.28"/><ellipse cx="38.5" cy="34" rx="2.2" ry="1.3" fill="#ff8a7a" opacity="0.28"/>
    <path d="M28.6 35.6Q32 38.4 35.4 35.6" fill="none" stroke="#8a3f2e" stroke-width="1.3" stroke-linecap="round"/>
    ${extras}
  </svg>`;
}

const cache = new Map();

// <span class="avatar …"> with the person's portrait (or their initial). `size`: '', 'sm' or 'big'.
export function avatar(id, { name = '', hue = 230, size = '' } = {}) {
  const p = PEOPLE[id];
  const cls = `avatar${size ? ' ' + size : ''}${p ? ' pic' : ''}`;
  const label = esc(p?.name || name);
  if (!p) return `<span class="${cls}" style="--h:${hue}" aria-hidden="true">${esc((name || '?')[0])}</span>`;
  const key = `${id}:${hue}`;
  if (!cache.has(key)) cache.set(key, portrait({ ...p, id, hue }));
  return `<span class="${cls}" style="--h:${hue}" role="img" aria-label="${label}">${cache.get(key)}</span>`;
}

export const hasPortrait = (id) => !!PEOPLE[id];

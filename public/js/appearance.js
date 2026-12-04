// Light / Dark / Auto, the colorway and whether the background moves. Auto leaves data-theme
// unset so the CSS follows the device.

import { state } from './store.js';
import { activeColorway, applyColorway } from './colorways.js';

export const isDark = () => {
  const t = state.settings.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// a × t + b × (1 − t), as a hex colour.
export function mixHex(a, b, t) {
  const [x, y] = [hexRgb(a), hexRgb(b)];
  return `#${x.map((v, i) => Math.round(v * t + y[i] * (1 - t)).toString(16).padStart(2, '0')).join('')}`;
}

// Which colour layers are on, as attributes on <html> the stylesheet reads.
export function applyWordColors() {
  const root = document.documentElement;
  for (const [key, attr] of [['colorVerbs', 'noVerbs'], ['colorAgree', 'noAgree'], ['colorCasual', 'noCasual']]) {
    if (state.settings[key] === false) root.dataset[attr] = '';
    else delete root.dataset[attr];
  }
}

let painted = null; // the colorway last painted, so saving progress doesn't repaint it

export function applyTheme() {
  const t = state.settings.theme;
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  if (state.settings.lava === false) root.dataset.still = '';
  else delete root.dataset.still;
  applyWordColors();
  const dark = isDark();
  const c = activeColorway(state);
  if (painted?.key !== `${c.id}:${dark}`) painted = { key: `${c.id}:${dark}`, top: applyColorway(c, dark) };
  const { top } = painted;
  // Browser chrome (address bar, status bar) follows the theme and colorway too.
  // It takes the colour of the aura at the top of the screen, not the plain base, so the status
  // bar blends into the background instead of sitting on it as a band.
  const base = top || (dark ? '#0b0c10' : '#f2f0ea');
  const glow = mixHex(c.blobs[0], base, dark ? 0.34 : 0.22);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.content = glow;
  });
}

// A hidden tab doesn't need a moving background.
export function bindAppearance() {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) document.documentElement.dataset.hidden = '';
    else delete document.documentElement.dataset.hidden;
  });
}

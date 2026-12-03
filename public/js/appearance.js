// Light / Dark / Auto, the colorway and whether the background moves. Auto leaves data-theme
// unset so the CSS follows the device.

import { state } from './store.js';
import { activeColorway, applyColorway } from './colorways.js';

export const isDark = () => {
  const t = state.settings.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};

let painted = null; // the colorway last painted, so saving progress doesn't repaint it

export function applyTheme() {
  const t = state.settings.theme;
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  if (state.settings.lava === false) root.dataset.still = '';
  else delete root.dataset.still;
  const dark = isDark();
  const c = activeColorway(state);
  if (painted?.key !== `${c.id}:${dark}`) painted = { key: `${c.id}:${dark}`, top: applyColorway(c, dark) };
  const { top } = painted;
  // Browser chrome (address bar, status bar) follows the theme and colorway too.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.content = top || (dark ? '#0b0c10' : '#f2f0ea');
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

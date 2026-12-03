// Swipe left or right on one of the four main pages (Today, Library, Practice, Chat) to move to
// the next or previous one, like paging between tabs in a native app. The page follows your finger
// a little, then slides across. It stays out of the way of anything else that uses a sideways
// drag: carousels and scrolling rows, text fields, sliders, open sheets and the tour card, and
// the screen edges (where iOS has its own back gesture).

export const TABS = ['#/', '#/library', '#/practice', '#/chat'];

// Which main tab a hash belongs to, if it is one of the pages you can swipe on.
export function tabOf(hash) {
  const [a = '', b = ''] = String(hash || '').replace(/^#\/?/, '').split('?')[0].split('/');
  if (!a) return 0;
  if (a === 'library') return 1; // the library and its sections
  if (a === 'practice' && !b) return 2;
  if ((a === 'chat' || a === 'coach') && !b) return 3; // the hub, not a conversation
  return -1;
}

// The hash to go to for a swipe (dir +1 = next, −1 = previous), or null at either end.
export function neighbour(hash, dir) {
  const i = tabOf(hash);
  if (i < 0) return null;
  const j = i + dir;
  return j >= 0 && j < TABS.length ? TABS[j] : null;
}

// Is this a deliberate sideways swipe? Far enough, mostly horizontal, and not a slow drag.
export const isSwipe = (dx, dy, ms) => Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 2 && ms < 700;

const EDGE = 24;
const BLOCK = 'input, textarea, select, [contenteditable], .sheet-wrap, .wn-card, .tabbar, .composer, [data-noswipe], .tip-panel';

function scrollsSideways(el, stop) {
  for (let n = el; n && n !== stop; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2) {
      const o = getComputedStyle(n).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
  }
  return false;
}

export function bindSwipeNav(app, { reduced = () => false } = {}) {
  let start = null;
  let main = null;

  const reset = (animate) => {
    if (!main) return;
    main.style.transition = animate ? 'transform 0.3s cubic-bezier(.2,.8,.2,1), opacity 0.3s' : '';
    main.style.transform = '';
    main.style.opacity = '';
    const m = main;
    if (animate) setTimeout(() => (m.style.transition = ''), 320);
  };

  app.addEventListener(
    'touchstart',
    (e) => {
      start = null;
      if (e.touches.length !== 1 || tabOf(location.hash) < 0) return;
      const t = e.touches[0];
      if (t.clientX < EDGE || t.clientX > innerWidth - EDGE) return;
      if (e.target.closest(BLOCK) || document.querySelector('.sheet-wrap') || scrollsSideways(e.target, app)) return;
      if (window.getSelection()?.toString()) return;
      main = app.querySelector('main');
      start = { x: t.clientX, y: t.clientY, at: performance.now(), locked: null };
    },
    { passive: true },
  );

  app.addEventListener(
    'touchmove',
    (e) => {
      if (!start || !main) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (start.locked == null && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) start.locked = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : 'y';
      if (start.locked !== 'x' || reduced()) return;
      const dir = dx < 0 ? 1 : -1;
      const room = neighbour(location.hash, dir) ? 1 : 0.25; // resists at the first and last tab
      const shift = Math.max(-90, Math.min(90, dx * 0.35 * room));
      main.style.transform = `translateX(${shift}px)`;
      main.style.opacity = String(1 - Math.min(0.35, Math.abs(shift) / 260));
    },
    { passive: true },
  );

  const end = (e) => {
    if (!start) return;
    const t = e.changedTouches?.[0];
    const dx = t ? t.clientX - start.x : 0;
    const dy = t ? t.clientY - start.y : 0;
    const go = start.locked === 'x' && isSwipe(dx, dy, performance.now() - start.at) ? neighbour(location.hash, dx < 0 ? 1 : -1) : null;
    start = null;
    if (!go) return reset(true);
    document.documentElement.dataset.navdir = dx < 0 ? 'next' : 'prev';
    setTimeout(() => delete document.documentElement.dataset.navdir, 700);
    location.hash = go;
  };
  app.addEventListener('touchend', end, { passive: true });
  app.addEventListener('touchcancel', () => {
    start = null;
    reset(true);
  });
}

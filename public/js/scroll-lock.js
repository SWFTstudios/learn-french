// Keeps the page still while something sits on top of it (a sheet, the onboarding tour),
// and lets a phone user drag a bottom sheet down to close it.
//
// iOS Safari ignores overflow: hidden on <body> for touch scrolling, so the page would scroll
// behind an open sheet (two scroll bars, and dragging the sheet down scrolled the page instead).
// Pinning <body> with position: fixed is the dependable way to stop that; the scroll position
// is put back when the last overlay closes.

let locks = 0;
let savedY = 0;
let saved = {};
const PROPS = ['position', 'top', 'left', 'right', 'paddingRight'];

// Returns a release function. Locks nest: the page unlocks when every holder has released.
export function lockScroll() {
  if (typeof document === 'undefined') return () => {};
  if (locks++ === 0) {
    const html = document.documentElement;
    const body = document.body;
    savedY = window.scrollY;
    saved = Object.fromEntries(PROPS.map((k) => [k, body.style[k]]));
    const gutter = window.innerWidth - html.clientWidth; // desktop scroll bar, so nothing shifts
    body.style.position = 'fixed';
    body.style.top = `-${savedY}px`;
    body.style.left = '0';
    body.style.right = '0';
    if (gutter > 0) body.style.paddingRight = `${gutter}px`;
    html.classList.add('scroll-locked');
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks > 0) return;
    locks = 0;
    const html = document.documentElement;
    const body = document.body;
    // Put back only what we changed, so other inline styles on <body> survive.
    for (const k of PROPS) body.style[k] = saved[k] || '';
    if (!body.getAttribute('style')) body.removeAttribute('style');
    html.classList.remove('scroll-locked');
    window.scrollTo({ top: savedY, left: 0, behavior: 'instant' });
  };
}

// How far a sheet must be dragged, or how fast, before letting go closes it.
export function shouldDismiss({ dy, ms, height }) {
  if (dy <= 0) return false;
  const far = dy > Math.min(140, height * 0.3);
  const fast = dy > 24 && dy / Math.max(ms, 1) > 0.6; // a flick: px per ms
  return far || fast;
}

// True when something between `target` and `sheet` (inclusive) is scrolled down, so a
// downward drag should scroll it back up rather than move the sheet.
function scrolledAbove(target, sheet) {
  for (let el = target; el && el !== sheet.parentNode; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === sheet) break;
  }
  return false;
}

// Drag-down-to-close for a bottom sheet on phones. `close` should run the normal close
// animation; the sheet slides on from wherever the finger left it.
export function swipeToClose(sheet, wrap, close, { phone = () => matchMedia('(max-width: 699px)').matches } = {}) {
  let startX = 0, startY = 0, startT = 0, dy = 0;
  let state = 'idle'; // idle → maybe → drag | scroll

  sheet.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || !phone()) return (state = 'idle');
    const t = e.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    startT = performance.now();
    dy = 0;
    state = scrolledAbove(e.target, sheet) ? 'scroll' : 'maybe';
  }, { passive: true });

  sheet.addEventListener('touchmove', (e) => {
    if (state === 'idle' || state === 'scroll') return;
    const t = e.touches[0];
    const mx = t.clientX - startX;
    const my = t.clientY - startY;
    if (state === 'maybe') {
      if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
      // Only a mostly-downward pull drags the sheet; anything else scrolls as usual.
      if (my <= 0 || Math.abs(mx) > Math.abs(my)) return (state = 'scroll');
      state = 'drag';
      startY = t.clientY; // start from here so the sheet doesn't jump
      sheet.style.transition = 'none';
      wrap.style.transition = 'none';
    }
    e.preventDefault(); // no rubber band, no page scroll
    dy = Math.max(0, t.clientY - startY);
    sheet.style.transform = `translateY(${dy}px)`;
    const h = sheet.offsetHeight || 1;
    wrap.style.backgroundColor = `rgba(6, 7, 10, ${0.6 * Math.max(0, 1 - dy / h)})`;
  }, { passive: false });

  const end = () => {
    if (state !== 'drag') return (state = 'idle');
    state = 'idle';
    sheet.style.transition = '';
    wrap.style.transition = '';
    wrap.style.backgroundColor = '';
    if (shouldDismiss({ dy, ms: performance.now() - startT, height: sheet.offsetHeight })) {
      sheet.style.transform = '';
      close();
    } else {
      sheet.style.transform = '';
    }
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
}

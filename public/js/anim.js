// Motion: springy, quick, never in the way. Uses the Motion library
// (public/vendor/motion.js, loaded as window.Motion) and does nothing when the
// person prefers reduced motion or the library failed to load.

const M = () => (typeof window !== 'undefined' ? window.Motion : null);
export const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ok = () => M() && !reduced();
const EASE = [0.22, 1, 0.36, 1];

// Children rise into place, one after another.
export function enter(targets, { y = 16, gap = 0.04, duration = 0.5, delay = 0 } = {}) {
  if (!ok()) return;
  const els = [...(targets instanceof Element ? targets.children : targets)].filter((e) => e.nodeType === 1);
  if (!els.length) return;
  M().animate(els, { opacity: [0, 1], y: [y, 0] }, { duration, delay: M().stagger(gap, { startDelay: delay }), ease: EASE });
}

export function pop(el) {
  if (!ok() || !el) return;
  M().animate(el, { scale: [0.94, 1.03, 1] }, { duration: 0.35, ease: EASE });
}

export function shake(el) {
  if (!ok() || !el) return;
  M().animate(el, { x: [0, -7, 6, -4, 3, 0] }, { duration: 0.4 });
}

// Slide the next step in (used by the practice player).
export function swapIn(el, dir = 1) {
  if (!ok() || !el) return;
  M().animate(el, { opacity: [0, 1], x: [28 * dir, 0] }, { duration: 0.42, ease: EASE });
}

export function countUp(el, to, { duration = 0.9 } = {}) {
  if (!el) return;
  if (!ok()) {
    el.textContent = to;
    return;
  }
  M().animate(0, to, { duration, ease: EASE, onUpdate: (v) => (el.textContent = Math.round(v)) });
}

// Page changes: cross-fade with the View Transitions API where supported.
export function transition(update) {
  if (!document.startViewTransition || reduced()) return update();
  const t = document.startViewTransition(update);
  // A transition is skipped (not an error) if the window resizes or the phone rotates mid-way.
  t.ready.catch(() => {});
  t.finished.catch(() => {});
  return t;
}

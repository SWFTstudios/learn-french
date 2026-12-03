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

// Text: headings settle in letter by letter, short intros word by word. GSAP + SplitText
// (public/vendor, loaded as window.gsap and window.SplitText). Each split is undone as soon as
// its animation ends, so the text is plain again for selecting, the dictionary and screen
// readers. Nothing happens with reduced motion or if the libraries didn't load.
const G = () => (typeof window !== 'undefined' && window.gsap && window.SplitText ? window.gsap : null);
let registered = false;
const textOk = () => {
  const g = G();
  if (!g || reduced()) return null;
  if (!registered) g.registerPlugin(window.SplitText), (registered = true);
  return g;
};

const HEADINGS = '.page-head h1, .today-head h1, .hero-title, .stage-title';
const INTROS = '.page-head .lede, .hero-sub';

export function textIn(root, { delay = 0.05 } = {}) {
  const g = textOk();
  if (!g || !root) return;
  // Leave alone anything a number counts up inside, and anything already moving.
  const usable = (el) => !el.querySelector('[data-count], input, button') && !el.dataset.split;
  root.querySelectorAll(HEADINGS).forEach((el, i) => {
    if (!usable(el)) return;
    el.dataset.split = '1';
    const split = new window.SplitText(el, { type: 'words,chars', wordsClass: 'tx-w', charsClass: 'tx-c' });
    g.from(split.chars, {
      opacity: 0, yPercent: 60, rotateX: -40, filter: 'blur(6px)',
      duration: 0.8, ease: 'power3.out', stagger: { each: 0.018, from: 'start' }, delay: delay + i * 0.08,
      onComplete: () => (split.revert(), delete el.dataset.split),
    });
  });
  root.querySelectorAll(INTROS).forEach((el) => {
    if (!usable(el)) return;
    el.dataset.split = '1';
    const split = new window.SplitText(el, { type: 'words', wordsClass: 'tx-w' });
    g.from(split.words, {
      opacity: 0, y: 8, filter: 'blur(4px)',
      duration: 0.7, ease: 'power2.out', stagger: 0.022, delay: delay + 0.2,
      onComplete: () => (split.revert(), delete el.dataset.split),
    });
  });
}

// One line of text, letter by letter (the new-badge card).
export function lettersIn(el, { delay = 0.25 } = {}) {
  const g = textOk();
  if (!g || !el) return;
  const split = new window.SplitText(el, { type: 'chars', charsClass: 'tx-c' });
  g.from(split.chars, { opacity: 0, y: 10, scale: 0.6, duration: 0.5, ease: 'back.out(2.2)', stagger: 0.02, delay, onComplete: () => split.revert() });
}

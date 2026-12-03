// #/about: who makes Parlons and why. Linked quietly from the bottom of You and Settings only.
// The page has its own slow gradient and GSAP text reveals. GSAP loads only when this page opens,
// and nothing moves when the device asks for reduced motion.

import { icon } from '../ui.js';

const SITE = 'https://swftstudios.com';

const SECTIONS = [
  {
    h: 'We build for transformation',
    p: 'Every SWFT product has one purpose: positive transformation. We design strategic workflows that help you embody a goal until it becomes real. We are not the destination. We are the tool that connects you to it.',
  },
  {
    h: 'Why Parlons exists',
    p: 'Most apps teach you a language. We wanted to build the workflow that changes how you think, so French stops being something you study and becomes part of who you are.',
  },
  {
    h: 'A few minutes at a time',
    p: 'The way there is to use it every day, woven through your day: a phrase on the commute, a quick chat while the coffee brews, whenever you have a few minutes to spare. Those minutes grow, until one day you notice your days are full of French, learned naturally.',
  },
];

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function renderAbout() {
  const html = `<a href="#/account" class="back">${icon('back')}You</a>
  <div class="about"${still() ? '' : ' data-anim="pending"'}>
    <header class="page-head"><h1 class="about-title">About SWFT Studios</h1><p class="lede about-lede">Parlons is a SWFT Studios app. We make tools for transformation.</p></header>
    ${SECTIONS.map((s) => `<section class="card about-card"><h3>${s.h}</h3><p>${s.p}</p></section>`).join('')}
    <p class="about-sign">Thank you for learning with us.<br><strong>SWFT Studios</strong></p>
    <div class="row-actions about-cta"><a class="btn" href="${SITE}" target="_blank" rel="noopener">Visit swftstudios.com ${icon('link')}</a></div>
  </div>`;
  return { html, bind: bindAbout };
}

// The quiet link at the bottom of You and Settings.
export const aboutLink = () => `<p class="about-foot"><a href="#/about">About SWFT Studios</a></p>`;

// --- Motion ---------------------------------------------------------------------------------

// A soft aura behind the page: three blurred blobs in the current page-glow colours, drifting slowly.
// It sits on <body> (the page itself is transformed during transitions), and leaves with the page.
function mountAura() {
  document.querySelector('.about-aura')?.remove();
  if (document.querySelector('.lava')) return; // the app-wide animated background already covers this page
  const aura = document.createElement('div');
  aura.className = 'about-aura';
  aura.setAttribute('aria-hidden', 'true');
  aura.innerHTML = '<i></i><i></i><i></i>';
  document.body.append(aura);
  const leave = () => {
    if (location.hash.startsWith('#/about')) return;
    aura.remove();
    removeEventListener('hashchange', leave);
  };
  addEventListener('hashchange', leave);
}

const loadScript = (src) =>
  new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });

let gsapReady = null;
const loadGsap = () => (gsapReady ||= window.gsap && window.SplitText ? Promise.resolve(window.gsap.registerPlugin(window.SplitText)) : loadScript('/vendor/gsap.min.js').then(() => loadScript('/vendor/SplitText.min.js')).then(() => window.gsap.registerPlugin(window.SplitText)));

async function bindAbout(root) {
  mountAura();
  const box = root.querySelector('.about');
  if (!box.dataset.anim) return;
  const reveal = () => delete box.dataset.anim;
  try {
    await loadGsap();
  } catch {
    return reveal(); // offline before GSAP was cached: the page just shows, still
  }
  if (!box.isConnected) return;
  await document.fonts?.ready; // split after the fonts settle, so lines break where they will stay
  const { gsap, SplitText } = window;
  const ease = 'power3.out';
  const title = SplitText.create(box.querySelector('.about-title'), { type: 'words,chars', mask: 'chars' });
  const lede = SplitText.create(box.querySelector('.about-lede'), { type: 'words' });
  reveal();

  gsap
    .timeline({ defaults: { ease } })
    .from(title.chars, { yPercent: 110, duration: 0.9, stagger: 0.025 })
    .from(lede.words, { opacity: 0, y: 8, filter: 'blur(6px)', duration: 0.8, stagger: 0.04 }, '-=0.5');

  // Each card, the sign-off and the button arrive line by line as they scroll into view.
  const items = [...box.querySelectorAll('.about-card, .about-sign, .about-cta')];
  items.forEach((el) => gsap.set(el, { opacity: 0, y: 24 }));
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        const el = e.target;
        const tl = gsap.timeline({ defaults: { ease } }).to(el, { opacity: 1, y: 0, duration: 0.9 });
        const p = el.matches('.about-card') && el.querySelector('p');
        if (p) {
          const lines = SplitText.create(p, { type: 'lines', mask: 'lines' });
          tl.from(lines.lines, { yPercent: 100, opacity: 0, duration: 0.8, stagger: 0.08 }, 0.15);
        }
      }),
    { threshold: 0.2 },
  );
  items.forEach((el) => io.observe(el));
}

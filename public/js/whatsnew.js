// "What's new": a short guided tour of a release. A card floats above the tab bar and walks
// through each new page, opening it behind the card as you go. It shows once per account
// (settings.seenNews syncs), never to someone who has only just started, and can be replayed from
// Account.

import { state, save, touchSettings } from './store.js';
import { COLORWAYS } from './colorways.js';
import { BADGES, TIERS } from './badges.js';
import { esc, icon } from './ui.js';

export const NEWS_ID = '2026-12-colour';

export const STEPS = [
  {
    route: '#/',
    icon: 'sparkle',
    eyebrow: 'What’s new',
    title: 'Parlons got a glow-up',
    body: 'A calmer look, rewards that show how far you’ve come, and chats that feel familiar. Here’s a one-minute walk through.',
  },
  {
    route: '#/',
    icon: 'palette',
    eyebrow: 'Today',
    title: 'Colour that breathes',
    body: 'Soft auras drift slowly behind every page, and your cards pick up a tint of your colorway. Weekly challenges now live on Today too: finish them for stars ✦.',
  },
  {
    route: '#/colorways',
    icon: 'palette',
    eyebrow: 'Colorways',
    title: `${COLORWAYS.length} colorways to collect`,
    body: 'Each one is built on the colour wheel, with a light and a dark version. Unlock them with XP or stars, or earn the rarest, like Or massif, Éclair and Diamant. Rarity runs from Common to Mythic, so everyone can see what you’ve earned.',
  },
  {
    route: '#/badges',
    icon: 'trophy',
    eyebrow: 'Badges',
    title: 'Mind, body and spirit',
    body: `${BADGES.length} badges for the words you know, the habit you keep and the conversations you hold. Each climbs through ${TIERS.length} tiers, from ${TIERS[0]} to ${TIERS[TIERS.length - 1]}, and every tier pays out stars.`,
  },
  {
    route: '#/rewards',
    icon: 'star',
    eyebrow: 'Rewards',
    title: 'Everything you’ve earned',
    body: 'Your XP, stars, badges and challenges in one place, with a history of what you’ve unlocked.',
  },
  {
    route: '#/chat',
    icon: 'coach',
    eyebrow: 'Chat',
    title: 'Chats that feel like Messages',
    body: 'Compact bubbles, time headers between moments, and your messages tinted in your colorway. Tap the small “i” on a bubble for the coach’s tip.',
  },
  {
    route: '#/settings',
    icon: 'settings',
    eyebrow: 'Settings',
    title: 'Make it yours',
    body: 'Prefer a still background? Turn off Background motion here. Change your colorway any time from Account.',
  },
  {
    route: '#/colorways',
    icon: 'check',
    eyebrow: 'All set',
    title: 'Bonne pratique !',
    body: 'Start by picking a colorway you love. The rarest ones are waiting for you.',
    last: true,
  },
];

// Show the tour to people who already use Parlons and haven't seen it; quietly mark it seen for
// someone brand new, who has the welcome flow instead.
export function shouldShowNews(s) {
  if (s.settings?.seenNews === NEWS_ID) return false;
  return !!s.settings?.onboarded && Object.keys(s.days || {}).length > 0;
}

function markSeen() {
  if (state.settings.seenNews === NEWS_ID) return;
  state.settings.seenNews = NEWS_ID;
  touchSettings();
  save();
}

let open = null;

export function startTour(from = 0) {
  open?.remove();
  const card = document.createElement('section');
  card.className = 'wn-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'wnTitle');
  card.tabIndex = -1;
  document.body.append(card);
  open = card;
  let i = from;

  const close = (done) => {
    markSeen();
    card.classList.remove('show');
    setTimeout(() => card.remove(), 300);
    if (open === card) open = null;
    document.removeEventListener('keydown', onKey);
    if (done && STEPS[i]?.last) location.hash = STEPS[i].route;
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close(false);
    else if (e.key === 'ArrowRight') go(i + 1);
    else if (e.key === 'ArrowLeft') go(i - 1);
  };

  const paint = () => {
    const s = STEPS[i];
    card.innerHTML = `
      <div class="wn-top">
        <span class="wn-ic" aria-hidden="true">${icon(s.icon)}</span>
        <span class="eyebrow">${esc(s.eyebrow)} · ${i + 1} of ${STEPS.length}</span>
        <button type="button" class="icon-btn wn-x" data-wn="close" aria-label="Close the tour">${icon('x')}</button>
      </div>
      <h2 id="wnTitle">${esc(s.title)}</h2>
      <p>${esc(s.body)}</p>
      <div class="wn-foot">
        <span class="wn-dots" aria-hidden="true">${STEPS.map((_, k) => `<i${k === i ? ' class="on"' : ''}></i>`).join('')}</span>
        ${i > 0 ? `<button type="button" class="btn ghost" data-wn="back">Back</button>` : `<button type="button" class="btn ghost" data-wn="close">Later</button>`}
        <button type="button" class="btn primary" data-wn="next">${s.last ? 'Pick a colorway' : i === 0 ? 'Show me' : 'Next'}</button>
      </div>`;
  };

  const go = (n) => {
    if (n < 0) return;
    if (n >= STEPS.length) return close(true);
    i = n;
    if (location.hash !== STEPS[i].route && !(STEPS[i].route === '#/' && (location.hash === '' || location.hash === '#'))) location.hash = STEPS[i].route;
    card.classList.add('swap');
    setTimeout(() => {
      paint();
      card.classList.remove('swap');
    }, 160);
  };

  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wn]');
    if (!b) return;
    if (b.dataset.wn === 'close') close(false);
    else if (b.dataset.wn === 'back') go(i - 1);
    else if (STEPS[i].last) close(true);
    else go(i + 1);
  });
  document.addEventListener('keydown', onKey);
  paint();
  requestAnimationFrame(() => {
    card.classList.add('show');
    card.focus({ preventScroll: true });
  });
}

// Called once at start-up.
export function maybeShowNews() {
  if (state.settings.seenNews === NEWS_ID) return;
  if (!shouldShowNews(state)) {
    if (state.settings.onboarded) markSeen(); // brand new: nothing is "new" to them yet
    return;
  }
  // Let the page settle (and any badge celebration play) before the tour appears.
  setTimeout(() => {
    if (state.settings.seenNews !== NEWS_ID && !document.querySelector('.sheet-wrap')) startTour();
  }, 3500);
}

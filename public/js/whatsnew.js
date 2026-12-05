// "What's new": a changelog of releases, newest first. The first time someone opens Parlons
// after a release, a card floats above the tab bar listing what's new; "Show me" walks through
// each feature, opening its page behind the card, and the last step points to You › What's new,
// where every release can be read again and its walkthrough replayed. "Later" leaves a slim
// banner on Today and a dot on the You button until they open it or dismiss it.
//
// To announce a release, add an entry at the top of RELEASES. Nothing else changes: what each
// person has seen syncs through two settings, so it needs no migration.
//   settings.seenNews  the newest release whose popup they've answered (Show me, Later or close)
//   settings.readNews  the newest release they've opened or dismissed (clears the banner and dot)

import { state, save, touchSettings } from './store.js';
import { COLORWAYS } from './colorways.js';
import { BADGES, TIERS } from './badges.js';
import { esc, icon, on } from './ui.js';

export const RELEASES = [
  {
    id: '2026-12-05',
    date: 'December 5',
    title: 'Smarter chats, easier sharing',
    items: [
      { icon: 'coach', title: 'Text like you talk', body: 'Slang and texting French count as correct. English isn’t graded.' },
      { icon: 'upload', title: 'Sort, filter and share words', body: 'Pick several words and send them to a friend at once.' },
      { icon: 'palette', title: 'A color key for your chats', body: 'See verb endings, agreement and slang, plus an edit count.' },
      { icon: 'camera', title: 'Report an issue', body: 'Send us a bug or an idea, with a screenshot attached for you.' },
    ],
    steps: [
      {
        route: '#/chat',
        icon: 'coach',
        eyebrow: 'Chat',
        title: 'Text like you talk',
        body: '“jsp” and “t’as” are real French, so they score full marks when they fit the chat. The coach reads each message in context. Messages in English aren’t graded, and mixed ones top out at 90%.',
      },
      {
        route: '#/library/mine',
        icon: 'upload',
        eyebrow: 'My words',
        title: 'Sort, filter and share',
        body: 'Sort your words by level, date or how often you use them, filter by where they came from, then tap Share to send a whole set to a friend.',
      },
      {
        route: '#/chat',
        icon: 'palette',
        eyebrow: 'Chat',
        title: 'Colors with meaning',
        body: 'In a chat, verb endings, agreement and casual French each get their own color, and fixes are marked in rose. Tap the edit count at the top for the key and to switch layers off.',
      },
      {
        route: '#/account',
        icon: 'camera',
        eyebrow: 'You',
        title: 'Tell us what’s off',
        body: 'Spot a bug or have an idea? Tap Report an issue here, long-press a chat message, or highlight words and tap Report. We attach a screenshot of the screen for you, and you can swap it for your own.',
      },
    ],
  },
  {
    id: '2026-12-colour',
    date: 'December 3',
    title: 'Parlons got a glow-up',
    items: [
      { icon: 'palette', title: `${COLORWAYS.length} colorways to collect`, body: 'Built on the colour wheel, from Common to Mythic.' },
      { icon: 'trophy', title: 'Badges and stars ✦', body: 'Mind, body and spirit badges, and weekly challenges.' },
      { icon: 'coach', title: 'Chats that feel like Messages', body: 'Compact bubbles tinted in your colorway.' },
    ],
    steps: [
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
        body: 'Each one is built on the colour wheel, with a light and a dark version. Unlock them with XP or stars, or earn the rarest, like Or massif, Éclair and Diamant. Rarity runs from Common to Mythic.',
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
    ],
  },
];

export const LATEST = RELEASES[0];
export const NEWS_ID = LATEST.id;
const byId = (id) => RELEASES.find((r) => r.id === id) || LATEST;

// Releases this person hasn't heard about yet (newest first), judged by the last one they saw.
export function unseenReleases(s, field = 'seenNews') {
  const seen = s.settings?.[field];
  const at = RELEASES.findIndex((r) => r.id === seen);
  return at === -1 ? RELEASES.slice(0, 1) : RELEASES.slice(0, at);
}

const usesParlons = (s) => !!s.settings?.onboarded && Object.keys(s.days || {}).length > 0;

// The popup: for people who already use Parlons and haven't answered it for this release.
// Someone brand new has the welcome flow instead, so nothing is "new" to them yet.
export function shouldShowNews(s) {
  return s.settings?.seenNews !== NEWS_ID && usesParlons(s);
}

// The banner and the dot: they answered the popup with Later, or closed it, but haven't looked.
export function hasUnreadNews(s) {
  return s.settings?.seenNews === NEWS_ID && s.settings?.readNews !== NEWS_ID && usesParlons(s);
}

function mark(seen, read) {
  let changed = false;
  if (seen && state.settings.seenNews !== NEWS_ID) (state.settings.seenNews = NEWS_ID), (changed = true);
  if (read && state.settings.readNews !== NEWS_ID) (state.settings.readNews = NEWS_ID), (changed = true);
  if (!changed) return;
  touchSettings();
  save();
  refreshNewsMarks();
}

// Keep the dot on the You button and the Today banner in step without a full re-render.
export function refreshNewsMarks() {
  const unread = hasUnreadNews(state);
  document.querySelectorAll('.me-btn, .side-account').forEach((el) => el.classList.toggle('has-news', unread));
  if (!unread) document.getElementById('wnBanner')?.remove();
}

// --- The walkthrough ------------------------------------------------------------------------------

const FINAL = {
  route: '#/',
  icon: 'sparkle',
  eyebrow: 'All set',
  title: 'Updates live under You',
  body: 'Tap your initial at the top, then What’s new. Every update is there, and you can replay any walkthrough. A small dot appears on it when something new lands.',
  spot: true,
  last: true,
};

// One tour per release: a summary card, a step per feature, then where to find updates again.
export function tourSteps(release = LATEST, { fresh = false } = {}) {
  const count = release.items.length;
  const intro = {
    route: null,
    icon: 'sparkle',
    eyebrow: `What’s new · ${release.date}`,
    title: fresh ? `${count} new thing${count === 1 ? '' : 's'} since your last visit` : release.title,
    items: release.items,
    intro: true,
  };
  return [intro, ...release.steps, FINAL];
}

let open = null;
const spotTarget = () => [...document.querySelectorAll('.me-btn, .side-account')].find((el) => el.offsetParent !== null);

export function startTour(id = NEWS_ID, { fresh = false } = {}) {
  open?.close?.(false);
  const release = byId(id);
  const steps = tourSteps(release, { fresh });
  const card = document.createElement('section');
  card.className = 'wn-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'wnTitle');
  card.tabIndex = -1;
  document.body.append(card);
  let i = 0;

  const spot = (on) => {
    document.querySelectorAll('.wn-spot').forEach((el) => el.classList.remove('wn-spot'));
    if (on) spotTarget()?.classList.add('wn-spot');
  };
  const close = (finished) => {
    mark(true, finished || release.id === NEWS_ID);
    spot(false);
    card.classList.remove('show');
    setTimeout(() => card.remove(), 300);
    if (open?.card === card) open = null;
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close(false);
    else if (e.key === 'ArrowRight') go(i + 1);
    else if (e.key === 'ArrowLeft') go(i - 1);
  };

  const paint = () => {
    const s = steps[i];
    const list = s.items
      ? `<ul class="wn-items">${s.items.map((it) => `<li><span class="wn-ic sm" aria-hidden="true">${icon(it.icon)}</span><span><b>${esc(it.title)}</b><small>${esc(it.body)}</small></span></li>`).join('')}</ul>`
      : `<p>${esc(s.body)}</p>`;
    card.innerHTML = `
      <div class="wn-top">
        <span class="wn-ic" aria-hidden="true">${icon(s.icon)}</span>
        <span class="eyebrow">${esc(s.eyebrow)}${s.intro ? '' : ` · ${i + 1} of ${steps.length}`}</span>
        <button type="button" class="icon-btn wn-x" data-wn="close" aria-label="Close what’s new">${icon('x')}</button>
      </div>
      <h2 id="wnTitle">${esc(s.title)}</h2>
      ${list}
      <div class="wn-foot">
        <span class="wn-dots" aria-hidden="true">${steps.map((_, k) => `<i${k === i ? ' class="on"' : ''}></i>`).join('')}</span>
        ${i > 0 ? `<button type="button" class="btn ghost" data-wn="back">Back</button>` : `<button type="button" class="btn ghost" data-wn="later">Later</button>`}
        <button type="button" class="btn primary" data-wn="next">${s.last ? 'Got it' : i === 0 ? 'Show me' : 'Next'}</button>
      </div>`;
    spot(!!s.spot);
  };

  const atHome = () => location.hash === '' || location.hash === '#' || location.hash === '#/';
  const go = (n) => {
    if (n < 0) return;
    if (n >= steps.length) return close(true);
    i = n;
    const r = steps[i].route;
    if (r && location.hash !== r && !(r === '#/' && atHome())) location.hash = r;
    card.classList.add('swap');
    setTimeout(() => {
      paint();
      card.classList.remove('swap');
    }, 160);
  };

  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wn]');
    if (!b) return;
    const act = b.dataset.wn;
    if (act === 'close') close(false);
    else if (act === 'later') {
      // Later: the banner on Today and the dot on You keep it waiting for them.
      mark(true, release.id !== NEWS_ID);
      spot(false);
      card.classList.remove('show');
      setTimeout(() => card.remove(), 300);
      open = null;
      document.removeEventListener('keydown', onKey);
      if (atHome()) window.dispatchEvent(new HashChangeEvent('hashchange')); // redraw Today with the banner
    } else if (act === 'back') go(i - 1);
    else go(i + 1);
  });
  document.addEventListener('keydown', onKey);
  open = { card, close };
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
    if (state.settings.onboarded) mark(true, true); // brand new: nothing is "new" to them yet
    return;
  }
  // Let the page settle (and any badge celebration play) before the card appears.
  setTimeout(() => {
    if (state.settings.seenNews !== NEWS_ID && !document.querySelector('.sheet-wrap')) startTour(NEWS_ID, { fresh: true });
  }, 3500);
}

// --- Banner on Today ------------------------------------------------------------------------------

export function newsBannerHtml() {
  if (!hasUnreadNews(state)) return '';
  const names = LATEST.items.map((it) => it.title).join(' · ');
  return `<section class="wn-banner" id="wnBanner">
    <span class="wn-ic sm" aria-hidden="true">${icon('sparkle')}</span>
    <a href="#/news" class="wn-banner-text"><b>New in Parlons</b><small>${esc(names)}</small></a>
    <button type="button" class="icon-btn" data-wn-dismiss aria-label="Dismiss what’s new">${icon('x')}</button>
  </section>`;
}

export function bindNews() {
  on(document, 'click', '[data-wn-dismiss]', () => mark(true, true));
  on(document, 'click', '[data-wn-replay]', (el) => startTour(el.dataset.wnReplay));
}

// --- You › What's new -----------------------------------------------------------------------------

export function renderNews() {
  const html = `<a href="#/account" class="back">${icon('back')}You</a>
  <header class="page-head"><h1>What’s new</h1><p class="lede">Every update to Parlons, newest first.</p></header>
  <div class="wn-releases">
    ${RELEASES.map(
      (r, k) => `<section class="glass wn-release">
      <div class="wn-rel-head"><span class="eyebrow">${esc(r.date)}</span>${k === 0 ? '<span class="wn-new">New</span>' : ''}</div>
      <h2>${esc(r.title)}</h2>
      <ul class="wn-items">${r.items.map((it) => `<li><span class="wn-ic sm" aria-hidden="true">${icon(it.icon)}</span><span><b>${esc(it.title)}</b><small>${esc(it.body)}</small></span></li>`).join('')}</ul>
      <button type="button" class="btn${k === 0 ? ' primary' : ''}" data-wn-replay="${esc(r.id)}">${icon('practice')}Replay the walkthrough</button>
    </section>`,
    ).join('')}
  </div>`;
  // Opening the page counts as having looked.
  const bind = () => mark(true, true);
  return { html, bind };
}

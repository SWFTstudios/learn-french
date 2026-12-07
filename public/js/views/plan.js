// Lesson plans on screen: the popup when a new one is ready, the banner on Today if you tap
// Later, the Today card while you work through it, the plan page (#/plan/<id>) and the list of
// past plans (#/plans). Calm and short: one heading and one line per card, detail one tap deeper.

import { esc, icon, on, plural } from '../ui.js';
import { THEMES } from '../lesson-plans.js';
import { plans, planById, currentPlan, unseenPlan, unreadPlan, markPlan, progressOf } from '../lesson-plan-store.js';
import { planItems } from '../lesson-plans.js';

const GLOW = { gender: 'coral', agree: 'coral', verb: 'blue', phrase: 'yellow', word: 'violet', spelling: 'teal', order: 'blue', register: 'violet', english: 'teal', grammar: 'teal' };

const when = (plan) => {
  const d = new Date(plan.at);
  const day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  return plan.by === 'night' ? `Built overnight · ${day}` : `Built as you practised · ${day}`;
};
const minutes = (n) => Math.max(2, Math.round(n * 0.5));
const names = (plan) => plan.themes.map((t) => t.name).join(' · ');

// "la portable" struck through, then the fix: the one line that says it all.
const fixLine = (e) => `<span class="lp-fix" lang="fr"><s>${esc(e.wrong)}</s><span class="tip-arrow" aria-hidden="true">→</span><b>${esc(e.fix)}</b></span>`;

// --- Popup and banner -------------------------------------------------------------------------------

let open = null;

function popup(plan) {
  open?.remove();
  const p = progressOf(plan);
  const card = document.createElement('section');
  card.className = 'wn-card lp-pop';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'lpTitle');
  card.tabIndex = -1;
  card.innerHTML = `
    <div class="wn-top">
      <span class="wn-ic" aria-hidden="true">${icon(plan.by === 'night' ? 'snow' : 'sparkle')}</span>
      <span class="eyebrow">${plan.by === 'night' ? 'While you were away' : 'From today’s practice'}</span>
      <button type="button" class="icon-btn wn-x" data-lp="close" aria-label="Close">${icon('x')}</button>
    </div>
    <h2 id="lpTitle">A new lesson plan, made from your mistakes</h2>
    <p>${esc(plan.intro || `${plural(plan.from, 'thing')} you mixed up, turned into ${plural(p.total, 'card')}.`)}</p>
    <ul class="wn-items">${plan.themes
      .map((t) => `<li><span class="wn-ic sm" aria-hidden="true">${icon(THEMES[t.key].icon)}</span><span><b>${esc(t.name)}</b><small>${t.examples[0] ? fixLine(t.examples[0]) : esc(t.rule)}</small></span></li>`)
      .join('')}</ul>
    <div class="wn-foot">
      <span class="lp-time">${icon('clock')}About ${minutes(p.total)} min</span>
      <button type="button" class="btn ghost" data-lp="later">Later</button>
      <a class="btn primary" href="#/plan/${esc(plan.id)}" data-lp="open">See the plan</a>
    </div>`;
  const close = (read) => {
    markPlan(plan.id, { seen: true, read });
    card.classList.remove('show');
    setTimeout(() => card.remove(), 300);
    document.removeEventListener('keydown', onKey);
    if (open === card) open = null;
  };
  const onKey = (e) => e.key === 'Escape' && close(false);
  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lp]');
    if (!b) return;
    const act = b.dataset.lp;
    if (act === 'open') return close(true);
    close(false);
    // Later (or close): the banner on Today keeps it waiting.
    if (act === 'later' && (location.hash === '' || location.hash === '#/')) window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  document.addEventListener('keydown', onKey);
  document.body.append(card);
  open = card;
  requestAnimationFrame(() => {
    card.classList.add('show');
    card.focus({ preventScroll: true });
  });
}

// Not in the middle of something: a session, a Sprint, a chat, or another card.
const busy = () => /^#\/(practice\/go|sprint|coach\/chat|chat\/chat|friends\/|placement)/.test(location.hash) || !!document.querySelector('.sheet-wrap, .wn-card, .onb');

let timer = null;
// Called on start-up and whenever progress changes (a sync can bring an overnight plan).
export function maybeShowPlan({ delay = 4500 } = {}) {
  if (timer || !unseenPlan()) return;
  timer = setTimeout(() => {
    timer = null;
    const plan = unseenPlan();
    if (!plan) return;
    if (busy()) return void maybeShowPlan({ delay: 15000 }); // try again once they're between things
    popup(plan);
  }, delay);
}

export function planBannerHtml() {
  const plan = unreadPlan();
  if (!plan) return '';
  return `<section class="wn-banner lp-banner" id="lpBanner">
    <span class="wn-ic sm" aria-hidden="true">${icon(plan.by === 'night' ? 'snow' : 'sparkle')}</span>
    <a href="#/plan/${esc(plan.id)}" class="wn-banner-text" data-lp-read="${esc(plan.id)}"><b>New lesson plan</b><small>${esc(names(plan))}</small></a>
    <button type="button" class="icon-btn" data-lp-dismiss="${esc(plan.id)}" aria-label="Dismiss the new lesson plan">${icon('x')}</button>
  </section>`;
}

// The Today card while there's a plan you haven't finished.
export function planCardHtml() {
  const plan = currentPlan();
  if (!plan) return '';
  const p = progressOf(plan);
  const C = 151;
  return `<a class="row-card glow-teal lp-today" href="#/plan/${esc(plan.id)}">
    <svg class="ring sm" viewBox="0 0 56 56" role="img" aria-label="${p.done} of ${p.total} cards done">
      <circle cx="28" cy="28" r="24" class="ring-bg"/>
      <circle cx="28" cy="28" r="24" class="ring-fg teal" stroke-dasharray="${Math.max(6, Math.round((p.done / Math.max(1, p.total)) * C))} ${C}" transform="rotate(-90 28 28)"/>
    </svg>
    <span><strong>Your lesson plan</strong><span>${esc(names(plan))}</span></span>${icon('next', 'chev')}
  </a>`;
}

export function bindPlans() {
  on(document, 'click', '[data-lp-dismiss]', (el) => {
    markPlan(el.dataset.lpDismiss, { seen: true, read: true });
    document.getElementById('lpBanner')?.remove();
  });
  on(document, 'click', '[data-lp-read]', (el) => markPlan(el.dataset.lpRead, { seen: true, read: true }));
}

// --- The plan page ------------------------------------------------------------------------------------

export function renderPlan(id) {
  const plan = planById(id);
  if (!plan) {
    return {
      html: `<a href="#/practice" class="back">${icon('back')}Practice</a>
      <header class="page-head"><h1>Lesson plan</h1><p class="lede">This plan isn’t on this device. Plans sync once you’re signed in.</p></header>
      <a class="btn" href="#/plans">All your plans</a>`,
    };
  }
  const p = progressOf(plan);
  const C = 151;
  const items = planItems(plan);
  const fresh = items.filter((i) => i.kind === 'plan').length;
  const html = `<a href="#/practice" class="back">${icon('back')}Practice</a>
  <header class="page-head lp-head">
    <span class="eyebrow">${esc(when(plan))}</span>
    <h1>${esc(plan.title)}</h1>
    <p class="lede">${esc(plan.intro || `Made from ${plural(plan.from, 'thing')} you mixed up in chat.`)}</p>
  </header>

  <a class="hero hero-practice lp-hero" href="#/practice/go?track=plan:${esc(plan.id)}">
    <div class="hero-row">
      <div class="hero-text">
        <span class="hero-label">${p.finished ? 'Plan done · cards come back for review' : p.done ? 'Keep going' : 'Your plan'}</span>
        <span class="hero-title">${plural(p.total, 'card')}</span>
        <span class="hero-sub">${p.total - fresh} of your own sentences${fresh ? `, ${fresh} new ones` : ''} · about ${minutes(p.total)} min</span>
      </div>
      <svg class="ring" viewBox="0 0 56 56" role="img" aria-label="${p.done} of ${p.total} cards done">
        <circle cx="28" cy="28" r="24" class="ring-bg"/>
        <circle cx="28" cy="28" r="24" class="ring-fg" stroke-dasharray="${Math.max(6, Math.round((p.done / Math.max(1, p.total)) * C))} ${C}" transform="rotate(-90 28 28)"/>
        <text x="28" y="33" text-anchor="middle">${p.done}/${p.total}</text>
      </svg>
    </div>
    <div class="hero-foot"><span class="btn go big">${icon('go')}${p.finished ? 'Practise again' : p.done ? 'Continue' : 'Start'}</span></div>
  </a>

  <h2 class="section-title">What you’ll work on</h2>
  <div class="lp-themes">
    ${plan.themes
      .map(
        (t) => `<section class="glass lp-theme glow-${GLOW[t.key] || 'teal'}">
      <div class="lp-theme-head">
        <span class="wn-ic sm" aria-hidden="true">${icon(THEMES[t.key].icon)}</span>
        <span><h3>${esc(t.name)}</h3><small>${t.count > 1 ? `Came up ${t.count} times` : 'Came up once'}${t.again ? `, and ${t.again} before` : ''}</small></span>
      </div>
      <p class="lp-rule">${esc(t.rule)}</p>
      ${t.hook ? `<p class="lp-hook">${icon('sparkle')}<span>${esc(t.hook)}</span></p>` : ''}
      <ul class="lp-examples">${t.examples
        .map((e) => `<li>${fixLine(e)}<small lang="fr">${esc(e.text)}</small></li>`)
        .join('')}</ul>
    </section>`,
      )
      .join('')}
  </div>

  <p class="muted lp-how">${icon('info')}Plans are made in the background from the corrections in your chats, as you practise and overnight. Your own sentences come back as cards until the right version is the one you reach for.</p>
  ${plans().length > 1 ? `<a class="btn" href="#/plans">${icon('layers')}Earlier plans</a>` : ''}`;
  return { html, bind: () => markPlan(plan.id, { seen: true, read: true }) };
}

export function renderPlans() {
  const list = plans();
  const html = `<a href="#/practice" class="back">${icon('back')}Practice</a>
  <header class="page-head"><h1>Your lesson plans</h1><p class="lede">Made from your own mistakes, newest first.</p></header>
  <div class="list">${
    list.length
      ? list
          .map((plan) => {
            const p = progressOf(plan);
            return `<a class="row-card glow-teal" href="#/plan/${esc(plan.id)}"><span><strong>${esc(plan.title)}</strong><span>${esc(when(plan))} · ${p.finished ? 'done' : `${p.done} of ${p.total} cards`}</span></span>${icon('next', 'chev')}</a>`;
          })
          .join('')
      : '<p class="empty">Chat with an AI partner or a friend. The corrections you get become a lesson plan here, built in the background.</p>'
  }</div>`;
  return { html };
}

// The Practice page's row.
export function planRowHtml() {
  const plan = plans()[0];
  if (!plan) return `<p class="empty">Chat in French and your corrections become a personal lesson plan here, built as you practise and overnight.</p>`;
  const p = progressOf(plan);
  return `<a class="list-row track" href="#/plan/${esc(plan.id)}" style="--h: 175">
    <span class="fn-dot"></span>
    <div><strong>${esc(plan.title)}</strong><span>${esc(when(plan))} · ${p.finished ? 'done' : `${p.done} of ${p.total} cards`}</span></div>
    <span class="pill">${p.finished ? 'Review' : p.done ? 'Continue' : 'Start'}</span>
  </a>`;
}

export const hasPlans = () => plans().length > 0;

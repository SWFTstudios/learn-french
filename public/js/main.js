// App shell: navigation, routing, and the library pages.

import { FUNCTIONS, FN_BY_ID, PATTERNS, PATTERNS_BY_FN, REGISTERS } from './data/functions.js';
import { WORD_SETS } from './data/words.js';
import { UPGRADES } from './data/upgrades.js';
import { SPOKEN_RULES } from './data/spoken.js';
import { DIALOGUES, dialogueSpans } from './data/dialogues.js';
import { RESOURCE_GROUPS, METHOD, WEEK } from './data/resources.js';
import { SPEAKING_PROMPTS } from './data/prompts.js';
import { state, save, onChange, streak, today, dueCount, addToNotebook, removeFromNotebook, exportData, importData, touchSettings } from './store.js';
import { newCard } from './srs.js';
import { speak, stop, canSpeak, frenchVoices } from './speech.js';
import { esc, fr, frPlain, on, icon, fnChip, regBadge, playBtn, hueStyle, toast, sheet, plural, dropSheets } from './ui.js';
import { renderDialogues, renderDialogue } from './views/dialogue.js';
import { renderPractice, renderSession } from './views/practice.js';
import { renderChat, renderSay, renderSpot, renderPrompts, renderPrompt } from './views/coach.js';
import { renderChatHub } from './views/chat.js';
import { renderSprint, nextScene } from './views/sprint.js';
import { renderPlacement } from './views/placement.js';
import { conversationsHtml, bindConversations, renderConversation } from './views/conversations.js';
import { structuresHtml, legendHtml, bindAnatomyPopover } from './views/structures.js';
import { renderGrammar, renderGrammarPage } from './views/grammar.js';
import { startOnboarding, shouldOnboard } from './views/onboarding.js';
import { refreshRewrites } from './rewrite-store.js';
import { account, loadAccount, resetEverything, syncNow } from './account.js';
import { startConnectivity } from './connectivity.js';
import { mountNetIndicator } from './views/netbar.js';
import { renderAccount } from './views/account.js';
import { renderAbout, aboutLink } from './views/about.js';
import { renderRewards } from './views/rewards.js';
import { renderColorways } from './views/colorways.js';
import { renderBadges, watchBadges } from './views/badges.js';
import { metrics } from './badges.js';
import { applyTheme, bindAppearance } from './appearance.js';
import { renderPlan, renderPlans, planBannerHtml, planCardHtml, maybeShowPlan, bindPlans } from './views/plan.js';
import { maybeBuildPlan } from './lesson-plan-store.js';
import { maybeShowNews, newsBannerHtml, bindNews, renderNews, hasUnreadNews, refreshNewsMarks } from './whatsnew.js';
import { bindSwipeNav } from './swipe-nav.js';
import { reduced as reducedMotion } from './anim.js';
import { applyFreezes, balance } from './rewards.js';
import { notificationsHtml, mountNotifications } from './views/notifications.js';
import { exportVocabulary, importFromFile } from './data-tools.js';
import { scenesShelfHtml, sceneProgress } from './views/scenes.js';
import { maybeGenerateScene } from './custom-scenes.js';
import { enter, transition, countUp, swapIn, textIn } from './anim.js';
import { bindDictionary, bindLibrary, onSingleTap } from './dictionary.js';
import { bindSelectLookup } from './select-lookup.js';
import { bindReportGestures } from './report.js';
import { renderAdmin } from './views/admin.js';
import { renderMyWords, myWordsSub } from './views/mywords.js';
import { deletePhoto } from './photos.js';
import { thumbHtml, hydratePhotos, bindPhotoField, pickerHtml, photoSheet, storePhoto, bindOffline } from './views/card-media.js';
import { openStreakCalendar } from './views/streak.js';
import { seedFromPlacement } from './knowledge.js';
import { renderInvite, renderRoom, progressPanelHtml } from './views/friends.js';
import { renderFeed, renderFriendProfile } from './views/social-feed.js';
import { renderProgress, forecastLine } from './views/progress.js';
import { social, onSocial, startSocial } from './social.js';
import { startActivity } from './activity.js';

const app = document.getElementById('app');

// Two lines of subtitles: the brand mark.
export const LOGO = `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" class="logo-bg"/><rect x="8" y="10.5" width="16" height="4.5" rx="2.25" fill="#fff"/><rect x="5.5" y="17.5" width="21" height="4.5" rx="2.25" class="logo-sub"/></svg>`;
const BRAND = `<a href="#/" class="brand" aria-label="Parlons, home">${LOGO}<span>parlons</span></a>`;

// Four places. Dialogues live in the Library; account and settings sit at the edge.
const NAV = [
  { id: 'today', href: '#/', label: 'Today', icon: 'home' },
  { id: 'library', href: '#/library', label: 'Library', icon: 'library' },
  { id: 'practice', href: '#/practice', label: 'Practice', icon: 'practice' },
  { id: 'chat', href: '#/chat', label: 'Chat', icon: 'coach' }, // #/coach still works
];

// Each place has its own colour glow: Klein blue for today, violet for the library,
// teal for practice, coral for chat. Yellow stays for French captions.
const TAB_FOR = { notebook: 'library', resources: 'library', friends: 'chat', coach: 'chat', progress: 'today' };
const glowFor = (active) => ({ library: 'library', practice: 'practice', chat: 'coach' })[TAB_FOR[active] || active] || 'today';

// Unread messages from friends, on the Chat tab.
const unreadBadge = () => `<b class="badge nav-badge"${social.unread ? '' : ' hidden'} aria-label="${social.unread} unread">${social.unread > 9 ? '9+' : social.unread}</b>`;

function shell(active, content, { wide = false, bare = false } = {}) {
  document.body.dataset.glow = glowFor(active);
  if (bare) return `<main class="bare">${content}</main>`;
  const tab = TAB_FOR[active] || active;
  const nav = NAV.map(
    (n) => `<a href="${n.href}" class="nav-item${tab === n.id ? ' active' : ''}"${tab === n.id ? ' aria-current="page"' : ''}>${icon(n.icon)}<span>${n.label}</span>${n.id === 'chat' ? unreadBadge() : ''}</a>`,
  ).join('');
  const s = streak();
  const me = account.user?.email?.[0]?.toUpperCase();
  return `
  <aside class="sidebar">
    ${BRAND}
    <nav class="side-nav" aria-label="Main">${nav}</nav>
    <a href="#/account" class="side-account${active === 'account' || active === 'settings' ? ' active' : ''}${hasUnreadNews(state) ? ' has-news' : ''}">${icon('user')}<span>Account &amp; settings</span></a>
  </aside>
  <header class="topbar">
    ${BRAND}
    <div class="topbar-right">
      <button type="button" class="streak" data-act="streak" aria-label="${s}-day streak: open the calendar">${icon('flame')}<span>${s}</span></button>
      <a href="#/account" class="me-btn${hasUnreadNews(state) ? ' has-news' : ''}" aria-label="Account and settings${hasUnreadNews(state) ? ', new updates' : ''}">${me ? `<b>${esc(me)}</b>` : icon('user')}</a>
    </div>
  </header>
  <main class="main${wide ? ' wide' : ''}"><div class="page">${content}</div></main>
  <nav class="tabbar" aria-label="Main">${nav}</nav>`;
}

// --- Phrase rows (used across the library) ---------------------------------------

export function phraseRow(item, { open = false, showFn = false } = {}) {
  const inPractice = !!state.cards[item.id];
  return `
  <li class="phrase${open ? ' open' : ''}" data-id="${esc(item.id)}">
    <div class="phrase-main" data-act="toggle">
      <div class="phrase-text">
        <div class="phrase-fr">${fr(item.fr)}</div>
        <div class="phrase-en">${esc(item.en)}</div>
      </div>
      <div class="phrase-tools">
        ${showFn && item.fn ? fnChip(item.fn, { small: true }) : ''}
        ${regBadge(item.reg)}
        ${playBtn(item.fr)}
      </div>
    </div>
    <div class="phrase-more">
      ${item.ex ? `<div class="ex"><div class="ex-fr">${fr(item.ex.fr)} ${playBtn(item.ex.fr, { label: 'Listen to the example' })}</div><div class="ex-en">${esc(item.ex.en)}</div></div>` : ''}
      ${item.note ? `<p class="note">${esc(item.note)}</p>` : ''}
      <div class="row-actions">
        <button class="btn sm${inPractice ? ' done' : ''}" data-act="practise"${inPractice ? ' disabled' : ''}>${icon(inPractice ? 'check' : 'plus')}${inPractice ? 'In your reviews' : 'Add to reviews'}</button>
      </div>
    </div>
  </li>`;
}

function bindPhrases(root) {
  on(root, 'click', '[data-act="toggle"]', (el, e) => {
    if (e.target.closest('button')) return;
    el.closest('.phrase').classList.toggle('open');
  });
  on(root, 'click', '[data-act="practise"]', (el) => {
    const id = el.closest('.phrase').dataset.id;
    if (!state.cards[id]) {
      state.cards[id] = newCard(id);
      save();
    }
    el.classList.add('done');
    el.disabled = true;
    el.innerHTML = `${icon('check')}In your reviews`;
    toast('Added: it will come up in your next review.');
  });
}

// Every [data-say] button speaks its text.
on(document, 'click', '[data-say]', (el) => {
  if (!canSpeak()) return toast("Your browser can't read French aloud.");
  el.classList.add('speaking');
  speak(el.dataset.say, { alt: !!el.dataset.alt }).then(() => el.classList.remove('speaking'));
});

// --- Today ------------------------------------------------------------------------

function dayIndex(n) {
  const d = new Date(today());
  return Math.floor(d.getTime() / 86_400_000) % n;
}

const friendsCardInner = () => {
  const sub = !account.user ? 'Invite someone and text in French' : social.unread ? plural(social.unread, 'new message') : social.friends.length ? `${plural(social.friends.length, 'friend')}${social.groups?.length ? `, ${plural(social.groups.length, 'group')}` : ''} · see what they’re learning` : 'Invite someone to text in French';
  return `<strong>Talk with friends${social.unread ? ` <b class="badge">${social.unread}</b>` : ''}</strong><span>${esc(sub)}</span>`;
};

// This week's challenges, on Today: how many are done and the next one to do.
function challengeCard() {
  const week = metrics(state).week;
  const done = week.filter((c) => c.done).length;
  const next = week.find((c) => !c.done);
  return `<strong>Weekly challenges · ${done}/3</strong><span>${next ? `${esc(next.text)} · ${next.have}/${next.goal} · +${next.stars} ✦` : 'All done this week. New ones on Monday.'}</span>`;
}

function renderToday() {
  const due = dueCount();
  const xp = state.days[today()] || 0;
  const goal = state.settings.goal;
  const move = PATTERNS[dayIndex(PATTERNS.length)];
  const fn = FN_BY_ID.get(move.fn);
  const dlg = DIALOGUES[dayIndex(DIALOGUES.length)];
  const prompt = SPEAKING_PROMPTS[dayIndex(SPEAKING_PROMPTS.length)];
  const scene = nextScene();
  const lastPl = (state.placements || []).find((p) => p.report);
  const now = new Date();
  const hour = now.getHours();
  const hello = hour >= 5 && hour < 18 ? 'Bonjour' : 'Bonsoir';
  const dateline = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase());
  const warm = Math.min(due, 4);
  const steps = warm ? 4 : 3;
  const mins = 4 + Math.ceil(warm / 2);
  const sprintDone = Object.values(state.scenes || {}).some((s) => s.at && new Date(s.at).toDateString() === now.toDateString());
  const C = 151; // ring circumference (r = 24)
  const fc = forecastLine();

  return `
  <section class="today-head">
    <div>
      <p class="dateline" lang="fr">${esc(dateline)}</p>
      <h1 class="display" lang="fr">${hello}.</h1>
    </div>
    <button type="button" class="streak big" data-act="streak" aria-label="${streak()}-day streak: open the calendar">${icon('flame')}<span><span data-count="${streak()}">${streak()}</span> day streak</span></button>
  </section>
  ${newsBannerHtml()}
  ${planBannerHtml()}

  <div class="today-top">
    <a href="#/sprint" class="hero hero-today sprint-hero">
      <div class="hero-row">
        <div class="hero-text">
          <span class="hero-label">${sprintDone ? (scene.custom ? 'Sprint done · next one is made for you' : 'Sprint done today') : scene.custom ? "Today's sprint · Made for you" : "Today's sprint"}</span>
          <span class="hero-title">${esc(scene.en)}</span>
          <span class="hero-sub">${sprintDone ? 'Run another scene if you have a minute' : `${steps} short steps · about ${mins} min`}</span>
        </div>
        <svg class="ring" viewBox="0 0 56 56" role="img" aria-label="${sprintDone ? `${steps} of ${steps}` : `0 of ${steps}`} steps done">
          <circle cx="28" cy="28" r="24" class="ring-bg"/>
          <circle cx="28" cy="28" r="24" class="ring-fg" stroke-dasharray="${sprintDone ? C : 20} ${C}" transform="rotate(-90 28 28)"/>
          <text x="28" y="33" text-anchor="middle">${sprintDone ? steps : 0}/${steps}</text>
        </svg>
      </div>
      <div class="hero-foot">
        <span class="btn go big">${icon('go')}${sprintDone ? 'Another scene' : 'Start'}</span>
        <span class="step-dots" aria-hidden="true">${'<i></i>'.repeat(steps)}</span>
      </div>
    </a>

    <div class="glass stats">
      <div class="stats-xp">
        <svg class="ring sm" viewBox="0 0 64 64" role="img" aria-label="${xp} of ${goal} XP today">
          <circle cx="32" cy="32" r="27" class="ring-bg"/>
          <circle cx="32" cy="32" r="27" class="ring-fg blue" stroke-dasharray="${Math.max(4, Math.round((Math.min(xp, goal) / goal) * 170))} 170" transform="rotate(-90 32 32)"/>
        </svg>
        <span class="stat"><b><span data-count="${xp}">${xp}</span><small>/${goal}</small></b><span>XP today</span></span>
      </div>
      <button type="button" class="stat stat-streak" data-act="streak" aria-label="${streak()}-day streak: open the calendar"><b class="sub" data-count="${streak()}">${streak()}</b><span>day streak</span></button>
      <a class="stat stat-due" href="#/practice"><b class="teal" data-count="${due}">${due}</b><span>to review</span>${icon('next', 'chev')}</a>
    </div>
  </div>

  ${state.settings.anatomy !== false && !state.settings.seenLegend ? `<section class="card legend-card" id="legendCard">
    <div class="card-head"><h3>See every sentence as frame + slot</h3><button class="icon-btn" data-act="hide-legend" aria-label="Hide">${icon('x')}</button></div>
    ${legendHtml()}
    <p class="hint">Tap any marked word to see what it is and what you could swap in. <a class="link" href="#/library/structures">How to read them</a></p>
  </section>` : ''}

  ${planCardHtml()}

  <div class="next-grid two">
    <a class="row-card glow-yellow progress-card" href="#/progress">
      <span><strong>${esc(fc.head)}</strong><span>${esc(fc.sub)} · your calendar</span></span>${icon('next', 'chev')}
    </a>
    <a class="row-card glow-coral friends-card" href="#/friends">
      <span>${friendsCardInner()}</span>${icon('next', 'chev')}
    </a>
  </div>

  <h2 class="section-title">When you have a minute</h2>
  <div class="next-grid">
    <a class="row-card glow-violet" href="#/move/${fn.id}?open=${encodeURIComponent(move.id)}">
      <span><strong>Move of the day</strong><span class="sub-fr" lang="fr">${frPlain(move.fr.split(' / ')[0])}</span></span>${icon('next', 'chev')}
    </a>
    <a class="row-card glow-yellow" href="#/badges">
      <span>${challengeCard()}</span>${icon('next', 'chev')}
    </a>
    <a class="row-card glow-violet" href="#/rewards">
      <span><strong>Spend your XP</strong><span>${balance(state)} XP: colorways, streak freezes and more.</span></span>${icon('next', 'chev')}
    </a>
    <a class="row-card glow-teal" href="#/placement">
      <span><strong>${lastPl?.report ? `Your level: ${esc(lastPl.report.level)}` : 'Find your level'}</strong><span>${lastPl?.report ? 'Retake it any time.' : 'A 5-minute chat. No corrections.'}</span></span>${icon('next', 'chev')}
    </a>
    <a class="row-card glow-coral" href="#/coach/prompt/${prompt.id}">
      <span><strong>Speak for 2 minutes</strong><span>${esc(prompt.en)}</span></span>${icon('next', 'chev')}
    </a>
    <a class="row-card glow-blue" href="#/dialogue/${dlg.id}?mode=spot">
      <span><strong>Spot the moves</strong><span>${esc(dlg.title)} · ${dlg.level}</span></span>${icon('next', 'chev')}
    </a>
  </div>`;
}

// --- Library -------------------------------------------------------------------------

// Every shelf in the Library. `glow` tints its card; `icon` is its mark.
const LIB_TABS = [
  { id: 'moves', label: 'Moves', icon: 'library', glow: 'blue', sub: () => `${PATTERNS.length} phrases` },
  { id: 'grammar', label: 'How French works', icon: 'eye', glow: 'teal', sub: () => 'Tenses, verbs, patterns' },
  { id: 'scenes', label: 'Scenes', icon: 'target', glow: 'yellow', sub: () => `${sceneProgress().done} of ${sceneProgress().total} done` },
  { id: 'dialogues', label: 'Dialogues', icon: 'coach', glow: 'coral', sub: () => 'Scenes to replay' },
  { id: 'upgrades', label: 'Say it better', icon: 'sparkle', glow: 'yellow', sub: () => 'Rewrites' },
  { id: 'spoken', label: 'Spoken French', icon: 'wave', glow: 'teal', sub: () => 'Slang & shortcuts' },
  { id: 'mine', label: 'My words', icon: 'layers', glow: 'teal', sub: () => myWordsSub() },
  { id: 'words', label: 'Vocabulary', icon: 'book', glow: 'violet', sub: () => `${WORD_SETS.reduce((n, s) => n + s.items.length, 0)} words` },
  { id: 'notebook', label: 'Notebook', icon: 'bookmark', glow: 'white', sub: () => (state.notebook.length ? plural(state.notebook.length, 'line') + ' kept' : 'Lines you kept') },
  { id: 'structures', label: 'Sentence frames', icon: 'pen', glow: 'blue', sub: () => 'Frame + slot' },
  { id: 'conversations', label: 'Conversations', icon: 'dialogue', glow: 'teal', sub: () => 'Your AI chats, saved' },
  { id: 'resources', label: 'Resources', icon: 'globe', glow: 'white', sub: () => 'Podcasts, series, books' },
];

const libTabs = (active) => `<div class="tabs scroll" role="tablist" aria-label="Shelves">${LIB_TABS.map((t) => `<a href="#/library/${t.id}" class="tab${t.id === active ? ' active' : ''}" role="tab"${t.id === active ? ' aria-selected="true"' : ''}>${t.label}</a>`).join('')}</div>`;
const libHead = (active) => `<header class="lib-head"><a href="#/library" class="back">${icon('back')}Library</a><h1>${esc(LIB_TABS.find((t) => t.id === active)?.label || 'Library')}</h1>${libTabs(active)}</header>`;

// The Library's front page: where you left off, then one card per shelf.
function renderLibrary() {
  const scene = nextScene();
  const { done, total } = sceneProgress();
  return `
  <header class="page-head">
    <h1>Library</h1>
    <p class="lede">Everything you've learned, one shelf at a time.</p>
  </header>
  <a href="#/library/scenes" class="hero hero-library resume">
    <div class="hero-row">
      <div class="hero-text"><span class="hero-label">Pick up where you left off</span><span class="hero-title sm">Scenes · ${esc(scene.en)}</span></div>
      ${icon('next', 'chev')}
    </div>
    <div class="hero-meter"><div class="meter"><div style="width:${Math.round((done / total) * 100)}%"></div></div><span>${done} of ${total}</span></div>
  </a>
  <div class="shelves">
    ${LIB_TABS.filter((t) => t.id !== 'scenes').map((t) => `<a href="#/library/${t.id}" class="shelf glow-${t.glow}"><span class="shelf-ic">${icon(t.icon)}</span><span><strong>${esc(t.label)}</strong><span>${esc(t.sub())}</span></span></a>`).join('')}
  </div>`;
}

const renderScenes = () => scenesShelfHtml(libHead('scenes'));

function renderMoves() {
  const counts = new Map();
  for (const d of DIALOGUES) for (const s of dialogueSpans(d)) counts.set(s.fn, (counts.get(s.fn) || 0) + 1);
  return `
  ${libHead('moves')}
  <p class="lede">Every phrase here is grouped by the <strong>job it does</strong> in a conversation. Once you know the ${FUNCTIONS.length} jobs, you start hearing them everywhere, and you always have a phrase ready for each one.</p>
  <div class="search"><span>${icon('search')}</span><input type="search" id="q" placeholder="Search ${PATTERNS.length} phrases" aria-label="Search phrases in French or English" autocomplete="off"></div>
  <div id="results"></div>
  <div class="fn-grid" id="fngrid">
    ${FUNCTIONS.map((f) => {
      const items = PATTERNS_BY_FN.get(f.id);
      const learned = items.filter((p) => state.cards[p.id]).length;
      return `<a href="#/move/${f.id}" class="fn-card" style="${hueStyle(f.hue)}">
        <div class="fn-top"><span class="fn-dot"></span><span class="fn-fr">${esc(f.fr)}</span></div>
        <h3>${esc(f.name)}</h3>
        <p>${esc(items.slice(0, 3).map((p) => p.fr.split(' / ')[0]).join(' · '))}</p>
        <div class="fn-meta"><span>${items.length} phrases</span><span>${counts.get(f.id) ? `heard ${counts.get(f.id)}× in dialogues` : ''}</span></div>
        <div class="meter"><div style="width:${Math.round((learned / items.length) * 100)}%"></div></div>
      </a>`;
    }).join('')}
  </div>`;
}

function bindMoves(root) {
  const input = root.querySelector('#q');
  const results = root.querySelector('#results');
  const grid = root.querySelector('#fngrid');
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  input.addEventListener('input', () => {
    const q = norm(input.value.trim());
    if (!q) {
      results.innerHTML = '';
      grid.hidden = false;
      return;
    }
    const hits = PATTERNS.filter((p) => norm(`${p.fr} ${p.en} ${p.ex.fr}`).includes(q)).slice(0, 40);
    grid.hidden = true;
    results.innerHTML = hits.length ? `<ul class="phrases">${hits.map((p) => phraseRow(p, { showFn: true })).join('')}</ul>` : '<p class="empty">No phrases match.</p>';
  });
  bindPhrases(results);
}

function renderMove(fnId) {
  const f = FN_BY_ID.get(fnId);
  if (!f || !PATTERNS_BY_FN.has(fnId)) return notFound();
  const items = PATTERNS_BY_FN.get(fnId);
  const inDialogues = DIALOGUES.map((d) => ({ d, n: dialogueSpans(d).filter((s) => s.fn === fnId).length })).filter((x) => x.n);
  const regs = ['fam', 'cour', 'sout'].map((r) => ({ r, n: items.filter((i) => i.reg === r).length })).filter((x) => x.n);
  return `
  <a href="#/library/moves" class="back">${icon('back')}Moves</a>
  <header class="page-head" style="${hueStyle(f.hue)}">
    <span class="eyebrow fn-color">${esc(f.fr)}</span>
    <h1>${esc(f.name)}</h1>
    <p class="lede">${esc(f.what)}</p>
    <p class="listen">${icon('eye')}<span><strong>Where you'll hear it:</strong> ${esc(f.listen)}</span></p>
    <div class="head-actions">
      <a href="#/practice/go?track=fn:${f.id}" class="btn primary">${icon('practice')}Practise these</a>
      <span class="muted">${regs.map((x) => `${x.n} ${REGISTERS[x.r].label.toLowerCase()}`).join(' · ')}</span>
    </div>
  </header>
  <ul class="phrases tap-open">${items.map((p) => phraseRow(p)).join('')}</ul>
  ${inDialogues.length ? `<h2 class="section-title">Hear them in a real conversation</h2><div class="list">${inDialogues.map(({ d, n }) => `<a class="list-row" href="#/dialogue/${d.id}?mode=spot&fn=${f.id}"><div><strong>${esc(d.title)}</strong><span>${esc(d.en)} · ${d.level}</span></div><span class="pill" style="${hueStyle(f.hue)}">${n}×</span>${icon('next', 'chev')}</a>`).join('')}</div>` : ''}`;
}

// One move at a time, as a sheet: the phrase big, its English one tap away,
// hear it, keep it. Swipe (or use the arrows) for the next one.
function openMoveSheet(items, start) {
  let i = start;
  const f = FN_BY_ID.get(items[0].fn);
  const body = () => {
    const p = items[i];
    const kept = state.notebook.some((n) => n.fr.toLowerCase() === p.fr.toLowerCase());
    const inReviews = !!state.cards[p.id];
    return `
    <div class="mv-top">
      <button class="round-btn${kept ? ' on' : ''}" data-mv="keep" aria-label="${kept ? 'Saved in your notebook' : 'Save to notebook'}" aria-pressed="${kept}">${icon('bookmark')}</button>
      <span class="mv-count" aria-live="polite">${i + 1} of ${items.length}</span>
    </div>
    <div class="mv-body">
      <span class="mv-use" style="${hueStyle(f.hue)}">${esc(p.en)}</span>
      <h2 class="mv-fr" lang="fr">${fr(p.fr)}</h2>
      ${state.settings.anatomy !== false ? '<p class="mv-key"><span class="k-frame">Frame: reuse it</span><span class="k-slot">Slot: your words</span></p>' : ''}
      <button type="button" class="well mv-reveal" data-mv="reveal" aria-expanded="false">
        <span class="mv-hint">Tap to see it in context</span>
        <span class="mv-ex" hidden><span lang="fr">${fr(p.ex.fr)}</span><small>${esc(p.ex.en)}</small>${p.note ? `<small class="mv-note">${esc(p.note)}</small>` : ''}</span>
      </button>
    </div>
    <div class="mv-actions">
      <button type="button" class="round-btn lg" data-say="${esc(p.fr.split(' / ')[0])}" aria-label="Hear it">${icon('play')}</button>
      <button type="button" class="btn primary big" data-mv="practise"${inReviews ? ' disabled' : ''}>${inReviews ? `${icon('check')}In your reviews` : `${icon('plus')}Add to reviews`}</button>
    </div>
    <div class="mv-nav">
      <button type="button" class="icon-btn" data-mv="prev" aria-label="Previous phrase"${i === 0 ? ' disabled' : ''}>${icon('back')}</button>
      <span class="hint">Swipe for the next phrase</span>
      <button type="button" class="icon-btn" data-mv="next" aria-label="Next phrase"${i === items.length - 1 ? ' disabled' : ''}>${icon('next')}</button>
    </div>`;
  };
  sheet(`<section class="move-sheet" aria-label="${esc(f.name)}">${body()}</section>`, {
    onMount: (el) => {
      el.classList.add('sheet-move');
      const host = el.querySelector('.move-sheet');
      const go = (d) => {
        const n = i + d;
        if (n < 0 || n >= items.length) return;
        i = n;
        stop();
        host.innerHTML = body();
        swapIn(host, d);
      };
      host.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mv]');
        if (!b) return;
        const act = b.dataset.mv;
        const p = items[i];
        if (act === 'next') go(1);
        if (act === 'prev') go(-1);
        if (act === 'reveal') {
          const open = b.getAttribute('aria-expanded') !== 'true';
          b.setAttribute('aria-expanded', open);
          b.querySelector('.mv-hint').hidden = open;
          b.querySelector('.mv-ex').hidden = !open;
        }
        if (act === 'keep' && !b.classList.contains('on')) {
          addToNotebook({ fr: p.fr, en: p.en, fn: p.fn, context: p.ex.fr, source: 'Library' });
          b.classList.add('on');
          b.setAttribute('aria-pressed', 'true');
          toast('Saved to your notebook.');
        }
        if (act === 'practise' && !state.cards[p.id]) {
          state.cards[p.id] = newCard(p.id);
          save();
          b.disabled = true;
          b.innerHTML = `${icon('check')}In your reviews`;
          toast('Added: it will come up in your next review.');
        }
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') go(1);
        if (e.key === 'ArrowLeft') go(-1);
      });
      let x0 = null;
      el.addEventListener('pointerdown', (e) => (x0 = e.pointerType === 'mouse' ? null : e.clientX));
      el.addEventListener('pointerup', (e) => {
        if (x0 == null) return;
        const dx = e.clientX - x0;
        x0 = null;
        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
      });
      el.tabIndex = -1;
      el.focus();
    },
  });
}

function bindMove(root, query) {
  const list = root.querySelector('.phrases.tap-open');
  if (!list) return;
  const items = [...list.querySelectorAll('.phrase')].map((li) => PATTERNS.find((p) => p.id === li.dataset.id));
  on(list, 'click', '.phrase-main', (el, e) => {
    if (e.target.closest('button')) return;
    const id = el.closest('.phrase').dataset.id;
    onSingleTap(() => openMoveSheet(items, items.findIndex((p) => p.id === id)), e.detail ? 300 : 0);
  });
  // Rows stay keyboard-reachable: Enter or Space opens the sheet.
  list.querySelectorAll('.phrase-main').forEach((el) => {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      el.click();
    });
  });
  const open = items.findIndex((p) => p.id === query?.get('open'));
  if (open >= 0) setTimeout(() => openMoveSheet(items, open), 250);
}

function renderUpgrades() {
  return `
  ${libHead('upgrades')}
  <p class="lede">The fastest way to sound less like a textbook: swap the plain sentence you'd say by default for the one a native would use. Each row shows a <strong>casual</strong> and a <strong>refined</strong> upgrade.</p>
  <div class="head-actions"><a href="#/practice/go?track=upgrades" class="btn primary">${icon('practice')}Drill these</a><a href="#/coach/say" class="btn">${icon('sparkle')}Upgrade your own sentence</a></div>
  <div class="upgrades">
    ${UPGRADES.map(
      (u) => `<div class="upgrade">
        <div class="up-plain"><span class="up-label">Plain</span><span class="strike">${fr(u.plain)}</span><span class="up-en">${esc(u.en)}</span></div>
        <div class="up-col"><span class="up-label">${regBadge('fam')}</span>${u.natural.map((t) => `<div class="up-line">${fr(t)} ${playBtn(t)}</div>`).join('')}</div>
        <div class="up-col"><span class="up-label">${regBadge('sout')}</span>${u.refined.map((t) => `<div class="up-line">${fr(t)} ${playBtn(t)}</div>`).join('')}</div>
        ${u.note ? `<p class="note">${esc(u.note)}</p>` : ''}
      </div>`,
    ).join('')}
  </div>`;
}

function renderSpoken() {
  return `
  ${libHead('spoken')}
  <p class="lede">Spoken French follows its own rules. Once you know these ten, fast speech gets much easier to follow, and your own French sounds less "written".</p>
  <div class="rules">
    ${SPOKEN_RULES.map(
      (r, i) => `<article class="card rule">
        <div class="rule-head"><span class="rule-num">${i + 1}</span><h3>${esc(r.title)}</h3></div>
        <p>${esc(r.rule)}</p>
        <table class="compare"><thead><tr><th>Written</th><th>Spoken</th></tr></thead><tbody>
          ${r.examples.map((e) => `<tr><td class="w">${fr(e.written)}</td><td class="s">${fr(e.spoken)} ${playBtn(e.spoken.split(' / ')[0])}<div class="ex-en">${esc(e.en)}</div></td></tr>`).join('')}
        </tbody></table>
        <p class="note">${esc(r.tip)}</p>
      </article>`,
    ).join('')}
  </div>`;
}

function renderWords() {
  return `
  ${libHead('words')}
  <p class="lede">Vocabulary picked for conversation, not exams: precise verbs, idioms, casual words, nuance and the false friends that trip up English speakers.</p>
  <div class="fn-grid">
    ${WORD_SETS.map((s, i) => {
      const learned = s.items.filter((w) => state.cards[w.id]).length;
      return `<a href="#/words/${s.id}" class="fn-card" style="${hueStyle(190 + i * 28)}">
        <h3>${esc(s.name)}</h3>
        <p>${esc(s.blurb)}</p>
        <div class="fn-meta"><span>${s.items.length} words</span></div>
        <div class="meter"><div style="width:${Math.round((learned / s.items.length) * 100)}%"></div></div>
      </a>`;
    }).join('')}
  </div>`;
}

function renderWordSet(id) {
  const s = WORD_SETS.find((x) => x.id === id);
  if (!s) return notFound();
  return `
  <a href="#/library/words" class="back">${icon('back')}Vocabulary</a>
  <header class="page-head"><h1>${esc(s.name)}</h1><p class="lede">${esc(s.blurb)}</p>
  <div class="head-actions"><a href="#/practice/go?track=set:${s.id}" class="btn primary">${icon('practice')}Practise these</a></div></header>
  <ul class="phrases">${s.items.map((w) => phraseRow({ ...w, kind: 'word' })).join('')}</ul>`;
}

function renderNotebook() {
  const list = state.notebook;
  return `
  ${libHead('notebook')}
  <p class="lede">Phrases you've collected: from the coach, from dialogues, or heard in the wild. Everything here can be practised like the rest of the course.</p>
  <form class="card add-form" id="addForm">
    <h3>Add a phrase you heard</h3>
    <div class="form-grid">
      <label>French<input name="fr" required placeholder="e.g. Ça me fait une belle jambe" autocomplete="off"></label>
      <label>Meaning<input name="en" placeholder="e.g. A lot of good that does me" autocomplete="off"></label>
      <label class="span2">Where you heard it (optional)<input name="context" placeholder="The sentence, the show, the person…" autocomplete="off"></label>
      <div class="span2 photo-field"><span class="photo-label">Photo (optional)</span>${pickerHtml()}<div class="photo-preview"></div></div>
    </div>
    <button class="btn primary" type="submit">${icon('plus')}Add to notebook</button>
  </form>
  <div id="nbOffline"></div>
  ${list.length ? `<div class="head-actions"><a class="btn" href="#/practice/go?track=notebook">${icon('practice')}Practise my notebook</a><span class="muted">${plural(list.length, 'phrase')}</span></div>` : ''}
  <ul class="phrases">
    ${list.length ? list.map((n) => `<li class="phrase open" data-id="${esc(n.id)}"><div class="phrase-main">${thumbHtml(n)}<div class="phrase-text"><div class="phrase-fr">${fr(n.fr)}</div><div class="phrase-en">${esc(n.en)}</div></div><div class="phrase-tools">${n.fn ? fnChip(n.fn, { small: true }) : ''}${playBtn(n.fr)}<button class="icon-btn" data-act="photo" aria-label="${n.photo ? 'Change photo' : 'Add a photo'}" title="${n.photo ? 'Change photo' : 'Add a photo'}">${icon('camera')}</button><button class="icon-btn" data-act="remove" aria-label="Remove">${icon('trash')}</button></div></div>${n.context || n.source ? `<div class="phrase-more"><p class="note">${n.context ? fr(n.context) : ''}${n.source ? ` <span class="muted">· ${esc(n.source)}</span>` : ''}</p></div>` : ''}</li>`).join('') : '<p class="empty">Nothing yet. Save phrases from the coach and dialogues with the bookmark button, or add one above.</p>'}
  </ul>`;
}

function bindNotebook(root) {
  const photo = bindPhotoField(root.querySelector('.photo-field'));
  root.querySelector('#addForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    let id = '';
    try {
      if (photo.blob()) id = await storePhoto(photo.blob());
    } catch (err) {
      return toast(err.message || 'That photo could not be saved.');
    }
    addToNotebook({ fr: f.get('fr'), en: f.get('en'), context: f.get('context'), source: 'Added by you', photo: id });
    route();
    toast('Saved to your notebook.');
  });
  hydratePhotos(root);
  bindOffline(root.querySelector('#nbOffline'), state.notebook);
  on(root, 'click', '[data-act="photo"]', (el) => {
    const n = state.notebook.find((x) => x.id === el.closest('.phrase').dataset.id);
    if (n) photoSheet(n, route);
  });
  on(root, 'click', '[data-act="remove"]', (el) => {
    const n = state.notebook.find((x) => x.id === el.closest('.phrase').dataset.id);
    if (n?.photo) deletePhoto(n.photo);
    removeFromNotebook(el.closest('.phrase').dataset.id);
    route();
  });
}

function renderResources() {
  return `
  ${libHead('resources')}
  <p class="lede">Conversation is learned from conversation. These are the best places to hear (and have) real French, and how to use each one to mine patterns rather than just listen.</p>
  <section class="card method">
    <h3>The method: Listen → Spot → Steal → Use</h3>
    <ol class="method-steps">${METHOD.map((m, i) => `<li><span class="step">${i + 1}</span><div><strong>${esc(m.step)}</strong><p>${esc(m.text)}</p></div></li>`).join('')}</ol>
    <div class="head-actions"><a href="#/coach/spot" class="btn">${icon('target')}Open the Pattern spotter</a></div>
  </section>
  <section class="card">
    <h3>A balanced week</h3>
    <div class="week">${WEEK.map((w) => `<div><strong>${w.day}</strong><span>${esc(w.task)}</span></div>`).join('')}</div>
  </section>
  ${RESOURCE_GROUPS.map(
    (g) => `<h2 class="section-title">${esc(g.name)}</h2>
    <div class="res-grid">${g.items
      .map(
        (r) => `<article class="res">
        <div class="res-head"><h3>${esc(r.name)}</h3><span class="pill">${esc(r.level)}</span></div>
        <p>${esc(r.what)}</p>
        <p class="how"><strong>How to use it:</strong> ${esc(r.how)}</p>
        <a class="link" href="https://duckduckgo.com/?q=${encodeURIComponent(r.search)}" target="_blank" rel="noopener noreferrer">Find it ${icon('link')}</a>
      </article>`,
      )
      .join('')}</div>`,
  ).join('')}`;
}

// --- Settings ----------------------------------------------------------------------

function renderSettings() {
  const s = state.settings;
  const voices = frenchVoices();
  return `
  <a href="#/account" class="back">${icon('back')}You</a>
  <h1>Settings</h1>
  <a class="card acct-link" href="#/account">${icon('user')}<span><strong>${account.user ? esc(account.user.email) : 'Create an account'}</strong><small>${account.user ? 'Your plan, sync and vocabulary' : 'Save your progress, sync devices and unlock the AI coach free for a few days'}</small></span>${icon('next')}</a>
  <form class="card settings" id="settings">
    <label>Your level
      <select name="level">${['A1', 'A2', 'B1', 'B2', 'C1'].map((l) => `<option${s.level === l ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <small>The coach and your daily scenes are pitched at this level.</small>
    </label>
    <label>Daily goal
      <select name="goal">${[15, 30, 50, 80].map((g) => `<option value="${g}"${s.goal === g ? ' selected' : ''}>${g} xp</option>`).join('')}</select>
    </label>
    <label>French voice
      <select name="voice"><option value="">Automatic</option>${voices.map((v) => `<option${s.voice === v.name ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
      <small>${voices.length ? `${plural(voices.length, 'French voice')} on this device. "Natural" or "Enhanced" voices sound best.` : 'No French voice found on this device. Install one in your system settings.'}</small>
    </label>
    <label>Speaking speed
      <input type="range" name="rate" min="0.6" max="1.2" step="0.05" value="${s.rate}">
      <small>Slower for shadowing, faster to train your ear.</small>
    </label>
    <label>Appearance
      <select name="theme">${[['auto', 'Auto: match this device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}"${(s.theme || 'auto') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <small>Pick a colorway for the background in <a class="link" href="#/colorways">Colorways</a>.</small>
    </label>
    <label>Background motion
      <select name="lava"><option value="on"${s.lava !== false ? ' selected' : ''}>On: colours drift slowly, like a lava lamp</option><option value="off"${s.lava === false ? ' selected' : ''}>Off: keep it still</option></select>
      <small>Always still if your device asks for reduced motion.</small>
    </label>
    <label>Sentence anatomy
      <select name="anatomy"><option value="on"${s.anatomy !== false ? ' selected' : ''}>On: highlight frames, slots, slang and verb forms</option><option value="off"${s.anatomy === false ? ' selected' : ''}>Off: plain text</option></select>
      <small>Marks French everywhere in the app so you see each sentence as a frame plus a slot. <a class="link" href="#/library/structures">How to read them</a></small>
    </label>
    <label>Share my progress with friends
      <select name="share"><option value="on"${s.shareProgress !== false ? ' selected' : ''}>On: friends see my streak, level, XP this week and words known</option><option value="off"${s.shareProgress === false ? ' selected' : ''}>Off: keep my progress private</option></select>
      <small>Only friends who accepted your invite (or whose invite you accepted) can see it. Never your email, notebook or chats.</small>
    </label>
    <label>Coach access code
      <input name="accessCode" type="password" value="${esc(s.accessCode)}" autocomplete="off">
      <small>Only needed if the Worker has an ACCESS_CODE set.</small>
    </label>
    <div class="row-actions"><button type="button" class="btn" data-act="test-voice">${icon('play')}Test voice</button><button type="button" class="btn" data-act="tour">${icon('help')}Replay the tour</button></div>
  </form>
  ${notificationsHtml()}
  <section class="card">
    <h3>Your data</h3>
    <p class="muted">Progress is saved on this device only. Export a backup to keep it safe or move it to another device.</p>
    <div class="row-actions">
      <button class="btn" data-act="export">Export backup</button>
      <label class="btn">Import backup<input type="file" accept="application/json" id="importFile" hidden></label>
      <button class="btn" data-act="export-vocab">Export vocabulary (CSV)</button>
      <label class="btn">Import a word list<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" id="wordFile" hidden></label>
      <button class="btn danger" data-act="reset">Reset everything</button>
    </div>
  </section>
  ${aboutLink()}`;
}

function bindSettings(root) {
  const form = root.querySelector('#settings');
  mountNotifications(root.querySelector('#notifyCard'));
  form.addEventListener('change', () => {
    const f = new FormData(form);
    const sharing = state.settings.shareProgress !== false;
    Object.assign(state.settings, { level: f.get('level'), goal: Number(f.get('goal')), voice: f.get('voice'), rate: Number(f.get('rate')), accessCode: String(f.get('accessCode')).trim(), anatomy: f.get('anatomy') !== 'off', theme: f.get('theme') || 'auto', lava: f.get('lava') !== 'off', shareProgress: f.get('share') !== 'off' });
    touchSettings();
    applyTheme();
    save();
    if (sharing !== state.settings.shareProgress) syncNow(); // friends stop (or start) seeing it right away
    toast('Saved.');
  });
  on(root, 'click', '[data-act]', (el) => {
    const act = el.dataset.act;
    if (act === 'export-vocab') exportVocabulary();
    if (act === 'test-voice') speak('Bonjour ! Alors, on parle un peu français aujourd\'hui ?');
    if (act === 'export') {
      const blob = new Blob([exportData()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `parlons-backup-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    if (act === 'reset') {
      sheet(`<h3>Reset everything?</h3><p>This deletes your reviews, notebook, chats, vocabulary and settings${account.user ? ' on this device and in your account' : ' on this device'}.</p><div class="row-actions"><button class="btn danger" data-confirm>Yes, reset</button><button class="btn" data-close>Cancel</button></div>`, {
        onMount: (el, close) =>
          el.querySelector('[data-confirm]').addEventListener('click', async () => {
            try {
              await resetEverything();
            } catch {
              return toast('Go online to reset your account’s saved progress.');
            }
            close();
            route();
          }),
      });
    }
  });
  root.querySelector('#wordFile').addEventListener('change', async (e) => {
    await importFromFile(e.target.files[0]);
    e.target.value = '';
    route();
  });
  root.querySelector('#importFile').addEventListener('change', async (e) => {
    try {
      importData(await e.target.files[0].text());
      toast('Backup restored.');
      route();
    } catch (err) {
      toast(err.message || 'Could not read that file.');
    }
  });
}

function notFound() {
  return `<div class="empty-page"><h1>Page introuvable</h1><p>That page doesn't exist.</p><a href="#/" class="btn primary">Back to Today</a></div>`;
}

// --- Router ---------------------------------------------------------------------------

function parse() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = hash.split('?');
  return { parts: path.split('/').filter(Boolean), query: new URLSearchParams(qs || '') };
}

export function route() {
  stop();
  // A sheet belongs to the page it opened on (Back on a phone should close it too).
  dropSheets();
  const { parts, query } = parse();
  const [a, b] = parts;
  let html;
  let active = '';
  let bind = null;
  let opts = {};

  if (!a) [active, html] = ['today', renderToday()];
  else if (a === 'library') {
    const tab = b || '';
    active = tab === 'notebook' ? 'notebook' : tab === 'resources' ? 'resources' : 'library';
    if (!tab) html = renderLibrary();
    else if (tab === 'scenes') html = renderScenes();
    else if (tab === 'dialogues') ({ html, bind } = renderDialogues(libHead('dialogues')));
    else if (tab === 'mine') ({ html, bind } = renderMyWords(libHead('mine'), query));
    else if (tab === 'moves') [html, bind] = [renderMoves(), bindMoves];
    else if (tab === 'upgrades') html = renderUpgrades();
    else if (tab === 'spoken') html = renderSpoken();
    else if (tab === 'words') html = renderWords();
    else if (tab === 'structures') html = `${libHead('structures')}${structuresHtml()}`;
    else if (tab === 'conversations') [html, bind] = [`${libHead('conversations')}${conversationsHtml()}`, bindConversations];
    else if (tab === 'notebook') [html, bind] = [renderNotebook(), bindNotebook];
    else if (tab === 'resources') html = renderResources();
    else if (tab === 'grammar') ({ html, bind } = renderGrammar(libHead('grammar')));
    else html = notFound();
  } else if (a === 'move') [active, html, bind] = ['library', renderMove(b), bindMove];
  else if (a === 'words') [active, html, bind] = ['library', renderWordSet(b), bindPhrases];
  else if (a === 'dialogues') ({ html, bind } = renderDialogues(libHead('dialogues'))), (active = 'library');
  else if (a === 'dialogue') ({ html, bind } = renderDialogue(b, query)), (active = 'library');
  else if (a === 'grammar') ({ html, bind } = renderGrammarPage(b)), (active = 'library');
  else if (a === 'sprint') ({ html, bind } = renderSprint(query)), (opts = { bare: true });
  else if (a === 'practice' && b === 'go') ({ html, bind } = renderSession(query)), (active = 'practice'), (opts = { bare: true });
  else if (a === 'practice') ({ html, bind } = renderPractice()), (active = 'practice');
  else if (a === 'coach' || a === 'chat') {
    // #/coach is the old address of the Chat tab: it and its sub-pages keep working.
    active = 'chat';
    if (!b) ({ html, bind } = renderChatHub(query.get('with')));
    else if (b === 'chat') ({ html, bind } = renderChat(parts[2]));
    else if (b === 'say') ({ html, bind } = renderSay());
    else if (b === 'spot') ({ html, bind } = renderSpot());
    else if (b === 'prompts') ({ html, bind } = renderPrompts());
    else if (b === 'prompt') ({ html, bind } = renderPrompt(parts[2]));
    else html = notFound();
  } else if (a === 'friends') ({ html, bind } = b ? renderRoom(decodeURIComponent(b)) : renderChatHub('friends')), (active = 'chat');
  else if (a === 'invite') ({ html, bind } = renderInvite(b)), (active = 'chat');
  else if (a === 'feed') ({ html, bind } = renderFeed()), (active = 'chat');
  else if (a === 'friend') ({ html, bind } = renderFriendProfile(decodeURIComponent(b || ''), { progressPanelHtml })), (active = 'chat');
  else if (a === 'progress') ({ html, bind } = renderProgress()), (active = 'progress');
  else if (a === 'conversation') ({ html, bind } = renderConversation(b)), (active = 'library');
  else if (a === 'placement') ({ html, bind } = renderPlacement(b)), (active = 'chat');
  else if (a === 'account') ({ html, bind } = renderAccount()), (active = 'account');
  else if (a === 'rewards') ({ html, bind } = renderRewards()), (active = 'account');
  else if (a === 'colorways') ({ html, bind } = renderColorways()), (active = 'account');
  else if (a === 'badges') ({ html, bind } = renderBadges()), (active = 'account');
  else if (a === 'settings') [active, html, bind] = ['settings', renderSettings(), bindSettings];
  else if (a === 'about') ({ html, bind } = renderAbout()), (active = 'account');
  else if (a === 'news') ({ html, bind } = renderNews()), (active = 'account');
  else if (a === 'plan') ({ html, bind } = renderPlan(b)), (active = 'practice');
  else if (a === 'plans') ({ html, bind } = renderPlans()), (active = 'practice');
  else if (a === 'admin') ({ html, bind } = renderAdmin(b, query)), (active = 'account');
  else html = notFound();

  if (!html) html = notFound();
  const swap = () => {
    app.innerHTML = shell(active, html, opts);
    const main = app.querySelector('main');
    bind?.(main, query);
    window.scrollTo(0, 0);
    document.title = titleFor(a);
    main.querySelector('.tabs.scroll .tab.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    const page = main.querySelector('.page');
    if (page) enter(page, { y: 18, gap: 0.045 });
    textIn(main);
    main.querySelectorAll('[data-count]').forEach((el) => countUp(el, Number(el.dataset.count)));
  };
  if (firstRender) {
    firstRender = false;
    swap();
  } else transition(swap);
}
let firstRender = true;

const TITLES = { chat: 'Chat', friends: 'Chat', feed: 'Activity', friend: 'Friend', invite: 'Invitation', progress: 'Progress', conversation: 'Conversation', placement: 'Placement', sprint: 'Sprint', library: 'Library', move: 'Moves', words: 'Vocabulary', dialogues: 'Dialogues', dialogue: 'Dialogue', practice: 'Practice', coach: 'Chat', settings: 'Settings', account: 'Account', rewards: 'Rewards', news: 'What’s new', plan: 'Lesson plan', plans: 'Lesson plans', colorways: 'Colorways', badges: 'Badges', about: 'About', admin: 'Reports' };
const titleFor = (a) => (a && TITLES[a] ? `${TITLES[a]} · Parlons` : 'Parlons: French conversation');

if (applyFreezes(state)) save(); // a missed day is covered by a streak freeze you hold
bindAppearance();
watchBadges();
maybeShowNews();
bindNews();
bindPlans();
maybeShowPlan();
bindSwipeNav(app, { reduced: reducedMotion });

window.addEventListener('hashchange', route);
bindAnatomyPopover();
bindDictionary();
bindSelectLookup();
bindReportGestures();
bindLibrary();
// Learners who took a placement before My words existed: start their library from it.
{
  const pl = (state.placements || []).find((p) => p.report?.level);
  if (pl && !state.knowSeeded) seedFromPlacement(pl.report.level);
}
on(document, 'click', '[data-act="tour"]', () => startOnboarding());
on(document, 'click', '[data-act="streak"]', () => openStreakCalendar());
if (shouldOnboard()) setTimeout(startOnboarding, 350);
on(document, 'click', '[data-act="hide-legend"]', () => {
  state.settings.seenLegend = true;
  save();
  document.getElementById('legendCard')?.remove();
});

// While typing on a phone, the floating tab bar would sit on top of the keyboard.
const isField = (el) => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'file'].includes(el.type)));
document.addEventListener('focusin', (e) => isField(e.target) && document.documentElement.classList.add('kb-open'));
document.addEventListener('focusout', (e) => isField(e.target) && setTimeout(() => !isField(document.activeElement) && document.documentElement.classList.remove('kb-open'), 50));
onChange(() => {
  applyTheme(); // covers Import backup and Reset too
  refreshNewsMarks(); // a synced device may have read the latest news already
  maybeShowPlan(); // a sync can bring a plan built overnight
  const s = document.querySelector('.topbar .streak');
  if (s) s.innerHTML = `${icon('flame')}<span>${streak()}</span>`;
});
// Keep the unread badge on the Chat tab (and the Today card) current.
onSocial(() => {
  const card = document.querySelector('.friends-card > span');
  if (card) card.innerHTML = friendsCardInner();
  document.querySelectorAll('.nav-badge').forEach((b) => {
    b.hidden = !social.unread;
    b.textContent = social.unread > 9 ? '9+' : social.unread;
    b.setAttribute('aria-label', `${social.unread} unread`);
  });
});
route();

// Offline indicator, connection tracking and the learner's account (sync starts once signed in).
startConnectivity();
mountNetIndicator();
startActivity();
startSocial();
// Once we know who's signed in, maybe prepare a "Made for you" scene in the background.
loadAccount().finally(() => {
  maybeGenerateScene('start');
  refreshRewrites(); // this device's copy of your rewrite cards (rewrite-store.js)
  setTimeout(() => maybeBuildPlan(), 8000); // a lesson plan from mistakes since the last one, if enough piled up
});

// An AI request was refused for an account reason: say why, and what to do.
const GATES = {
  login: ['Create a free account to use the AI coach', 'The AI coach is free for 7 days once you have an account. It takes a minute, and your progress is saved.', '<a class="btn primary" href="#/account" data-close>Create account</a>'],
  'trial-ended': ['Your free AI trial has ended', 'Parlons Pro keeps your AI conversation partners, corrections and rewrites going. Lessons, reviews, dialogues and all your progress stay free either way.', '<a class="btn primary" href="#/account" data-close>See Parlons Pro</a><button class="btn" data-close>Not now</button>'],
  'monthly-limit': ['You’ve reached this month’s fair-use limit', 'You’ve used a lot of AI this month, which is great. It switches back on on the 1st. Everything else keeps working.', '<button class="btn" data-close>Got it</button>'],
  'daily-limit': ['That’s today’s limit for the free trial', 'Your AI messages reset tomorrow. Everything else in the app is still available.', '<button class="btn" data-close>Got it</button>'],
  budget: ['The AI coach is resting for today', 'It has reached its daily limit. Please try again tomorrow. Everything else in the app still works.', '<button class="btn" data-close>Got it</button>'],
};
window.addEventListener('parlons:gate', (e) => {
  const g = GATES[e.detail];
  if (g) sheet(`<h3>${g[0]}</h3><p>${g[1]}</p><div class="row-actions">${g[2]}</div>`);
});

if ('serviceWorker' in navigator && location.hostname !== 'localhost') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}


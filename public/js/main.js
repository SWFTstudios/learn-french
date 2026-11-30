// App shell: navigation, routing, and the library pages.

import { FUNCTIONS, FN_BY_ID, PATTERNS, PATTERNS_BY_FN, REGISTERS } from './data/functions.js';
import { WORD_SETS } from './data/words.js';
import { UPGRADES } from './data/upgrades.js';
import { SPOKEN_RULES } from './data/spoken.js';
import { DIALOGUES, dialogueSpans } from './data/dialogues.js';
import { RESOURCE_GROUPS, METHOD, WEEK } from './data/resources.js';
import { SPEAKING_PROMPTS } from './data/prompts.js';
import { state, save, onChange, streak, lastDays, today, dueCount, learnedCount, masteredCount, addToNotebook, removeFromNotebook, exportData, importData, touchSettings } from './store.js';
import { newCard } from './srs.js';
import { speak, stop, canSpeak, frenchVoices } from './speech.js';
import { esc, fr, on, icon, fnChip, regBadge, playBtn, hueStyle, toast, sheet, plural } from './ui.js';
import { renderDialogues, renderDialogue } from './views/dialogue.js';
import { renderPractice, renderSession } from './views/practice.js';
import { renderCoach, renderChat, renderSay, renderSpot, renderPrompts, renderPrompt } from './views/coach.js';
import { renderSprint, nextScene } from './views/sprint.js';
import { renderPlacement } from './views/placement.js';
import { conversationsHtml, bindConversations, renderConversation } from './views/conversations.js';
import { structuresHtml, legendHtml, bindAnatomyPopover } from './views/structures.js';
import { startOnboarding, shouldOnboard } from './views/onboarding.js';
import { account, loadAccount, resetEverything } from './account.js';
import { startConnectivity } from './connectivity.js';
import { mountNetIndicator } from './views/netbar.js';
import { renderAccount } from './views/account.js';
import { exportVocabulary, importFromFile } from './data-tools.js';
import { SCENES } from './data/scenes.js';
import { enter, transition, countUp } from './anim.js';

const app = document.getElementById('app');

// Two lines of subtitles: the brand mark.
export const LOGO = `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" class="logo-bg"/><rect x="8" y="10.5" width="16" height="4.5" rx="2.25" fill="#fff"/><rect x="5.5" y="17.5" width="21" height="4.5" rx="2.25" class="logo-sub"/></svg>`;
const BRAND = `<a href="#/" class="brand" aria-label="Parlons, home">${LOGO}<span>parlons</span></a>`;

const NAV = [
  { id: 'today', href: '#/', label: 'Today', icon: 'home' },
  { id: 'library', href: '#/library', label: 'Library', icon: 'library' },
  { id: 'dialogues', href: '#/dialogues', label: 'Dialogues', icon: 'dialogue' },
  { id: 'practice', href: '#/practice', label: 'Practice', icon: 'practice' },
  { id: 'coach', href: '#/coach', label: 'Coach', icon: 'coach' },
];

function shell(active, content, { wide = false, bare = false } = {}) {
  if (bare) return `<main class="bare">${content}</main>`;
  const nav = NAV.map(
    (n) => `<a href="${n.href}" class="nav-item${active === n.id ? ' active' : ''}"${active === n.id ? ' aria-current="page"' : ''}>${icon(n.icon)}<span>${n.label}</span></a>`,
  ).join('');
  const s = streak();
  return `
  <aside class="sidebar">
    ${BRAND}
    <a href="#/sprint" class="side-sprint">${icon('go')}<span>Today's sprint</span></a>
    <nav class="side-nav">${nav}</nav>
    <div class="side-foot">
      <a href="#/library/notebook" class="nav-item small${active === 'notebook' ? ' active' : ''}">${icon('bookmark')}<span>Notebook</span></a>
      <a href="#/library/resources" class="nav-item small${active === 'resources' ? ' active' : ''}">${icon('globe')}<span>Resources</span></a>
      <a href="#/account" class="nav-item small${active === 'account' ? ' active' : ''}">${icon('user')}<span>Account</span></a>
      <button type="button" class="nav-item small" data-act="tour">${icon('help')}<span>How it works</span></button>
      <a href="#/settings" class="nav-item small${active === 'settings' ? ' active' : ''}">${icon('settings')}<span>Settings</span></a>
    </div>
  </aside>
  <header class="topbar">
    ${BRAND}
    <div class="topbar-right">
      <span class="streak" title="Day streak">${icon('flame')}${s}</span>
      <button class="icon-btn" type="button" data-act="tour" aria-label="How Parlons works">${icon('help')}</button>
      <a href="#/account" class="icon-btn" aria-label="Account">${icon('user')}</a>
      <a href="#/settings" class="icon-btn" aria-label="Settings">${icon('settings')}</a>
    </div>
  </header>
  <main class="main${wide ? ' wide' : ''}"><div class="page">${content}</div></main>
  <nav class="tabbar">${nav}</nav>`;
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

function renderToday() {
  const due = dueCount();
  const xp = state.days[today()] || 0;
  const goal = state.settings.goal;
  const move = PATTERNS[dayIndex(PATTERNS.length)];
  const fn = FN_BY_ID.get(move.fn);
  const dlg = DIALOGUES[dayIndex(DIALOGUES.length)];
  const prompt = SPEAKING_PROMPTS[dayIndex(SPEAKING_PROMPTS.length)];
  const scene = nextScene();
  const scenesDone = Object.keys(state.scenes || {}).length;
  const lastPl = (state.placements || []).find((p) => p.report);
  const week = lastDays(7);
  const max = Math.max(goal, ...week.map((d) => d.xp));
  const now = new Date();
  const hour = now.getHours();
  const hello = hour >= 5 && hour < 18 ? 'Bonjour' : 'Bonsoir';
  const dateline = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const warm = Math.min(due, 4);
  const mins = 5 + Math.ceil(warm / 2);
  const pct = Math.min(100, Math.round((xp / goal) * 100));

  return `
  <section class="today-head">
    <div>
      <p class="eyebrow mono">${esc(dateline)}</p>
      <h1 class="display">${hello}<span class="dot">.</span></h1>
    </div>
    <div class="today-stats">
      <div class="stat"><span class="stat-n" data-count="${streak()}">${streak()}</span><span class="stat-l">${icon('flame')}day streak</span></div>
      <div class="stat"><span class="stat-n"><span data-count="${xp}">${xp}</span><small>/${goal}</small></span><span class="stat-l">xp today</span><span class="goal-line"><i style="width:${pct}%"></i></span></div>
      <div class="stat"><span class="stat-n" data-count="${due}">${due}</span><span class="stat-l">due</span></div>
    </div>
  </section>

  <a href="#/sprint" class="sprint-card">
    <div class="sprint-top"><span class="mono">Today's sprint · scene ${SCENES.indexOf(scene) + 1}/${SCENES.length}</span><span class="mono">~${mins} min</span></div>
    <p class="sprint-situation">${esc(scene.situation)}</p>
    <div class="caption">“${esc(scene.say.en)}”<span class="caret" aria-hidden="true"></span></div>
    <ol class="sprint-steps">
      <li class="${warm ? '' : 'off'}"><b class="mono">01</b>Warm-up<span>${warm ? plural(warm, 'review') : 'nothing due'}</span></li>
      <li><b class="mono">02</b>The scene<span>${esc(scene.en)}</span></li>
      <li><b class="mono">03</b>Your ear<span>3 lines, no text</span></li>
      <li><b class="mono">04</b>Use it<span>Chat with Joey</span></li>
    </ol>
    <span class="go-btn big">${icon('go')}<span>Start</span></span>
  </a>

  ${state.settings.anatomy !== false && !state.settings.seenLegend ? `<section class="card legend-card" id="legendCard">
    <div class="card-head"><h3>New: see every sentence as frame + slot</h3><button class="icon-btn" data-act="hide-legend" aria-label="Hide">${icon('x')}</button></div>
    ${legendHtml()}
    <p class="hint">Tap any marked word in the app to see what it is and what you could swap in. <a class="link" href="#/library/structures">Sentence frames & slang decoder</a></p>
  </section>` : ''}

  <h2 class="section-title">Keep going</h2>
  <div class="rail">
    <a class="rail-card stage-rail" href="#/placement">
      <span class="eyebrow mono">${lastPl?.report ? 'Your level' : 'Find your level'}</span>
      <h3>${lastPl?.report ? esc(lastPl.report.level) + ' · retake anytime' : 'Placement conversation'}</h3>
      <p>Talk about anything for a few minutes. No corrections, no hints. You get your CEFR level at the end.</p>
      <span class="rail-ic">${icon('target')}</span>
    </a>
    <a class="rail-card" href="#/dialogue/${dlg.id}?mode=spot">
      <span class="eyebrow mono">Spot the moves</span>
      <h3>${esc(dlg.title)}</h3>
      <p>${esc(dlg.en)} · ${dlg.level}</p>
      <span class="rail-ic">${icon('target')}</span>
    </a>
    <a class="rail-card tinted" href="#/move/${fn.id}" style="${hueStyle(fn.hue)}">
      <span class="eyebrow mono">Move of the day</span>
      <h3 class="voice">${fr(move.fr)}</h3>
      <p>${esc(move.en)}</p>
      <span class="rail-ic">${icon('sparkle')}</span>
    </a>
    <a class="rail-card" href="#/coach/prompt/${prompt.id}">
      <span class="eyebrow mono">Speak for 2 minutes</span>
      <h3 class="voice">${fr(prompt.fr)}</h3>
      <p>${esc(prompt.en)}</p>
      <span class="rail-ic">${icon('mic')}</span>
    </a>
    <a class="rail-card" href="#/library/scenes">
      <span class="eyebrow mono">Scenes</span>
      <h3>${scenesDone} / ${SCENES.length} done</h3>
      <p>Intentions, plans, regrets, near misses: the grammar that changes meaning.</p>
      <span class="rail-ic">${icon('dialogue')}</span>
    </a>
  </div>

  <section class="grid-2">
    <div class="card">
      <div class="card-head"><h3>This week</h3><span class="mono muted">${learnedCount()} learning · ${masteredCount()} mastered</span></div>
      <div class="bars">${week.map((d) => `<div class="bar${d.date === today() ? ' now' : ''}"><div class="bar-fill" style="--v:${Math.round((d.xp / max) * 100)}%"></div><span class="mono">${d.label}</span></div>`).join('')}</div>
    </div>
    <div class="card">
      <h3>Library</h3>
      <div class="tiles">
        <a href="#/library" class="tile">${icon('library')}<span>Conversation moves</span></a>
        <a href="#/library/upgrades" class="tile">${icon('sparkle')}<span>Say it better</span></a>
        <a href="#/library/spoken" class="tile">${icon('wave')}<span>Real spoken French</span></a>
        <a href="#/library/words" class="tile">${icon('book')}<span>Vocabulary</span></a>
        <a href="#/library/resources" class="tile">${icon('globe')}<span>Resources</span></a>
        <a href="#/library/notebook" class="tile">${icon('bookmark')}<span>Notebook</span></a>
      </div>
    </div>
  </section>`;
}

// --- Library -------------------------------------------------------------------------

const LIB_TABS = [
  { id: 'scenes', label: 'Scenes' },
  { id: 'structures', label: 'Structures' },
  { id: 'conversations', label: 'Conversations' },
  { id: 'moves', label: 'Moves' },
  { id: 'upgrades', label: 'Say it better' },
  { id: 'spoken', label: 'Spoken French' },
  { id: 'words', label: 'Vocabulary' },
  { id: 'notebook', label: 'Notebook' },
  { id: 'resources', label: 'Resources' },
];

const libTabs = (active) => `<div class="tabs scroll" role="tablist">${LIB_TABS.map((t) => `<a href="#/library/${t.id}" class="tab${t.id === active ? ' active' : ''}" role="tab"${t.id === active ? ' aria-selected="true"' : ''}>${t.label}</a>`).join('')}</div>`;

function renderScenes() {
  return `
  <h1>Library</h1>
  ${libTabs('scenes')}
  <p class="lede">Learn the thought, not just the translation. Each scene starts with something you want to say, then shows the natural French and the near-alternatives that would change the meaning.</p>
  <div class="scene-grid">
    ${SCENES.map((sc, n) => {
      const done = state.scenes?.[sc.id];
      return `<a class="scene-card${done ? ' done' : ''}" href="#/sprint?scene=${sc.id}">
        <span class="mono muted">${String(n + 1).padStart(2, '0')}${done ? ` · ${icon('check')} done` : ''}</span>
        <h3 class="voice">${fr(sc.title)}</h3>
        <p>${esc(sc.en)}</p>
        <div class="caption sm">“${esc(sc.say.en)}”</div>
      </a>`;
    }).join('')}
  </div>`;
}

function renderMoves() {
  const counts = new Map();
  for (const d of DIALOGUES) for (const s of dialogueSpans(d)) counts.set(s.fn, (counts.get(s.fn) || 0) + 1);
  return `
  <h1>Library</h1>
  ${libTabs('moves')}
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
  <a href="#/library" class="back">${icon('back')}Library</a>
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
  <ul class="phrases">${items.map((p) => phraseRow(p)).join('')}</ul>
  ${inDialogues.length ? `<h2 class="section-title">Hear them in a real conversation</h2><div class="list">${inDialogues.map(({ d, n }) => `<a class="list-row" href="#/dialogue/${d.id}?mode=spot&fn=${f.id}"><div><strong>${esc(d.title)}</strong><span>${esc(d.en)} · ${d.level}</span></div><span class="pill" style="${hueStyle(f.hue)}">${n}×</span>${icon('next', 'chev')}</a>`).join('')}</div>` : ''}`;
}

function renderUpgrades() {
  return `
  <h1>Library</h1>
  ${libTabs('upgrades')}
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
  <h1>Library</h1>
  ${libTabs('spoken')}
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
  <h1>Library</h1>
  ${libTabs('words')}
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
  <h1>Library</h1>
  ${libTabs('notebook')}
  <p class="lede">Phrases you've collected: from the coach, from dialogues, or heard in the wild. Everything here can be practised like the rest of the course.</p>
  <form class="card add-form" id="addForm">
    <h3>Add a phrase you heard</h3>
    <div class="form-grid">
      <label>French<input name="fr" required placeholder="e.g. Ça me fait une belle jambe" autocomplete="off"></label>
      <label>Meaning<input name="en" placeholder="e.g. A lot of good that does me" autocomplete="off"></label>
      <label class="span2">Where you heard it (optional)<input name="context" placeholder="The sentence, the show, the person…" autocomplete="off"></label>
    </div>
    <button class="btn primary" type="submit">${icon('plus')}Add to notebook</button>
  </form>
  ${list.length ? `<div class="head-actions"><a class="btn" href="#/practice/go?track=notebook">${icon('practice')}Practise my notebook</a><span class="muted">${plural(list.length, 'phrase')}</span></div>` : ''}
  <ul class="phrases">
    ${list.length ? list.map((n) => `<li class="phrase open" data-id="${esc(n.id)}"><div class="phrase-main"><div class="phrase-text"><div class="phrase-fr">${fr(n.fr)}</div><div class="phrase-en">${esc(n.en)}</div></div><div class="phrase-tools">${n.fn ? fnChip(n.fn, { small: true }) : ''}${playBtn(n.fr)}<button class="icon-btn" data-act="remove" aria-label="Remove">${icon('trash')}</button></div></div>${n.context || n.source ? `<div class="phrase-more"><p class="note">${n.context ? fr(n.context) : ''}${n.source ? ` <span class="muted">· ${esc(n.source)}</span>` : ''}</p></div>` : ''}</li>`).join('') : '<p class="empty">Nothing yet. Save phrases from the coach and dialogues with the bookmark button, or add one above.</p>'}
  </ul>`;
}

function bindNotebook(root) {
  root.querySelector('#addForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    addToNotebook({ fr: f.get('fr'), en: f.get('en'), context: f.get('context'), source: 'Added by you' });
    route();
    toast('Saved to your notebook.');
  });
  on(root, 'click', '[data-act="remove"]', (el) => {
    removeFromNotebook(el.closest('.phrase').dataset.id);
    route();
  });
}

function renderResources() {
  return `
  <h1>Library</h1>
  ${libTabs('resources')}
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
  <h1>Settings</h1>
  <a class="card acct-link" href="#/account">${icon('user')}<span><strong>${account.user ? esc(account.user.email) : 'Create an account'}</strong><small>${account.user ? 'Your plan, sync and vocabulary' : 'Save your progress, sync devices and unlock the AI coach free for a few days'}</small></span>${icon('next')}</a>
  <form class="card settings" id="settings">
    <label>Your level
      <select name="level">${['A2', 'B1', 'B2', 'C1'].map((l) => `<option${s.level === l ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <small>The coach pitches its French at this level.</small>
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
    </label>
    <label>Sentence anatomy
      <select name="anatomy"><option value="on"${s.anatomy !== false ? ' selected' : ''}>On: highlight frames, slots, slang and verb forms</option><option value="off"${s.anatomy === false ? ' selected' : ''}>Off: plain text</option></select>
      <small>Marks French everywhere in the app so you see each sentence as a frame plus a slot. <a class="link" href="#/library/structures">How to read them</a></small>
    </label>
    <label>Coach access code
      <input name="accessCode" type="password" value="${esc(s.accessCode)}" autocomplete="off">
      <small>Only needed if the Worker has an ACCESS_CODE set.</small>
    </label>
    <div class="row-actions"><button type="button" class="btn" data-act="test-voice">${icon('play')}Test voice</button><button type="button" class="btn" data-act="tour">${icon('help')}Replay the tour</button></div>
  </form>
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
  </section>`;
}

function bindSettings(root) {
  const form = root.querySelector('#settings');
  form.addEventListener('change', () => {
    const f = new FormData(form);
    Object.assign(state.settings, { level: f.get('level'), goal: Number(f.get('goal')), voice: f.get('voice'), rate: Number(f.get('rate')), accessCode: String(f.get('accessCode')).trim(), anatomy: f.get('anatomy') !== 'off', theme: f.get('theme') || 'auto' });
    touchSettings();
    applyTheme();
    save();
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
  const { parts, query } = parse();
  const [a, b] = parts;
  let html;
  let active = '';
  let bind = null;
  let opts = {};

  if (!a) [active, html] = ['today', renderToday()];
  else if (a === 'library') {
    const tab = b || 'scenes';
    active = tab === 'notebook' ? 'notebook' : tab === 'resources' ? 'resources' : 'library';
    if (tab === 'scenes') html = renderScenes();
    else if (tab === 'moves') [html, bind] = [renderMoves(), bindMoves];
    else if (tab === 'upgrades') html = renderUpgrades();
    else if (tab === 'spoken') html = renderSpoken();
    else if (tab === 'words') html = renderWords();
    else if (tab === 'structures') html = `<h1>Library</h1>${libTabs('structures')}${structuresHtml()}`;
    else if (tab === 'conversations') [html, bind] = [`<h1>Library</h1>${libTabs('conversations')}${conversationsHtml()}`, bindConversations];
    else if (tab === 'notebook') [html, bind] = [renderNotebook(), bindNotebook];
    else if (tab === 'resources') html = renderResources();
    else html = notFound();
  } else if (a === 'move') [active, html, bind] = ['library', renderMove(b), bindPhrases];
  else if (a === 'words') [active, html, bind] = ['library', renderWordSet(b), bindPhrases];
  else if (a === 'dialogues') ({ html, bind } = renderDialogues()), (active = 'dialogues');
  else if (a === 'dialogue') ({ html, bind } = renderDialogue(b, query)), (active = 'dialogues');
  else if (a === 'sprint') ({ html, bind } = renderSprint(query)), (opts = { bare: true });
  else if (a === 'practice' && b === 'go') ({ html, bind } = renderSession(query)), (opts = { bare: true });
  else if (a === 'practice') ({ html, bind } = renderPractice()), (active = 'practice');
  else if (a === 'coach') {
    active = 'coach';
    if (!b) ({ html, bind } = renderCoach());
    else if (b === 'chat') ({ html, bind } = renderChat(parts[2]));
    else if (b === 'say') ({ html, bind } = renderSay());
    else if (b === 'spot') ({ html, bind } = renderSpot());
    else if (b === 'prompts') ({ html, bind } = renderPrompts());
    else if (b === 'prompt') ({ html, bind } = renderPrompt(parts[2]));
    else html = notFound();
  } else if (a === 'conversation') ({ html, bind } = renderConversation(b)), (active = 'library');
  else if (a === 'placement') ({ html, bind } = renderPlacement(b)), (active = 'coach');
  else if (a === 'account') ({ html, bind } = renderAccount()), (active = 'account');
  else if (a === 'settings') [active, html, bind] = ['settings', renderSettings(), bindSettings];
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
    main.querySelectorAll('[data-count]').forEach((el) => countUp(el, Number(el.dataset.count)));
  };
  if (firstRender) {
    firstRender = false;
    swap();
  } else transition(swap);
}
let firstRender = true;

const TITLES = { conversation: 'Conversation', placement: 'Placement', sprint: 'Sprint', library: 'Library', move: 'Moves', words: 'Vocabulary', dialogues: 'Dialogues', dialogue: 'Dialogue', practice: 'Practice', coach: 'Coach', settings: 'Settings', account: 'Account' };
const titleFor = (a) => (a && TITLES[a] ? `${TITLES[a]} · Parlons` : 'Parlons: French conversation');

// Light / Dark / Auto. Auto leaves data-theme unset so the CSS follows the device.
function applyTheme() {
  const t = state.settings.theme;
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t;
  else delete root.dataset.theme;
  // Browser chrome (address bar, status bar) follows the chosen theme too.
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute('media');
    m.content = dark ? '#0b0c10' : '#f2f0ea';
  });
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

window.addEventListener('hashchange', route);
bindAnatomyPopover();
on(document, 'click', '[data-act="tour"]', () => startOnboarding());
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
  const s = document.querySelector('.topbar .streak');
  if (s) s.innerHTML = `${icon('flame')}${streak()}`;
});
route();

// Offline indicator, connection tracking and the learner's account (sync starts once signed in).
startConnectivity();
mountNetIndicator();
loadAccount();

// An AI request was refused for an account reason: say why, and what to do.
const GATES = {
  login: ['Create a free account to use the AI coach', 'The AI coach is free to try for a few days once you have an account. It takes a minute, and your progress is saved.', '<a class="btn primary" href="#/account" data-close>Create account</a>'],
  'trial-ended': ['Your free AI trial has ended', 'The AI coach is paused. Lessons, reviews, dialogues and all your progress keep working and stay free. Paid plans are coming soon.', '<button class="btn" data-close>Got it</button>'],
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


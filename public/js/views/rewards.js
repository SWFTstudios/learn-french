// Rewards: your XP balance and what it buys (see ../rewards.js).

import { state, save, streak, touchSettings } from '../store.js';
import { CATALOG, MAX_FREEZES, balance, earned, spent, freezesLeft, whyNot, buy, owns, chatTheme, history } from '../rewards.js';
import { esc, on, icon, toast, sheet } from '../ui.js';
import { COLORWAYS, activeColorway, previewStyle, unlockedCount } from '../colorways.js';
import { starsLeft, tiersEarned, metrics } from '../badges.js';
import { nudgeLine } from './badges.js';
import { isDark } from '../appearance.js';

const CW_NAMES = Object.fromEntries(COLORWAYS.map((c) => [c.id, c.name]));

const SWATCH = { blue: '#3f4fe8', green: '#0f6b4b', violet: '#6a3df0', sunset: '#e8663d' };

function itemHtml(item) {
  const why = whyNot(state, item);
  const owned = item.kind === 'theme' && owns(state, item.id);
  const using = owned && chatTheme(state) === item.theme;
  return `<div class="rw-item">
    ${item.kind === 'theme' ? `<span class="rw-swatch" style="background:${SWATCH[item.theme]}" aria-hidden="true"></span>` : `<span class="rw-swatch rw-ice" aria-hidden="true">${icon('flame')}</span>`}
    <span class="rw-text"><strong>${esc(item.name)}</strong><small>${esc(item.blurb)}</small></span>
    ${
      owned
        ? `<button type="button" class="btn sm" data-use="${item.theme}"${using ? ' disabled' : ''}>${using ? 'In use' : 'Use'}</button>`
        : `<button type="button" class="btn sm ${why ? '' : 'go'}" data-buy="${item.id}"${why ? ' disabled' : ''}>${why ? esc(why) : `${item.cost} XP`}</button>`
    }
  </div>`;
}

const when = (t) => (t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');

function historyHtml() {
  const rows = history(state, CW_NAMES);
  if (!rows.length) return '';
  return `<h2 class="section-title">Your rewards</h2>
    <div class="card rw-card">${rows
      .map((r) => `<div class="rw-item rw-row"><span class="rw-text"><strong>${esc(r.name)}</strong><small>${when(r.at)}${r.usedOn ? ` · used to save ${esc(r.usedOn)}` : r.id.startsWith('fz.') ? ' · ready' : ''}</small></span><span class="rw-cost">${r.cost ? `−${r.cost} XP` : ''}${r.stars ? `${r.cost ? ' · ' : ''}−✦ ${r.stars}` : ''}</span></div>`)
      .join('')}</div>`;
}

// Ask first: what it costs and what's left, then the receipt.
function confirmSheet(item, onBought) {
  const before = balance(state);
  sheet(
    `<section class="rw-sheet" aria-labelledby="rwTitle">
      <p class="eyebrow">Spend XP</p>
      <h2 id="rwTitle">${esc(item.name)}</h2>
      <p>${esc(item.blurb)}</p>
      <dl class="rw-math">
        <div><dt>Your balance</dt><dd>${before} XP</dd></div>
        <div><dt>Cost</dt><dd>−${item.cost} XP</dd></div>
        <div class="rw-after"><dt>Left after</dt><dd>${before - item.cost} XP</dd></div>
      </dl>
      <div class="row-actions"><button type="button" class="btn primary" data-confirm>Spend ${item.cost} XP</button><button type="button" class="btn" data-close>Not now</button></div>
    </section>`,
    {
      onMount: (el, close) =>
        el.querySelector('[data-confirm]').addEventListener('click', () => {
          const id = buy(state, item.id);
          if (!id) {
            toast('Not enough XP yet.');
            return close();
          }
          if (item.kind === 'theme') {
            state.settings.chatTheme = item.theme;
            touchSettings();
          }
          save();
          onBought();
          el.querySelector('.rw-sheet').innerHTML = `<p class="eyebrow">Done</p>
            <h2>${icon('check')} ${item.kind === 'freeze' ? 'Streak freeze ready' : `${esc(item.name)} unlocked`}</h2>
            <p>${item.kind === 'freeze' ? 'It will cover a missed day automatically, only if that saves your streak.' : 'It’s on now. Your next messages use it.'}</p>
            <p class="muted">${balance(state)} XP left.</p>
            <div class="row-actions"><button type="button" class="btn primary" data-close>Done</button></div>`;
        }),
    },
  );
}

export function renderRewards() {
  const html = `
  <a href="#/account" class="back">${icon('back')}You</a>
  <header class="page-head">
    <p class="eyebrow">Rewards</p>
    <h1><span id="rwBal">${balance(state)}</span> XP to spend</h1>
    <p class="lede">Every XP you earn can be spent here. Your total never goes down: ${earned(state)} earned, ${spent(state)} spent.</p>
  </header>
  <div id="rwList"></div>`;
  const bind = (root) => {
    const draw = () => {
      root.querySelector('#rwBal').textContent = balance(state);
      const week = metrics(state).week;
      const cw = activeColorway(state);
      const nudge = nudgeLine();
      root.querySelector('#rwList').innerHTML = `
        <div class="rw-summary">
          <a href="#/badges"><b>${tiersEarned(state)}</b><span>badges earned</span></a>
          <a href="#/badges"><b class="stars">${starsLeft(state)}</b><span>stars to spend</span></a>
          <a href="#/badges"><b>${week.filter((c) => c.done).length}/3</b><span>challenges this week</span></a>
        </div>
        <div class="glass group">
          <a href="#/colorways" class="group-row"><span class="rw-swatch" style="${previewStyle(cw, isDark())}" aria-hidden="true"></span><span class="rw-row-text">Colorways<br><small class="muted">${esc(cw.name)} · ${unlockedCount(state)} of ${COLORWAYS.length} yours</small></span>${icon('next', 'chev')}</a>
          <a href="#/badges" class="group-row"><span class="rw-swatch rw-badge" aria-hidden="true">${icon('trophy')}</span><span class="rw-row-text">Badges and challenges<br><small class="muted">${esc(nudge || 'Start practising to earn your first')}</small></span>${icon('next', 'chev')}</a>
        </div>
        <h2 class="section-title">Protect your streak</h2>
        <div class="card rw-card">
          <p class="muted">You have <strong>${freezesLeft(state)}</strong> of ${MAX_FREEZES} freezes${streak() ? ` and a ${streak()}-day streak` : ''}.</p>
          ${CATALOG.filter((i) => i.kind === 'freeze').map(itemHtml).join('')}
        </div>
        <h2 class="section-title">Make it yours</h2>
        <div class="card rw-card">
          <div class="rw-item"><span class="rw-swatch" style="background:${SWATCH.blue}" aria-hidden="true"></span><span class="rw-text"><strong>Klein</strong><small>Free</small></span><button type="button" class="btn sm" data-use="blue"${chatTheme(state) === 'blue' ? ' disabled' : ''}>${chatTheme(state) === 'blue' ? 'In use' : 'Use'}</button></div>
          <div class="rw-item"><span class="rw-swatch" style="background:${SWATCH.green}" aria-hidden="true"></span><span class="rw-text"><strong>Menthe</strong><small>Free</small></span><button type="button" class="btn sm" data-use="green"${chatTheme(state) === 'green' ? ' disabled' : ''}>${chatTheme(state) === 'green' ? 'In use' : 'Use'}</button></div>
          ${CATALOG.filter((i) => i.kind === 'theme').map(itemHtml).join('')}
        </div>
        ${historyHtml()}
        <p class="muted rw-foot">Earn XP by chatting, practising and finishing scenes. Earn stars (✦) with badges and weekly challenges. Rewards are kept with your progress and sync across your devices.</p>`;
    };
    draw();
    on(root, 'click', '[data-buy]', (el) => {
      const item = CATALOG.find((i) => i.id === el.dataset.buy);
      if (!item) return;
      if (whyNot(state, item)) return toast(whyNot(state, item));
      confirmSheet(item, draw);
    });
    on(root, 'click', '[data-use]', (el) => {
      state.settings.chatTheme = el.dataset.use;
      touchSettings();
      save();
      draw();
    });
  };
  return { html, bind };
}

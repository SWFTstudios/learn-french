// Rewards: your XP balance and what it buys (see ../rewards.js).

import { state, save, streak, touchSettings } from '../store.js';
import { CATALOG, MAX_FREEZES, balance, earned, spent, freezesLeft, whyNot, buy, owns, chatTheme } from '../rewards.js';
import { esc, on, icon, toast } from '../ui.js';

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
      root.querySelector('#rwList').innerHTML = `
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
        <p class="muted rw-foot">Earn XP by chatting, practising and finishing scenes. Rewards are kept with your progress and sync across your devices.</p>`;
    };
    draw();
    on(root, 'click', '[data-buy]', (el) => {
      const id = buy(state, el.dataset.buy);
      if (!id) return toast('Not enough XP yet.');
      const item = CATALOG.find((i) => i.id === el.dataset.buy);
      if (item.kind === 'theme') {
        state.settings.chatTheme = item.theme;
        touchSettings();
      }
      save();
      toast(item.kind === 'freeze' ? 'Streak freeze ready.' : `${item.name} unlocked.`);
      draw();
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

// Colorways: pick the lava-lamp background, buy new ones with XP or stars, or see how to earn one.

import { state, save, touchSettings } from '../store.js';
import { COLORWAYS, RARITIES, rarityName, unlocked, whyNotColorway, buyColorway, activeColorway, previewStyle, unlockLabel, unlockedCount, familyOf } from '../colorways.js';
import { BADGE_BY_ID, badgeList, goalText, starsLeft, TIERS } from '../badges.js';
import { balance } from '../rewards.js';
import { applyTheme } from '../appearance.js';
import { esc, on, icon, toast, sheet } from '../ui.js';

const badgeLabel = (id, tier) => {
  const b = BADGE_BY_ID.get(id);
  return b ? goalText(b, b.goals[tier]) : 'Earn it';
};
const label = (c) => unlockLabel(c, badgeLabel);
const rank = (c) => RARITIES.findIndex((r) => r.id === c.rarity);

function tileHtml(c) {
  const mine = unlocked(state, c);
  const on = activeColorway(state).id === c.id;
  const how = mine ? (on ? 'In use' : 'Yours') : label(c);
  const lockIcon = mine ? '' : icon(c.unlock.badge ? 'trophy' : 'lock');
  return `<button type="button" class="cw-tile r-${c.rarity}${on ? ' on' : ''}${mine ? '' : ' locked'}" data-cw="${c.id}" aria-label="${esc(c.name)}, ${esc(rarityName(c))}: ${esc(how)}">
    <span class="cw-swatch" aria-hidden="true"><span style="${previewStyle(c, false)}"></span><span style="${previewStyle(c, true)}"></span></span>
    ${on ? `<span class="cw-on" aria-hidden="true">${icon('check')}</span>` : ''}
    <span class="rarity r-${c.rarity}">${esc(rarityName(c))}</span>
    <strong>${esc(c.name)}</strong>
    <small>${lockIcon}${esc(how)}</small>
  </button>`;
}

// How far you are towards an earned colorway, e.g. "4 of 7 days in a row".
function earnLine(c) {
  const b = badgeList(state).find((x) => x.id === c.unlock.badge);
  if (!b) return '';
  const goal = b.goals[c.unlock.tier];
  return `<p class="muted">Reach <strong>${esc(TIERS[c.unlock.tier])}</strong> in the ${esc(b.name)} badge (${esc(b.what.toLowerCase())}: ${esc(goalText(b, goal))}). You’re at ${esc(b.show ? b.show(b.have) : b.have.toLocaleString('en-US'))}.</p>`;
}

function openColorway(c, redraw) {
  const paint = (el, close) => {
    const mine = unlocked(state, c);
    const on = activeColorway(state).id === c.id;
    const why = whyNotColorway(state, c);
    const u = c.unlock;
    const price = u.xp ? `${u.xp} XP` : u.stars ? `✦ ${u.stars}` : '';
    el.querySelector('.cw-body').innerHTML = `
      <p class="eyebrow"><span class="rarity r-${c.rarity}">${esc(rarityName(c))}</span> · ${mine ? 'Yours' : u.badge ? 'Earned, never bought' : `Costs ${price}`}</p>
      <h2 id="cwTitle">${esc(c.name)}</h2>
      <div class="cw-big" aria-hidden="true"><span style="${previewStyle(c, false)}">Light</span><span style="${previewStyle(c, true)}">Dark</span></div>
      <p>${esc(c.vibe)}</p>
      ${familyOf(c) ? `<p class="muted cw-family"><strong>${esc(familyOf(c).name)}.</strong> ${esc(familyOf(c).blurb)}</p>` : ''}
      ${
        mine
          ? `<div class="row-actions"><button type="button" class="btn primary" data-use${on ? ' disabled' : ''}>${on ? 'In use' : 'Use this colorway'}</button></div>`
          : u.badge
            ? `${earnLine(c)}<div class="row-actions"><a class="btn" href="#/badges">See your badges</a></div>`
            : `<p class="muted">You have ${u.stars ? `✦ ${starsLeft(state)}` : `${balance(state)} XP`} to spend.${u.opens ? ` Opens once you’ve earned ${u.opens.toLocaleString('en-US')} XP in total.` : ''}</p>
               <div class="row-actions"><button type="button" class="btn ${why ? '' : 'go'}" data-buy${why ? ' disabled' : ''}>${why ? esc(why) : `Unlock for ${price}`}</button></div>`
      }`;
    el.querySelector('[data-use]')?.addEventListener('click', () => {
      state.settings.colorway = c.id;
      touchSettings();
      save();
      applyTheme();
      redraw();
      close();
      toast(`${c.name} is on.`);
    });
    el.querySelector('[data-buy]')?.addEventListener('click', () => {
      if (!buyColorway(state, c.id)) return toast(whyNotColorway(state, c) || 'Not yet.');
      state.settings.colorway = c.id;
      touchSettings();
      save();
      applyTheme();
      redraw();
      paint(el, close);
      toast(`${c.name} unlocked.`);
    });
  };
  sheet(`<section class="cw-sheet" aria-labelledby="cwTitle"><div class="cw-body"></div></section>`, { onMount: paint });
}

export function renderColorways() {
  const html = `
  <a href="#/rewards" class="back">${icon('back')}Rewards</a>
  <header class="page-head">
    <p class="eyebrow">Colorways</p>
    <h1>Your background</h1>
    <p class="lede">Colour that drifts behind every page, in light and dark. <span id="cwCount"></span></p>
  </header>
  <div id="cwList"></div>`;
  const bind = (root) => {
    const draw = () => {
      root.querySelector('#cwCount').textContent = `${unlockedCount(state)} of ${COLORWAYS.length} are yours.`;
      const groups = [
        ['Yours', COLORWAYS.filter((c) => unlocked(state, c))],
        [`Unlock with XP · ${balance(state)} XP`, COLORWAYS.filter((c) => c.unlock.xp && !unlocked(state, c))],
        [`Unlock with stars · ✦ ${starsLeft(state)}`, COLORWAYS.filter((c) => c.unlock.stars && !unlocked(state, c))],
        ['Earn them', COLORWAYS.filter((c) => c.unlock.badge && !unlocked(state, c))],
      ]
        .map(([t, list]) => [t, [...list].sort((a, b) => rank(a) - rank(b))])
        .filter(([, list]) => list.length);
      root.querySelector('#cwList').innerHTML =
        groups.map(([title, list]) => `<h2 class="section-title">${esc(title)}</h2><div class="cw-grid">${list.map(tileHtml).join('')}</div>`).join('') +
        `<p class="muted rw-foot">Stars (✦) come from badges and weekly challenges. ${state.settings.lava === false ? 'The background is still: turn motion on in <a class="link" href="#/settings">Settings</a>.' : 'Turn the motion off any time in <a class="link" href="#/settings">Settings</a>.'}</p>`;
    };
    draw();
    on(root, 'click', '[data-cw]', (el) => {
      const c = COLORWAYS.find((x) => x.id === el.dataset.cw);
      if (c) openColorway(c, draw);
    });
  };
  return { html, bind };
}

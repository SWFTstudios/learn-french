// Badges: this week's challenges, every badge with its tiers, and the pop-up when you earn one.

import { state, save, onChange } from '../store.js';
import { REALMS, TIERS, TIER_STARS, CHALLENGE_LEVEL, badgeList, metrics, starsLeft, starsEarned, tiersEarned, newTiers, markSeen, goalText, almostThere } from '../badges.js';
import { COLORWAYS } from '../colorways.js';
import { esc, on, icon, sheet } from '../ui.js';
import { lettersIn } from '../anim.js';

const fmt = (b, n) => (b.show ? b.show(n) : n.toLocaleString('en-US'));
export const medal = (b, tier, { pct = 100, size = '' } = {}) =>
  `<span class="medal ${tier >= 0 ? `t${tier}` : 'none'}${size ? ` ${size}` : ''}" style="--p:${tier >= 0 && pct >= 100 ? 100 : pct}" aria-hidden="true">${icon(b.icon)}</span>`;

const daysLeft = (end) => Math.max(0, Math.round((Date.parse(`${end}T23:59:59`) - Date.now()) / 86_400_000));

export function challengesHtml(list, ends) {
  const left = daysLeft(ends);
  return `<div class="ch-list">${list
    .map(
      (c) => `<div class="ch-item${c.done ? ' done' : ''}">
        <span class="ch-dot">${icon(c.done ? 'check' : 'star')}</span>
        <span><small>${esc(CHALLENGE_LEVEL[c.level])}</small><strong>${esc(c.text)}</strong></span>
        <span class="stars">${c.stars}</span>
        <span class="ch-bar" role="img" aria-label="${c.have} of ${c.goal}"><i style="width:${Math.round((c.have / c.goal) * 100)}%"></i></span>
      </div>`,
    )
    .join('')}</div>
    <p class="hint">${left ? `New challenges in ${left === 1 ? '1 day' : `${left} days`}, on Monday.` : 'New challenges on Monday.'}</p>`;
}

function tileHtml(b) {
  const status = b.tier >= 0 ? TIERS[b.tier] : 'Not yet';
  const next = b.maxed ? 'Every tier earned' : `${fmt(b, b.have)} / ${fmt(b, b.next)}`;
  return `<button type="button" class="badge-tile" data-badge="${b.id}" aria-label="${esc(b.name)}, ${esc(status)}: ${esc(next)}">
    ${medal(b, b.tier, { pct: b.maxed ? 100 : b.pct })}
    <span class="tier-name">${esc(status)}</span>
    <strong lang="fr">${esc(b.name)}</strong>
    <small>${esc(b.what)}<br>${esc(next)}</small>
  </button>`;
}

function openBadge(b) {
  sheet(
    `<section aria-labelledby="bdTitle">
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:8px">${medal(b, b.tier, { pct: b.maxed ? 100 : b.pct, size: 'lg' })}
        <div><p class="eyebrow">${esc(b.tier >= 0 ? TIERS[b.tier] : 'Not yet earned')}</p><h2 id="bdTitle" lang="fr" style="margin:0">${esc(b.name)}</h2><p class="muted" style="margin:0">${esc(b.what)}: ${esc(fmt(b, b.have))}</p></div></div>
      <ol class="tier-ladder">${b.goals
        .map((g, i) => {
          const cw = COLORWAYS.find((c) => c.unlock.badge === b.id && c.unlock.tier === i);
          return `<li class="${i <= b.tier ? 'got' : ''}">${medal(b, i <= b.tier ? i : -1)}<span><strong>${esc(TIERS[i])}</strong> · ${esc(goalText(b, g))}${cw ? `<br><em>Unlocks the ${esc(cw.name)} colorway</em>` : ''}</span><span class="stars">${TIER_STARS[i]}</span></li>`;
        })
        .join('')}</ol>
      <div class="row-actions"><button type="button" class="btn primary" data-close>Got it</button></div>
    </section>`,
  );
}

export function renderBadges() {
  const m = metrics(state);
  const list = badgeList(state);
  const html = `
  <a href="#/rewards" class="back">${icon('back')}Rewards</a>
  <header class="page-head">
    <p class="eyebrow">Badges</p>
    <h1>${tiersEarned(state)} earned</h1>
    <p class="lede">Every badge counts something you did. Each tier earns stars (✦) to unlock rare colorways. You have <span class="stars">${starsLeft(state)}</span> to spend, ${starsEarned(state)} earned in all.</p>
  </header>
  <h2 class="section-title">This week’s challenges</h2>
  ${challengesHtml(m.week, m.weekEnds)}
  ${REALMS.map(
    (r) => `<div class="realm-head"><h2 class="section-title">${esc(r.name)}</h2><span class="muted">${esc(r.blurb)}</span></div>
    <div class="badge-grid">${list.filter((b) => b.realm === r.id).map(tileHtml).join('')}</div>`,
  ).join('')}`;
  const bind = (root) => {
    on(root, 'click', '[data-badge]', (el) => {
      const b = badgeList(state).find((x) => x.id === el.dataset.badge);
      if (b) openBadge(b);
    });
    if (newTiers(state).length) {
      markSeen(state); // you're looking at them now
      save();
    }
  };
  return { html, bind };
}

// A short line for Today and Rewards: "Flamme: 2 days to Silver".
export function nudgeLine() {
  const b = almostThere(state, 1)[0];
  if (!b) return '';
  return `${b.name}: ${fmt(b, b.have)} of ${fmt(b, b.next)} for ${TIERS[b.tier + 1]}`;
}

// --- The pop-up when you earn something ----------------------------------------------------

const queue = [];
let showing = false;

function pop({ title, sub, medalHtml }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'badge-pop';
  el.setAttribute('role', 'status');
  el.innerHTML = `${medalHtml}<span><span class="eyebrow">New badge</span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>${Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return `<i class="spark" style="--dx:${Math.round(Math.cos(a) * 46)}px;--dy:${Math.round(Math.sin(a) * 46)}px"></i>`;
  }).join('')}`;
  const done = () => {
    el.classList.remove('show');
    setTimeout(() => {
      el.remove();
      showing = false;
      next();
    }, 450);
  };
  el.addEventListener('click', () => {
    location.hash = '#/badges';
    done();
  });
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
  lettersIn(el.querySelector('strong'));
  setTimeout(done, 4800);
}

function next() {
  if (showing || !queue.length) return;
  showing = true;
  pop(queue.shift());
}

function celebrate(found) {
  const first = !Object.keys(state.badgeSeen || {}).length;
  const unlockedCw = found.map(({ badge, tier }) => COLORWAYS.find((c) => c.unlock.badge === badge.id && c.unlock.tier === tier)).filter(Boolean);
  const stars = found.reduce((t, f) => t + f.stars, 0);
  if (found.length > 2) {
    // Lots at once (the first time you open this version, or after a sync): one summary.
    const best = [...found].sort((a, b) => b.tier - a.tier)[0];
    queue.push({
      title: first ? `You’ve already earned ${found.length} badge tiers` : `${found.length} new badge tiers`,
      sub: `+${stars} ✦${unlockedCw.length ? ` · ${unlockedCw.length === 1 ? `${unlockedCw[0].name} colorway` : `${unlockedCw.length} colorways`} unlocked` : ''}. Tap to see them.`,
      medalHtml: medal(best.badge, best.tier),
    });
  } else {
    for (const f of found) {
      const cw = COLORWAYS.find((c) => c.unlock.badge === f.badge.id && c.unlock.tier === f.tier);
      queue.push({
        title: `${f.badge.name} · ${TIERS[f.tier]}`,
        sub: `${f.badge.what}: ${goalText(f.badge, f.badge.goals[f.tier])}. +${f.stars} ✦${cw ? ` · ${cw.name} colorway unlocked` : ''}`,
        medalHtml: medal(f.badge, f.tier),
      });
    }
  }
  next();
}

// After progress is saved, check for newly earned tiers (debounced: saves come in bursts).
export function watchBadges() {
  let timer = null;
  const check = () => {
    const found = newTiers(state);
    if (!found.length) return;
    celebrate(found);
    markSeen(state);
    save();
  };
  onChange(() => {
    clearTimeout(timer);
    timer = setTimeout(check, 900);
  });
  setTimeout(check, 1500);
}

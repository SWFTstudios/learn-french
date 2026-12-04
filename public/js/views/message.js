// One conversation message, and the learning tools around it, shared by chats with friends and
// chats with AI partners so both look and behave the same: phrases from the course and the
// conversation moves you use are highlighted (tap one for what it is), the coach's tip opens in the
// bubble, and a strip under the header collects what you have practised.

import { state, save, addToNotebook, touchSettings } from '../store.js';
import { tokenize } from '../vocab.js';
import { newCard } from '../srs.js';
import { findSpans, highlightHtml } from '../highlight.js';
import { FN_BY_ID } from '../data/functions.js';
import { personAvatar } from '../profile.js';
import { timeLabel } from '../chat-ui.js';
import { isPerfect, KIND_LABEL } from '../tips.js';
import { applyWordColors } from '../appearance.js';
import { hasTip, bubbleTint, bubbleTone, tipButtonHtml, tipPanelHtml, editedChipHtml, editFormHtml } from './tip-panel.js';
import { esc, fr, on, icon, hueStyle, toast, sheet, plural, playBtn } from '../ui.js';
import { wordShareHtml } from './social-feed.js';

const avatar = (who, cls = '') => personAvatar(typeof who === 'string' ? { name: who } : who, cls);

// XP for a message, as a small round badge that sits beside your bubble (tap it for why).
export const xpChip = (m) => {
  if (m.xp == null) return '';
  const why = esc((m.xpWhy || []).join(' · '));
  return `<span class="xp-chip${m.xp ? '' : ' zero'}" role="button" tabindex="0" aria-label="${m.xp ? `${m.xp} xp` : 'No xp'}${why ? `: ${why}` : ''}" title="${why}"><b>${m.xp ? `+${m.xp}` : '0'}</b><i>xp</i><span class="xp-why">${why}</span></span>`;
};

// What you're learning in this conversation, worked out from the messages so far.
export function learningSummary(messages, vocab = state.vocab || {}) {
  const texts = messages.filter((m) => m.kind === 'text');
  const mine = texts.filter((m) => m.mine);
  const xp = mine.reduce((n, m) => n + (Number(m.coach?.xp) || 0), 0);
  const moves = [...new Set(mine.flatMap((m) => (m.coach?.moves || []).map((x) => x.fn)))].filter((f) => FN_BY_ID.has(f));
  const phrases = new Map();
  for (const m of texts) {
    for (const s of findSpans(m.text, m.coach?.moves)) {
      if (s.kind === 'move' || !s.id) continue;
      const p = phrases.get(s.id) || { id: s.id, fr: s.fr, en: s.en, fn: s.fn, learning: s.learning, from: s.kind, byMe: 0, byThem: 0 };
      if (m.mine) p.byMe += 1;
      else p.byThem += 1;
      phrases.set(s.id, p);
    }
  }
  const stamped = mine.filter((m) => m.at); // messages saved before times were kept have none
  const firstMine = stamped.length ? Math.min(...stamped.map((m) => m.at)) : Infinity;
  const words = [...new Set(mine.flatMap((m) => tokenize(m.text)))];
  const newWords = words.filter((w) => Object.prototype.hasOwnProperty.call(vocab, w) && Number(vocab[w]?.[2]) >= firstMine - 2000);
  return { xp, moves, phrases: [...phrases.values()], words: words.length, newWords, edits: editsSummary(mine) };
}

// How many fixes the coach has suggested on your messages in this chat, by kind, and how many of
// your messages you then rewrote to 100%. A rewritten message counts the fixes its first version had.
export function editsSummary(mine) {
  const byKind = {};
  let total = 0;
  let rewritten = 0;
  for (const m of mine) {
    const issues = m.coach?.was?.issues?.length ? m.coach.was.issues : m.coach?.feedback?.issues || [];
    for (const i of issues) {
      byKind[i.kind || 'grammar'] = (byKind[i.kind || 'grammar'] || 0) + 1;
      total += 1;
    }
    if (m.edited && isPerfect(m.coach?.feedback?.pct)) rewritten += 1;
  }
  const kinds = Object.entries(byKind)
    .sort((a, b) => b[1] - a[1])
    .map(([kind, n]) => ({ kind, n, label: KIND_LABEL[kind] || 'Grammar' }));
  return { total, kinds, rewritten };
}

// The colour key: one line under the header, and the number of edits in this chat (tap for the full key).
const KEY = [
  ['phrase', 'Learning', 'A phrase from your course or notebook'],
  ['casual', 'Casual', 'Slang or texting French. Fine in a chat'],
  ['verb', 'Verb ending', 'Who and when live in the ending'],
  ['agree', 'Agreement', 'Matches a feminine or plural word'],
  ['fix', 'To fix', 'Tap the message’s i to see the fix'],
];
export function colorKeyHtml(edits) {
  const n = edits?.total || 0;
  return `<div class="wc-key">
    <button type="button" class="wc-legend" data-act="color-key" aria-label="Color key">${KEY.map(([k, name]) => `<span class="wc-item"><i class="wc-dot wc-${k}" aria-hidden="true"></i>${name}</span>`).join('')}</button>
    <button type="button" class="wc-edits${n ? '' : ' none'}" data-act="color-key" aria-label="${n} ${n === 1 ? 'edit' : 'edits'} in this chat. Open the color key">${icon('pen')}<span>${plural(n, 'edit')}</span></button>
  </div>`;
}

const toggle = (name, label, on) => `<label class="wc-toggle"><span>${label}</span><input type="checkbox" data-wc="${name}"${on ? ' checked' : ''}></label>`;

export function colorKeySheetHtml(edits) {
  const s = state.settings;
  const total = edits?.total || 0;
  const bar = edits?.kinds?.length ? `<div class="wc-bar" aria-hidden="true">${edits.kinds.map((k, i) => `<span style="flex:${k.n};opacity:${Math.max(0.35, 1 - i * 0.28)}"></span>`).join('')}</div>` : '';
  return `<section class="wc-sheet">
    <h2>Color key</h2>
    <ul class="wc-rows">
      <li><span class="wc-sample" lang="fr"><mark class="mv hl-course wc-demo">un peu</mark></span><span><strong>${KEY[0][1]}</strong><small>${KEY[0][2]}</small></span></li>
      <li><span class="wc-sample" lang="fr"><span class="an an-slang">t’as</span></span><span><strong>${KEY[1][1]}</strong><small>${KEY[1][2]}</small></span></li>
      <li><span class="wc-sample" lang="fr">fer<span class="an an-end-verb">ais</span></span><span><strong>${KEY[2][1]}</strong><small>${KEY[2][2]}</small></span></li>
      <li><span class="wc-sample" lang="fr">nouv<span class="an an-end-agree">elle</span></span><span><strong>${KEY[3][1]}</strong><small>${KEY[3][2]}</small></span></li>
      <li><span class="wc-sample" lang="fr"><span class="tip-err">chaque 2</span></span><span><strong>${KEY[4][1]}</strong><small>${KEY[4][2]}</small></span></li>
      <li><span class="wc-sample" lang="fr"><span class="tip-err-end">parl<span class="tip-end">e</span><span class="tip-add">s</span></span></span><span><strong>Ending to fix</strong><small>Only these letters change</small></span></li>
    </ul>
    <div class="wc-card">
      <p class="wc-total"><b>${total}</b><span>${total === 1 ? 'edit' : 'edits'} in this chat</span></p>
      ${bar}
      ${edits?.kinds?.length ? `<p class="wc-kinds">${edits.kinds.map((k, i) => `<span><i style="opacity:${Math.max(0.35, 1 - i * 0.28)}"></i>${esc(k.label)} ${k.n}</span>`).join('')}</p>` : '<p class="muted">No fixes yet in this chat.</p>'}
      ${edits?.rewritten ? `<p class="wc-rewritten">${plural(edits.rewritten, 'message')} rewritten to 100%</p>` : ''}
    </div>
    <div class="wc-toggles">
      ${toggle('colorVerbs', 'Show verb endings', s.colorVerbs !== false)}
      ${toggle('colorAgree', 'Show agreement', s.colorAgree !== false)}
      ${toggle('colorCasual', 'Show casual French', s.colorCasual !== false)}
    </div>
  </section>`;
}


export function learningHtml(sum, open) {
  return colorKeyHtml(sum.edits) + learnStripHtml(sum, open);
}

function learnStripHtml(sum, open) {
  const bits = [`<b>+${sum.xp}</b> xp`, plural(sum.moves.length, 'move'), plural(sum.phrases.length, 'phrase'), plural(sum.newWords.length, 'new word')];
  return `<details class="learn-strip"${open ? ' open' : ''}>
    <summary>${icon('sparkle')}<span>${bits.join(' · ')}</span></summary>
    <div class="learn-body">
      ${sum.moves.length ? `<p class="muted">Moves you've used</p><div class="chips">${sum.moves.map((f) => `<a class="chip fn sm" style="${hueStyle(FN_BY_ID.get(f).hue)}" href="#/move/${f}">${esc(FN_BY_ID.get(f).name)}</a>`).join('')}</div>` : ''}
      ${
        sum.phrases.length
          ? `<p class="muted">Phrases from your course in this chat</p><ul class="chunks">${sum.phrases
              .map((p) => {
                const inReviews = p.from === 'notebook' || !!state.cards[p.id];
                const who = [p.byMe ? 'you' : '', p.byThem ? 'them' : ''].filter(Boolean).join(' & ');
                return `<li><div><strong>${fr(p.fr.split(' / ')[0])}</strong><span>${esc(p.en || '')} · used by ${who}</span></div>${playBtn(p.fr.split(' / ')[0])}<button class="btn sm${inReviews ? ' done' : ''}" data-add="${esc(p.id)}"${inReviews ? ' disabled' : ''}>${inReviews ? `${icon('check')}Learning` : `${icon('plus')}Review`}</button></li>`;
              })
              .join('')}</ul>`
          : ''
      }
      ${sum.newWords.length ? `<p class="muted">New words you've used here</p><div class="chips">${sum.newWords.slice(0, 40).map((w) => `<span class="chip sm" lang="fr">${esc(w)}</span>`).join('')}</div>` : ''}
      ${!sum.moves.length && !sum.phrases.length && !sum.newWords.length ? '<p class="muted">As you chat, the phrases and moves you use collect here.</p>' : ''}
    </div>
  </details>`;
}

// One message. `friend`: who you're talking to ({ name, photo? }; in a group just a name, and `by` names the sender).
// `ui`: which tips are open and which message is being rewritten.
export function messageHtml(m, friend, { seen, group = false, ui, avatarHtml = null }) {
  const friendName = friend.name;
  const from = group ? m.by || 'Someone' : friendName;
  const sender = group ? { name: from } : friend; // groups show initials; a friend chat shows their photo
  if (m.kind === 'event') return `<p class="event-msg">${esc(m.text)}</p>`;
  if (m.kind === 'topic') {
    return `<div class="topic-msg"><span class="mono">${m.mine ? 'You' : esc(from)} suggested a topic</span><strong lang="fr">${fr(m.text)}</strong></div>`;
  }
  const by = group && !m.mine ? `<span class="msg-by">${esc(from)}</span>` : '';
  // Like Apple Messages: a one-to-one chat shows no avatars; a group shows who is talking.
  const av = group ? avatarHtml ?? avatar(sender, 'sm') : '';
  if (m.kind === 'words') {
    if (!m.mine) return `<div class="msg a ws-msg" data-id="${esc(m.id)}">${av}<div class="bubble">${by}${wordShareHtml(m, from)}</div></div>`;
    return `<div class="msg b ws-msg" data-id="${esc(m.id)}"><div class="bubble">${wordShareHtml(m, from)}</div></div>${seen ? `<span class="msg-status">${esc(seen)}</span>` : ''}`;
  }

  // A text message. Its bubble carries the language tip: a faint wash, a small "i" and, when opened, the details.
  const open = ui.open.has(m.id);
  const editing = ui.editing?.id === m.id;
  const tip = hasTip(m);
  const tint = bubbleTint(m);
  const cls = `bubble${bubbleTone(m)}${tip && !editing ? ' has-tip' : ''}${open ? ' tip-open' : ''}${editing ? ' editing' : ''}`;
  const style = tint ? ` style="${tint}"` : '';
  const line = `<div class="fr-line inspectable" data-inspect="${esc(m.text)}" tabindex="0">${highlightHtml(m.text, m.coach?.moves, m.coach?.feedback?.issues)}</div>`;
  const inner = editing
    ? `${editFormHtml(m, ui.editing.draft, ui.editing.busy)}${open ? tipPanelHtml(m, { editing: true }) : ''}`
    : `${tip ? tipButtonHtml(m, open) : ''}${line}${open ? tipPanelHtml(m) : ''}`;
  const edited = m.edited ? editedChipHtml(m, open) : '';
  const stamp = m.pending || !m.at ? '' : `<time class="bt" datetime="${new Date(m.at).toISOString()}">${timeLabel(m.at)}</time>`;
  const wide = open || editing ? ' wide' : ''; // an open tip uses the whole row
  if (!m.mine) return `<div class="msg a${wide}" data-id="${esc(m.id)}">${av}<div class="${cls}"${style}${m.en ? ' data-act="en"' : ''}>${by}${inner}${m.en ? `<div class="en-line">${esc(m.en)}</div>` : ''}${stamp}</div>${wide ? '' : playBtn(m.text)}</div>${edited}`;
  const c = m.coach || {};
  const status = m.pending ? '<span class="msg-status">Sending…</span>' : m.coaching ? '<span class="msg-status">Coach is reading…</span>' : seen ? `<span class="msg-status">${esc(seen)}</span>` : '';
  return `<div class="msg b${m.pending ? ' pending' : ''}${wide}" data-id="${esc(m.id)}"><div class="${cls}"${style}>${inner}${stamp}</div>${xpChip({ xp: c.xp, xpWhy: c.why })}</div>${status}${edited}`;
}


// Behaviour for the pieces above, on a conversation's message list `msgs`:
// tap a highlight, add a phrase to reviews, open or close a tip, keep a phrase from a tip.
// `ui.open` is the set of messages whose tip is open; `find(id)` returns a message; `paint()` redraws.
export function bindMessageTools(root, msgs, { ui, find, paint, source }) {
  function addToReviews(id) {
    if (!state.cards[id]) {
      state.cards[id] = newCard(id);
      save();
      toast('Added: it will come up in your next review.');
    }
    paint();
  }
  on(root, 'click', '.xp-chip', (el) => el.classList.toggle('open'));
  on(root, 'click', '[data-act="color-key"]', () => {
    const mine = [...msgs.querySelectorAll('.msg.b[data-id]')].map((el) => find(el.dataset.id)).filter((m) => m?.kind === 'text');
    sheet(colorKeySheetHtml(editsSummary(mine)), {
      onMount: (wrap) =>
        on(wrap, 'change', '[data-wc]', (el) => {
          state.settings[el.dataset.wc] = el.checked;
          touchSettings();
          save();
          applyWordColors();
        }),
    });
  });
  on(root, 'click', '[data-add]', (el) => addToReviews(el.dataset.add));

  on(msgs, 'click', 'mark[data-hl]', (el) => {
    if (window.getSelection()?.toString()) return;
    const f = FN_BY_ID.get(el.dataset.fn);
    const id = el.dataset.id;
    const sp = id ? findSpans(el.closest('[data-inspect]').dataset.inspect).find((s) => s.id === id) : null;
    const inReviews = id && (state.cards[id] || sp?.kind === 'notebook');
    sheet(`<section class="hl-sheet">
      ${f ? `<span class="chip fn sm" style="${hueStyle(f.hue)}">${esc(f.name)}</span>` : ''}
      <h2 lang="fr">${fr(sp?.fr?.split(' / ')[0] || el.textContent)}</h2>
      ${sp?.en ? `<p>${esc(sp.en)}</p>` : ''}
      ${f ? `<p class="muted">${esc(f.what)}</p>` : ''}
      <div class="row-actions">
        ${playBtn(sp?.fr?.split(' / ')[0] || el.textContent)}
        ${id && sp?.kind === 'course' ? `<button class="btn primary" data-hl-add="${esc(id)}"${inReviews ? ' disabled' : ''}>${inReviews ? `${icon('check')}In your reviews` : `${icon('plus')}Add to reviews`}</button>` : ''}
        ${f ? `<a class="btn" href="#/move/${esc(f.id)}" data-close>More like this</a>` : ''}
      </div>
    </section>`, {
      onMount: (s) =>
        s.querySelector('[data-hl-add]')?.addEventListener('click', (b) => {
          addToReviews(id);
          b.currentTarget.disabled = true;
          b.currentTarget.innerHTML = `${icon('check')}In your reviews`;
        }),
    });
  });

  const focusTip = (id) => requestAnimationFrame(() => msgs.querySelector(`[data-tip="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
  const toggleTip = (id, show) => {
    if (show ?? !ui.open.has(id)) ui.open.add(id);
    else ui.open.delete(id);
    paint();
    focusTip(id);
  };
  on(msgs, 'click', '[data-tip]', (el) => {
    if (ui.editing?.id === el.dataset.tip) return; // the panel is part of the rewrite
    toggleTip(el.dataset.tip);
  });
  on(msgs, 'click', '[data-tip-close]', (el) => toggleTip(el.dataset.tipClose, false));
  on(msgs, 'click', '[data-tip-save]', (el) => {
    const [id, what] = el.dataset.tipSave.split(':');
    const m = find(id);
    const text = what === 'upgrade' ? m?.coach?.upgrade?.better : m?.coach?.feedback?.natural;
    if (!text) return;
    addToNotebook({ fr: text, en: '', source: `A language tip in ${source}` });
    el.innerHTML = icon('check');
    el.disabled = true;
    toast('Saved to your notebook.');
  });
}

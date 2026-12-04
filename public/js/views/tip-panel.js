// The language tip on a message in a friend chat, as both people see it:
//
//   · the bubble gets a soft glow in its corner, in a colour from one scale for everyone (gold at 100%,
//     green, blue easing to green, amber, orange, red: the less was right, the hotter), like the cards;
//   · a small "i" in the bubble's top-right corner opens the tip in place: the percentage that
//     was right, each mistake with its fix, the more natural way to say it, an upgrade, and, if
//     the message was rewritten, the original;
//   · the writer can rewrite the message there. It then shows as edited, and the original stays
//     readable for both people.
//
// Pure markup: friends.js decides when each piece is shown and wires the buttons.

import { tipLabel, tipStyle, tipColor, isPerfect, isGold, markText, KIND_LABEL, LANG_LABEL, MAX_EDITS } from '../tips.js';
import { esc, frPlain, icon, playBtn } from '../ui.js';
import { ago } from './social-feed.js';

// Has this message anything to open: a tip on it, or an earlier version?
export const hasTip = (m) => !!(m.kind === 'text' && (m.coach?.feedback || m.edited));

// Its glow: the inline style and the classes ('' while there is no score yet).
export const bubbleTint = (m) => (m.coach?.feedback ? tipStyle(m.coach.feedback.pct) : '');
export const bubbleTone = (m) => {
  const c = m.coach?.feedback && tipColor(m.coach.feedback.pct);
  const pct = m.coach?.feedback?.pct;
  return c ? ` graded tint-${c.name}${isPerfect(pct) ? ' perfect' : ''}${isGold(pct) ? ' gold' : ''}` : '';
};

const label = (m, open) => {
  const fb = m.coach?.feedback;
  const what = !fb ? 'This message was edited' : fb.pct == null ? `Language tip: ${LANG_LABEL[fb.language] || 'not in French'}, not graded` : `Language tip: ${fb.pct}% correct (${tipColor(fb.pct).name})`;
  return `${what}. ${open ? 'Hide' : 'Show'} details`;
};

// The small round "i" in the top-right corner of the bubble.
export function tipButtonHtml(m, open) {
  return `<button type="button" class="tip-btn${open ? ' open' : ''}" data-tip="${esc(m.id)}" aria-expanded="${open ? 'true' : 'false'}" aria-label="${esc(label(m, open))}" title="${esc(label(m, open))}">${icon(open ? 'x' : 'info')}</button>`;
}

const issueHtml = (i) =>
  `<li><span class="tip-fix"><s>${frPlain(i.wrong)}</s><span class="tip-arrow" aria-label="becomes">→</span><b>${frPlain(i.fix || '…')}</b></span><span class="tip-kind">${esc(KIND_LABEL[i.kind] || 'Grammar')}</span>${i.why ? `<small>${esc(i.why)}</small>` : ''}</li>`;

// What the first version said, with what was wrong in it.
function originalHtml(m) {
  const e = m.edited;
  const was = m.coach?.was;
  const parts = markText(e.original, was?.issues || []);
  const text = parts.map((p) => (p.issue != null ? `<span class="tip-err">${frPlain(p.text)}</span>` : frPlain(p.text))).join('');
  const times = e.count > 1 ? ` · rewritten ${e.count} times` : '';
  return `<div class="tip-orig">
    <span class="tip-k">Edited ${esc(ago(e.at))}${times}. The original:</span>
    <p class="tip-orig-text" lang="fr">${text}</p>
    ${was ? `<small>${was.pct == null ? 'Not in French at first' : `${was.pct}% correct at first`}${was.issues.length ? `: ${was.issues.map((i) => `${esc(i.wrong)} → ${esc(i.fix || '…')}`).join(', ')}` : ''}</small>` : ''}
  </div>`;
}

const saveBtn = (m, what) => `<button type="button" class="icon-btn" data-tip-save="${esc(m.id)}:${what}" aria-label="Save to notebook" title="Save to notebook">${icon('bookmark')}</button>`;

// The expanded tip: shown inside the bubble, under the message.
export function tipPanelHtml(m, { editing = false } = {}) {
  const fb = m.coach?.feedback;
  let html = '';
  if (fb) {
    // Four clear blocks, each with its own heading: the score, the fixes, the coach's note, and a
    // more natural (or upgraded) way to say it.
    if (fb.pct == null) {
      // Not in French: no score. Show how to say it in French instead.
      html += `<div class="tip-head tip-unscored"><div class="tip-score"><b>${esc(tipLabel(null))}</b><span>${esc(LANG_LABEL[fb.language] || 'This isn’t in French')}</span></div></div>`;
      if (fb.natural) html += `<section class="tip-sec tip-natural"><h4 class="tip-k">In French</h4><span class="tip-nat-acts">${playBtn(fb.natural)}${saveBtn(m, 'natural')}</span><span class="tip-nat-text" lang="fr">${frPlain(fb.natural)}</span></section>`;
      if (fb.note) html += `<section class="tip-sec"><h4 class="tip-k">Coach’s note</h4><p class="tip-note">${esc(fb.note)}</p></section>`;
    } else {
      html += `<div class="tip-head"><div class="tip-score"><b>${fb.pct}%</b><span>correct · ${esc(tipLabel(fb.pct))}${fb.language === 'mixed' ? ' · part English' : ''}</span></div>
        <div class="tip-meter" role="img" aria-label="${fb.pct}% correct"><i style="width:${fb.pct}%"></i></div></div>`;
      if (isPerfect(fb.pct) && m.mine && (m.coach.why || []).some((w) => /perfect/.test(w))) html += `<p class="tip-bonus">${icon('sparkle')}<span>Perfect message: bonus XP earned</span></p>`;
      if (fb.issues.length) html += `<section class="tip-sec"><h4 class="tip-k">${fb.issues.length === 1 ? 'One fix' : `${fb.issues.length} fixes`}</h4><ul class="tip-issues">${fb.issues.map(issueHtml).join('')}</ul></section>`;
      if (fb.note) html += `<section class="tip-sec"><h4 class="tip-k">Coach’s note</h4><p class="tip-note">${esc(fb.note)}</p></section>`;
      if (fb.natural && fb.verdict !== 'great') html += `<section class="tip-sec tip-natural"><h4 class="tip-k">More natural</h4><span class="tip-nat-acts">${playBtn(fb.natural)}${saveBtn(m, 'natural')}</span><span class="tip-nat-text" lang="fr">${frPlain(fb.natural)}</span></section>`;
      const up = m.coach.upgrade;
      if (up?.better) html += `<section class="tip-sec tip-natural"><h4 class="tip-k">Upgrade</h4><span class="tip-nat-acts">${saveBtn(m, 'upgrade')}</span><span class="tip-nat-text" lang="fr">${up.plain ? `<s>${frPlain(up.plain)}</s> → ` : ''}<b>${frPlain(up.better)}</b>${up.why ? `<small>${esc(up.why)}</small>` : ''}</span></section>`;
    }
  }
  if (m.edited) html += originalHtml(m);
  const canRewrite = m.mine && !m.pending && !m.noRewrite && (m.edited?.count || 0) < MAX_EDITS;
  if (!editing) html += `<div class="tip-acts"><button type="button" class="tip-act" data-tip-close="${esc(m.id)}">Close</button>${canRewrite ? `<button type="button" class="tip-act primary" data-tip-edit="${esc(m.id)}">${icon('pen')}Rewrite</button>` : ''}</div>`;
  return `<div class="tip-panel" role="region" aria-label="Language tip">${html}</div>`;
}

// The small "Edited" tag under a message that was rewritten (it opens the same panel).
export const editedChipHtml = (m, open) => `<button type="button" class="msg-edited ${m.mine ? 'b' : 'a'}" data-tip="${esc(m.id)}" aria-expanded="${open ? 'true' : 'false'}">${icon('pen')}Edited</button>`;

// The bubble while its writer rewrites it.
export function editFormHtml(m, draft, busy) {
  const natural = m.coach?.feedback?.natural;
  return `<form class="edit-form" data-edit-form="${esc(m.id)}">
    <label class="sr-only" for="edit-${esc(m.id)}">Rewrite your message</label>
    <textarea class="edit-input" id="edit-${esc(m.id)}" data-edit-input rows="2" maxlength="600" lang="fr" autocomplete="off"${busy ? ' disabled' : ''}>${esc(draft)}</textarea>
    <p class="edit-hint">Your friend will see that it was edited, and can still read the original.</p>
    <div class="tip-acts"><button type="button" class="tip-act" data-edit-cancel>Cancel</button>${natural ? `<button type="button" class="tip-act" data-edit-use="${esc(m.id)}">Use suggestion</button>` : ''}<button type="submit" class="tip-act primary"${busy ? ' disabled' : ''}>${busy ? 'Saving…' : 'Save'}</button></div>
  </form>`;
}

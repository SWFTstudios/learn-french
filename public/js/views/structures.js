// Library → Structures: how to read the marks, the sentence frames (with
// swaps), the slang decoder and the verb signals. Also the tap-to-explain
// sheet for any marked word or phrase.

import { FRAMES, SLOTS, frameSentence } from '../data/frames.js';
import { SLANG, SPOKEN } from '../data/slang.js';
import { explain, VERB_INFO } from '../anatomy.js';
import { state } from '../store.js';
import { esc, fr, icon, playBtn, sheet } from '../ui.js';
import { onSingleTap } from '../dictionary.js';

export const legendHtml = (compact = false) => `
  <div class="an-legend${compact ? ' compact' : ''}">
    <span><span class="an an-frame">Ça te dit de</span>${compact ? '' : '<small>Frame: fixed words to reuse</small>'}</span>
    <span><span class="an an-slot">prendre un verre</span>${compact ? '' : '<small>Slot: your own words go here</small>'}</span>
    <span><span class="an an-slang">boulot</span>${compact ? '' : '<small>Slang or casual</small>'}</span>
    <span><span class="an an-verb">voulais</span>${compact ? '' : '<small>Verb form that changes meaning</small>'}</span>
    <span><span class="an an-spoken">t'as</span>${compact ? '' : '<small>Spoken shortcut</small>'}</span>
  </div>`;

// A frame drawn with its slot as an empty, labelled blank.
const frameShape = (f) => {
  const [a, b] = f.frame.split('[]');
  return `<span class="an an-frame">${esc(a.trim())}</span> <span class="an an-slot an-blank-box">${esc(SLOTS[f.slot].label)}</span>${b.trim() ? ` <span class="an an-frame">${esc(b.trim())}</span>` : ''}`;
};

export function structuresHtml() {
  const off = state.settings?.anatomy === false;
  return `
  <p class="lede">Every French sentence is a <strong>frame</strong> you can reuse plus a <strong>slot</strong> you fill with your own words. Learn to see the frame, and in a real conversation you only have to find the words for the slot.</p>
  ${off ? `<div class="banner">${icon('eye')}<span>Highlights are switched off. <a href="#/settings">Turn on sentence anatomy in Settings</a> to see them across the app.</span></div>` : ''}
  <section class="card">
    <h3>How to read the marks</h3>
    ${legendHtml()}
    <p class="hint">Tap any marked word anywhere in the app to see what it is and what you could swap in.</p>
  </section>

  <h2 class="section-title">Sentence frames</h2>
  <p class="muted">Say the fixed part without thinking, then spend your effort on the slot.</p>
  <div class="frame-grid">
    ${FRAMES.map(
      (f) => `<article class="frame-card">
        <div class="frame-shape">${frameShape(f)}</div>
        <p class="frame-en">${esc(f.en)}</p>
        <p class="note">${esc(f.note)}</p>
        <ul class="swaps">${f.swaps.map((s) => `<li><div>${fr(frameSentence(f, s.fill))}</div><span>${esc(s.en)}</span>${playBtn(frameSentence(f, s.fill))}</li>`).join('')}</ul>
      </article>`,
    ).join('')}
  </div>
  <div class="head-actions"><a class="btn go" href="#/practice/go?track=frames">${icon('go')}Drill: fill the frame</a></div>

  <h2 class="section-title">Slang decoder</h2>
  <div class="decoder">
    ${SLANG.map((s) => `<div class="dec-row"><span class="an an-slang">${esc(s.word)}</span><span class="dec-arrow">→</span><span class="dec-neutral">${esc(s.neutral)}</span><span class="muted">${esc(s.en)}</span></div>`).join('')}
  </div>

  <h2 class="section-title">Spoken shortcuts</h2>
  <div class="decoder">
    ${SPOKEN.map((s) => `<div class="dec-row"><span class="an an-spoken">${esc(s.word || s.re)}</span><span class="dec-arrow">→</span><span class="dec-neutral">${esc(s.full)}</span><span class="muted">${esc(s.en)}</span></div>`).join('')}
    <div class="dec-row"><span>c'est <span class="an an-spoken">pas</span> grave</span><span class="dec-arrow">→</span><span class="dec-neutral">ce n'est pas grave</span><span class="muted">the "ne" disappears in speech</span></div>
  </div>

  <h2 class="section-title">Verb signals</h2>
  <div class="decoder">
    ${[
      ['imp', 'Je voulais te demander un truc.'],
      ['pc', "J'ai oublié de t'appeler."],
      ['cond', 'Je pourrais passer ce soir.'],
      ['fp', 'Je vais y réfléchir.'],
      ['pr', 'Je viens de rentrer.'],
    ]
      .map(([k, ex]) => `<div class="verb-row"><strong>${esc(VERB_INFO[k].label)}</strong><div>${fr(ex)}</div><span class="muted">${esc(VERB_INFO[k].en)}</span></div>`)
      .join('')}
  </div>`;
}

// Tap any mark: explain it. Skipped inside buttons and links so exercises still work.
export function bindAnatomyPopover() {
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target.closest('.an[data-an]');
      if (!el || el.closest('button, a, label, .option, .tok, textarea, input, .an-legend, .onboard')) return;
      if (window.getSelection()?.toString()) return; // selecting text to explain it
      e.stopPropagation();
      e.preventDefault();
      let marks;
      try {
        marks = JSON.parse(el.dataset.an);
      } catch {
        return;
      }
      const parts = explain(marks);
      if (!parts.length) return;
      // Wait a moment: a second tap means the learner wants the dictionary instead.
      onSingleTap(() =>
      sheet(
        parts
          .map((p) => {
            const tag = { frame: 'Frame', slot: 'Slot', slang: 'Slang / casual', spoken: 'Spoken shortcut', verb: 'Verb form' }[p.kind];
            return `<section class="an-explain an-k-${p.kind}">
              <span class="eyebrow">${tag}</span>
              <h3 class="voice">${esc(p.title)}</h3>
              ${p.en ? `<p>${esc(p.en)}</p>` : ''}
              ${p.slot ? `<p class="an-slotline"><span class="an an-slot">${esc(p.slot.label)}</span> ${esc(p.slot.hint)}</p>` : ''}
              ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
              ${p.swaps?.length ? `<p class="muted">${p.swaps[0].full ? 'Example' : 'Swap the slot'}</p><ul class="swaps">${p.swaps.map((s) => {
                const f = p.frameId ? FRAMES.find((x) => x.id === p.frameId) : null;
                const line = s.full || !f ? s.fill : frameSentence(f, s.fill);
                return `<li><div>${fr(line)}</div><span>${esc(s.en)}</span>${playBtn(line)}</li>`;
              }).join('')}</ul>` : ''}
              ${p.move ? `<a class="link" href="#/move/${p.move.id}" data-close>More "${esc(p.move.name)}" moves ${icon('next')}</a>` : ''}
              ${p.frameId ? `<a class="link" href="#/practice/go?track=frame:${p.frameId}" data-close>Drill this frame ${icon('next')}</a>` : ''}
            </section>`;
          })
          .join(''),
      ),
      );
    },
    true,
  );
}


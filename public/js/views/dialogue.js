// Dialogues: read with the moves highlighted, hunt for them yourself (Spot),
// or repeat each line after the speaker (Shadow).

import { DIALOGUES, DIALOGUE_BY_ID, parseLine, plainText, dialogueSpans } from '../data/dialogues.js';
import { FN_BY_ID, PATTERNS, REGISTERS } from '../data/functions.js';
import { state, save, addXp, addToNotebook } from '../store.js';
import { speak, stop, canListen, listen } from '../speech.js';
import { normalize, levenshtein, core } from '../answer.js';
import { esc, fr, on, icon, fnChip, playBtn, hueStyle, toast, sheet, plural } from '../ui.js';

export function renderDialogues() {
  const html = `
  <h1>Dialogues</h1>
  <p class="lede">Real-sounding conversations with every conversation move marked. <strong>Read</strong> them with the moves highlighted, <strong>Spot</strong> the moves yourself with the highlights hidden, then <strong>Shadow</strong>: repeat each line right after the speaker.</p>
  <div class="dlg-grid">
    ${DIALOGUES.map((d) => {
      const spans = dialogueSpans(d).filter((s) => s.fn !== 'spoken');
      const fns = [...new Set(spans.map((s) => s.fn))];
      const best = state.dialogues[d.id]?.spotted;
      return `<a class="dlg-card" href="#/dialogue/${d.id}">
        <div class="dlg-top"><span class="pill">${d.level}</span><span class="pill ghost">${REGISTERS[d.reg].label}</span>${best != null ? `<span class="pill ok">${icon('target')}${Math.round(best * 100)}%</span>` : ''}</div>
        <h3>${esc(d.title)}</h3>
        <p class="muted">${esc(d.en)}</p>
        <p>${esc(d.setting)}</p>
        <div class="dlg-fns">${fns.slice(0, 5).map((f) => `<span class="dot" style="${hueStyle(FN_BY_ID.get(f).hue)}" title="${esc(FN_BY_ID.get(f).name)}"></span>`).join('')}<span class="muted">${plural(spans.length, 'move')}</span></div>
      </a>`;
    }).join('')}
  </div>`;
  return { html };
}

// Find the library phrase a marked span corresponds to, if any.
function patternFor(span) {
  const t = normalize(span.text);
  return PATTERNS.find((p) => p.fn === span.fn && (normalize(core(p.fr)) === t || (t.length > 3 && normalize(p.fr).includes(t)) || normalize(core(p.fr)).length > 3 && t.includes(normalize(core(p.fr)))));
}

function moveSheet(span, line) {
  const f = FN_BY_ID.get(span.fn);
  const p = patternFor(span);
  sheet(
    `<div style="${hueStyle(f.hue)}">
      <span class="eyebrow fn-color">${esc(f.name)}</span>
      <h3 class="sheet-fr">${fr(span.text)} ${playBtn(span.text)}</h3>
      ${p ? `<p class="phrase-en">${esc(p.en)}</p>${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}` : ''}
      <p class="muted">${esc(f.what)}</p>
      <div class="row-actions">
        <button class="btn" data-save>${icon('bookmark')}Save to notebook</button>
        ${span.fn !== 'spoken' ? `<a class="btn" href="#/move/${f.id}" data-close>All "${esc(f.name)}" moves</a>` : '<a class="btn" href="#/library/spoken" data-close>Spoken French rules</a>'}
      </div>
    </div>`,
    {
      onMount: (el) =>
        el.querySelector('[data-save]').addEventListener('click', (e) => {
          addToNotebook({ fr: p ? p.fr : span.text, en: p?.en || '', fn: span.fn === 'spoken' ? '' : span.fn, context: line, source: 'Dialogue' });
          e.currentTarget.innerHTML = `${icon('check')}Saved`;
          e.currentTarget.disabled = true;
        }),
    },
  );
}

const modeTabs = (d, mode) =>
  `<div class="tabs" role="tablist">${[
    ['read', 'Read', 'eye'],
    ['spot', 'Spot', 'target'],
    ['shadow', 'Shadow', 'mic'],
  ]
    .map(([m, label, ic]) => `<a role="tab" class="tab${mode === m ? ' active' : ''}" href="#/dialogue/${d.id}?mode=${m}">${icon(ic)}${label}</a>`)
    .join('')}</div>`;

export function renderDialogue(id, query) {
  const d = DIALOGUE_BY_ID.get(id);
  if (!d) return { html: '' };
  const mode = ['read', 'spot', 'shadow'].includes(query.get('mode')) ? query.get('mode') : 'read';
  const head = `
  <a href="#/dialogues" class="back">${icon('back')}Dialogues</a>
  <header class="page-head">
    <div class="dlg-top"><span class="pill">${d.level}</span><span class="pill ghost">${REGISTERS[d.reg].label} · ${d.reg === 'sout' ? 'vous' : 'tu'}</span></div>
    <h1>${esc(d.title)}</h1>
    <p class="lede">${esc(d.en)}. ${esc(d.setting)}</p>
  </header>
  ${modeTabs(d, mode)}`;
  if (mode === 'spot') return spotView(d, head, query.get('fn'));
  if (mode === 'shadow') return shadowView(d, head);
  return readView(d, head);
}

// --- Read --------------------------------------------------------------------------

function readView(d, head) {
  const spans = dialogueSpans(d);
  const counts = new Map();
  for (const s of spans) counts.set(s.fn, (counts.get(s.fn) || 0) + 1);
  const showEn = state.settings.showEn;
  let k = 0;
  const html = `${head}
  <div class="toolbar">
    <button class="btn" data-act="playall">${icon('play')}Play all</button>
    <label class="switch"><input type="checkbox" data-act="en"${showEn ? ' checked' : ''}><span>English</span></label>
  </div>
  <div class="legend">${[...counts].map(([f, n]) => `<span class="chip fn sm" style="${hueStyle(FN_BY_ID.get(f).hue)}">${esc(FN_BY_ID.get(f).name)} ${n}</span>`).join('')}</div>
  <div class="convo${showEn ? ' show-en' : ''}" id="convo">
    ${d.lines
      .map(([who, text, en], i) => {
        const segs = parseLine(text)
          .map((s) => (s.fn ? `<mark class="mv${s.fn === 'spoken' ? ' spoken' : ''}" style="${hueStyle(FN_BY_ID.get(s.fn).hue)}" data-k="${k++}" tabindex="0">${fr(s.text)}</mark>` : fr(s.text)))
          .join('');
        return `<div class="msg ${who === 'A' ? 'a' : 'b'}" data-i="${i}"><div class="who">${esc(d.speakers[who])}</div><div class="bubble"><div class="fr-line">${segs}</div><div class="en-line">${esc(en)}</div></div>${playBtn(plainText(text), { alt: who === 'B' })}</div>`;
      })
      .join('')}
  </div>
  <p class="hint">Tap a highlighted phrase to see what it's doing.</p>`;

  const bind = (root) => {
    on(root, 'click', 'mark.mv', (el) => {
      const s = spans[Number(el.dataset.k)];
      moveSheet(s, plainText(d.lines[s.line][1]));
    });
    on(root, 'change', '[data-act="en"]', (el) => {
      state.settings.showEn = el.checked;
      save();
      root.querySelector('#convo').classList.toggle('show-en', el.checked);
    });
    let playing = false;
    on(root, 'click', '[data-act="playall"]', async (el) => {
      if (playing) {
        playing = false;
        stop();
        return;
      }
      playing = true;
      el.innerHTML = `${icon('stop')}Stop`;
      for (let i = 0; i < d.lines.length && playing; i++) {
        const row = root.querySelector(`.msg[data-i="${i}"]`);
        row.classList.add('current');
        row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        await speak(plainText(d.lines[i][1]), { alt: d.lines[i][0] === 'B' });
        row.classList.remove('current');
      }
      playing = false;
      el.innerHTML = `${icon('play')}Play all`;
      if (!state.dialogues[d.id]?.read) {
        state.dialogues[d.id] = { ...state.dialogues[d.id], read: true };
        addXp(2);
      }
    });
  };
  return { html, bind };
}

// --- Spot ----------------------------------------------------------------------------

function spotView(d, head, fnParam) {
  const spans = dialogueSpans(d);
  const present = [...new Set(spans.map((s) => s.fn))].filter((f) => f !== 'spoken');
  const target = present.includes(fnParam) ? fnParam : 'all';
  const isTarget = (s) => (target === 'all' ? s.fn !== 'spoken' : s.fn === target);
  const goal = spans.filter(isTarget).length;
  const targetName = target === 'all' ? 'conversation moves' : `"${FN_BY_ID.get(target).name}" moves`;

  let k = 0;
  const lines = d.lines
    .map(([who, text, en], i) => {
      const toks = parseLine(text)
        .map((s) => {
          const idx = s.fn ? k++ : -1;
          // Split into words, keeping the spaces and punctuation attached.
          return s.text
            .split(/(\s+)/)
            .map((w) => (/^\s+$/.test(w) || !w ? w : `<span class="tok" data-k="${idx}">${fr(w)}</span>`))
            .join('');
        })
        .join('');
      return `<div class="msg ${who === 'A' ? 'a' : 'b'}" data-i="${i}"><div class="who">${esc(d.speakers[who])}</div><div class="bubble"><div class="fr-line">${toks}</div><div class="en-line">${esc(en)}</div></div></div>`;
    })
    .join('');

  const html = `${head}
  <div class="spot-bar card">
    <div class="spot-target">
      <span class="muted">Hunt for:</span>
      <div class="chips scroll">
        <a class="chip${target === 'all' ? ' on' : ''}" href="#/dialogue/${d.id}?mode=spot">All moves</a>
        ${present.map((f) => `<a class="chip fn${target === f ? ' on' : ''}" style="${hueStyle(FN_BY_ID.get(f).hue)}" href="#/dialogue/${d.id}?mode=spot&fn=${f}">${esc(FN_BY_ID.get(f).name)}</a>`).join('')}
      </div>
    </div>
    <div class="spot-score"><div class="meter big"><div id="spotMeter" style="width:0%"></div></div><span id="spotText">0 / ${goal} found</span><span class="muted" id="missText"></span></div>
    <p class="hint">There are <strong>${goal} hidden ${targetName}</strong>. Tap any word that belongs to one. Highlights stay hidden until you find them.</p>
    <div class="row-actions"><button class="btn sm" data-act="hint">${icon('eye')}Hint</button><button class="btn sm" data-act="reveal">Reveal all</button><label class="switch"><input type="checkbox" data-act="en"><span>English</span></label></div>
  </div>
  <div class="convo spotting" id="convo">${lines}</div>
  <div id="spotDone"></div>
  <div class="spot-float" id="spotFloat">0 / ${goal}</div>`;

  const bind = (root) => {
    const found = new Set();
    let misses = 0;
    let revealed = false;
    const update = () => {
      root.querySelector('#spotMeter').style.width = `${(found.size / goal) * 100}%`;
      root.querySelector('#spotText').textContent = `${found.size} / ${goal} found`;
      root.querySelector('#spotFloat').textContent = found.size === goal ? 'All found!' : `${found.size} / ${goal} found`;
      root.querySelector('#missText').textContent = misses ? `· ${plural(misses, 'miss', 'misses')}` : '';
      if (found.size === goal) finish();
    };
    const mark = (idx, cls = 'found') => {
      const s = spans[idx];
      root.querySelectorAll(`.tok[data-k="${idx}"]`).forEach((t) => {
        t.classList.add(...cls.split(' '));
        t.style.setProperty('--h', FN_BY_ID.get(s.fn).hue);
      });
    };
    const finish = () => {
      const score = revealed ? 0 : Math.max(0, found.size - misses * 0.5) / goal;
      const prev = state.dialogues[d.id]?.spotted ?? null;
      if (!revealed) {
        state.dialogues[d.id] = { ...state.dialogues[d.id], spotted: Math.max(prev ?? 0, score) };
        addXp(5);
      }
      root.querySelector('#spotDone').innerHTML = `<div class="card done-card">
        <h3>${revealed ? 'All moves revealed' : `Found them all! ${misses ? `(${plural(misses, 'miss', 'misses')})` : 'No misses.'}`}</h3>
        <p>Tap any coloured phrase to see what it does. Then shadow the dialogue to make the moves your own.</p>
        <div class="row-actions"><a class="btn primary" href="#/dialogue/${d.id}?mode=shadow">${icon('mic')}Shadow it</a><a class="btn" href="#/dialogue/${d.id}?mode=read">Read with notes</a></div>
      </div>`;
      root.querySelector('#convo').classList.add('finished');
    };

    on(root, 'click', '.tok', (el) => {
      const idx = Number(el.dataset.k);
      const s = spans[idx];
      if (root.querySelector('#convo').classList.contains('finished') && idx >= 0) return moveSheet(s, plainText(d.lines[s.line][1]));
      if (idx >= 0 && found.has(idx)) return moveSheet(s, plainText(d.lines[s.line][1]));
      if (idx >= 0 && isTarget(s)) {
        found.add(idx);
        mark(idx);
        toast(`${FN_BY_ID.get(s.fn).name}: "${s.text}"`);
        update();
      } else if (idx >= 0) {
        mark(idx, 'other');
        toast(`That's a "${FN_BY_ID.get(s.fn).name}", not what you're hunting.`);
      } else {
        misses += 1;
        el.classList.add('miss');
        setTimeout(() => el.classList.remove('miss'), 600);
        update();
      }
    });
    on(root, 'click', '[data-act="hint"]', () => {
      const next = spans.findIndex((s, i) => isTarget(s) && !found.has(i));
      if (next < 0) return;
      const row = root.querySelector(`.msg[data-i="${spans[next].line}"]`);
      row.classList.add('hinted');
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => row.classList.remove('hinted'), 1600);
    });
    on(root, 'click', '[data-act="reveal"]', () => {
      revealed = true;
      spans.forEach((s, i) => {
        if (isTarget(s) && !found.has(i)) {
          found.add(i);
          mark(i, 'found revealed');
        }
      });
      update();
    });
    on(root, 'change', '[data-act="en"]', (el) => root.querySelector('#convo').classList.toggle('show-en', el.checked));
  };
  return { html, bind };
}

// --- Shadow ---------------------------------------------------------------------------

export function similarity(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return 0;
  return Math.max(0, 1 - levenshtein(x, y) / Math.max(x.length, y.length));
}

function shadowView(d, head) {
  const mic = canListen();
  const html = `${head}
  <div class="card how">
    <p><strong>Shadowing:</strong> listen to each line, then repeat it out loud straight away, copying the rhythm and the melody, not just the words. It's the fastest way to make phrases come out automatically.</p>
    <div class="row-actions">
      <button class="btn primary" data-act="start">${icon('play')}Start shadowing</button>
      <label class="switch"><input type="checkbox" data-act="en"><span>English</span></label>
    </div>
    ${mic ? '<p class="hint">Tap the microphone on a line to check your pronunciation.</p>' : ''}
  </div>
  <div class="convo" id="convo">
    ${d.lines
      .map(
        ([who, text, en], i) => `<div class="msg ${who === 'A' ? 'a' : 'b'}" data-i="${i}">
        <div class="who">${esc(d.speakers[who])}</div>
        <div class="bubble"><div class="fr-line">${fr(plainText(text))}</div><div class="en-line">${esc(en)}</div><div class="countdown"><div></div></div><div class="heard"></div></div>
        <div class="msg-tools">${playBtn(plainText(text), { alt: who === 'B' })}${mic ? `<button class="icon-btn" data-act="mic" aria-label="Check my pronunciation">${icon('mic')}</button>` : ''}</div>
      </div>`,
      )
      .join('')}
  </div>`;

  const bind = (root) => {
    let running = false;
    const wait = (ms, bar) =>
      new Promise((res) => {
        bar.style.transition = 'none';
        bar.style.width = '100%';
        requestAnimationFrame(() => {
          bar.style.transition = `width ${ms}ms linear`;
          bar.style.width = '0%';
        });
        setTimeout(res, ms);
      });
    on(root, 'click', '[data-act="start"]', async (el) => {
      if (running) {
        running = false;
        stop();
        el.innerHTML = `${icon('play')}Start shadowing`;
        return;
      }
      running = true;
      el.innerHTML = `${icon('stop')}Stop`;
      for (let i = 0; i < d.lines.length && running; i++) {
        const row = root.querySelector(`.msg[data-i="${i}"]`);
        row.classList.add('current');
        row.scrollIntoView({ block: 'center', behavior: 'smooth' });
        const line = plainText(d.lines[i][1]);
        await speak(line, { alt: d.lines[i][0] === 'B' });
        if (!running) break;
        row.classList.add('your-turn');
        const words = line.split(/\s+/).length;
        await wait(Math.max(1800, (words * 520) / (state.settings.rate || 1)), row.querySelector('.countdown div'));
        row.classList.remove('current', 'your-turn');
      }
      if (running) {
        addXp(5);
        toast('Nice work! +5 xp');
      }
      running = false;
      el.innerHTML = `${icon('play')}Start shadowing`;
    });
    on(root, 'click', '[data-act="mic"]', (el) => {
      const row = el.closest('.msg');
      const target = plainText(d.lines[Number(row.dataset.i)][1]);
      const out = row.querySelector('.heard');
      el.classList.add('recording');
      out.textContent = 'Listening…';
      const ctl = listen({
        continuous: false,
        onText: (t) => (out.textContent = t),
        onEnd: (t, err) => {
          el.classList.remove('recording');
          if (err && !t) {
            out.textContent = err === 'not-allowed' ? 'Microphone access was blocked.' : "Didn't catch that. Try again.";
            return;
          }
          const pct = Math.round(similarity(t, target) * 100);
          out.innerHTML = `<span class="score ${pct >= 85 ? 'good' : pct >= 60 ? 'ok' : 'low'}">${pct}%</span> ${esc(t)}`;
        },
      });
      if (!ctl) {
        el.classList.remove('recording');
        out.textContent = 'Speech recognition is not available.';
      }
    });
    on(root, 'change', '[data-act="en"]', (el) => root.querySelector('#convo').classList.toggle('show-en', el.checked));
  };
  return { html, bind };
}

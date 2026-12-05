// Double-tap (or double-click) any French word in the app, or highlight a phrase and tap
// "Look up" (select-lookup.js): the word glows blue and a dictionary card opens. What the
// course already knows about the word shows at once, offline. The full entry (translations,
// meaning in this sentence, form, examples, related words) comes from, in order: this
// device (dict-store.js, works offline), the app's shared library (one lookup by anyone
// serves everyone), and only then the AI, whose answer joins the shared library. Looking a
// word up also files it in My words as "new to you".

import { PATTERNS } from './data/functions.js';
import { WORDS } from './data/words.js';
import { DIALOGUES, plainText } from './data/dialogues.js';
import { addToNotebook } from './store.js';
import { tokenize } from './vocab.js';
import { noteLookup, setWord, setEnglish, wordLevel, LEVEL_NAME, LEVEL_KEY, KNOWN, SOME, NEW } from './knowledge.js';
import { post } from './api.js';
import { dictKey, contextKey, getEntry, getContext, saveEntry, saveContext, syncPopular, fetchShared } from './dict-store.js';
import { esc, fr, icon, sheet, toast, playBtn } from './ui.js';

// --- Double tap ----------------------------------------------------------------------------

let lastFire = -1e9;

// For single-tap actions on French text (open a popover, a sheet): run `fn` only if this
// tap isn't half of a double tap.
export function onSingleTap(fn, wait = 300) {
  const at = performance.now();
  setTimeout(() => {
    if (Math.abs(lastFire - at) > 450) fn();
  }, wait);
}

export const SKIP = 'button, a, input, textarea, select, label, .option, .tok, .spotting, .onboard, [contenteditable], .sheet-wrap .dict';
export const FRENCH = '[lang^="fr"], .fr-line, .ob-sentence, .caption, .analysed';
const LETTER = /[\p{L}\p{M}'’-]/u;
const ELIDED = new Set(['c', 'd', 'j', 'l', 'm', 'n', 's', 't', 'qu', 'jusqu', 'lorsqu', 'puisqu', 'quoiqu']);

function caretAt(x, y) {
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    return p && { node: p.offsetNode, offset: p.offset };
  }
  if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    return r && { node: r.startContainer, offset: r.startOffset };
  }
  return null;
}

// The French word under (x, y): { node, start, end, word, context }.
export function wordAt(x, y) {
  const c = caretAt(x, y);
  if (!c || c.node?.nodeType !== 3) return null;
  const host = frenchHost(c.node.parentElement);
  if (!host) return null;
  const t = c.node.data;
  let a = Math.min(c.offset, t.length);
  let b = a;
  while (a > 0 && LETTER.test(t[a - 1])) a--;
  while (b < t.length && LETTER.test(t[b])) b++;
  while (a < b && /['’-]/.test(t[a])) a++;
  while (b > a && /['’-]/.test(t[b - 1])) b--;
  if (b <= a) return null;
  // l'ami, j'ai, qu'il: look up the part that was tapped.
  const tok = t.slice(a, b);
  const ap = tok.search(/['’]/);
  if (ap > 0 && ELIDED.has(tok.slice(0, ap).toLowerCase())) {
    if (c.offset - a <= ap) b = a + ap + 1;
    else a = a + ap + 1;
  }
  const word = t.slice(a, b);
  if (!/\p{L}/u.test(word) || word.length > 40) return null;
  return { node: c.node, start: a, end: b, word, context: contextOf(host, word) };
}

// The French block `el` sits in, or null (English, a button, a form field...).
export function frenchHost(el) {
  if (!el || el.closest(SKIP)) return null;
  const host = el.closest(FRENCH);
  if (!host || (host.closest('[lang]') && !host.closest('[lang]').lang.toLowerCase().startsWith('fr'))) return null;
  return host;
}

const clean = (s) => String(s || '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

export function contextOf(host, word) {
  // The whole French passage the word sits in, never the English next to it.
  let block = host;
  for (let up = block.parentElement?.closest(FRENCH); up; up = up.parentElement?.closest(FRENCH)) block = up;
  const text = clean(block.textContent);
  if (text.length <= 280) return text;
  const lower = word.toLowerCase();
  return (text.split(/(?<=[.!?…])\s+/).find((s) => s.toLowerCase().includes(lower)) || text).slice(0, 280);
}

function glow(hit) {
  try {
    const r = document.createRange();
    r.setStart(hit.node, hit.start);
    r.setEnd(hit.node, hit.end);
    const mark = document.createElement('mark');
    mark.className = 'dict-hit';
    r.surroundContents(mark);
    return () => {
      const parent = mark.parentNode;
      if (!parent) return;
      mark.classList.add('fading');
      setTimeout(() => {
        if (!mark.parentNode) return;
        mark.replaceWith(...mark.childNodes);
        parent.normalize();
      }, 400);
    };
  } catch {
    return () => {};
  }
}

function fire(x, y) {
  const now = performance.now();
  if (now - lastFire < 600) return;
  const hit = wordAt(x, y);
  if (!hit) return;
  lastFire = now;
  window.getSelection()?.removeAllRanges();
  openDictionary(hit.word, hit.context, { unglow: glow(hit) });
}

export function bindDictionary() {
  let last = null;
  document.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      const now = performance.now();
      if (last && now - last.t < 340 && Math.abs(e.clientX - last.x) < 28 && Math.abs(e.clientY - last.y) < 28) {
        last = null;
        fire(e.clientX, e.clientY);
      } else last = { t: now, x: e.clientX, y: e.clientY };
    },
    true,
  );
  document.addEventListener('dblclick', (e) => fire(e.clientX, e.clientY), true);
}

// --- What the course knows -------------------------------------------------------------------

let INDEX = null;
const norm = (s) => clean(s).toLowerCase().normalize('NFC');

function index() {
  if (INDEX) return INDEX;
  INDEX = new Map();
  const add = (frText, en, where) => {
    for (const w of new Set(tokenize(frText))) {
      const list = INDEX.get(w) || [];
      if (list.length < 4 && !list.some((x) => x.fr === frText)) list.push({ fr: frText, en, where });
      INDEX.set(w, list);
    }
  };
  for (const w of WORDS) add(w.fr, w.en, 'Vocabulary');
  for (const p of PATTERNS) {
    add(p.fr.split(' / ')[0], p.en, 'Moves');
    if (p.ex) add(p.ex.fr, p.ex.en, 'Moves');
  }
  for (const d of DIALOGUES) for (const [, line, en] of d.lines) add(plainText(line), en, d.title);
  return INDEX;
}

export function courseEntry(word) {
  const w = norm(word).replace(/['’]$/, '');
  const exact = WORDS.find((x) => norm(x.fr) === w || norm(x.fr).replace(/^(se |s')/, '') === w);
  const key = tokenize(word)[0] || w;
  return { exact, seen: (index().get(key) || []).filter((x) => x.fr !== exact?.fr).slice(0, 3) };
}

// --- The card ----------------------------------------------------------------------------------

function contextHtml(context, word) {
  const i = context.toLowerCase().indexOf(word.toLowerCase());
  if (i < 0) return fr(context);
  return `<span lang="fr">${esc(context.slice(0, i))}<mark class="dict-hit">${esc(context.slice(i, i + word.length))}</mark>${esc(context.slice(i + word.length))}</span>`;
}

const levelPicker = (word) => {
  const lvl = wordLevel(word);
  return `<div class="dict-level" role="radiogroup" aria-label="How well do you know it?">
    ${[KNOWN, SOME, NEW].map((l) => `<button type="button" role="radio" class="lvl-${LEVEL_KEY[l]}" data-lvl="${l}" aria-checked="${lvl === l}">${LEVEL_NAME[l]}</button>`).join('')}
  </div>`;
};

function aiHtml(e, context) {
  const list = (xs) => (xs || []).filter((x) => x?.fr).map((x) => `<li><div>${fr(x.fr)}${playBtn(x.fr)}</div><span>${esc(x.en)}</span></li>`).join('');
  return `
    ${e.translations?.length ? `<p class="dict-means">${e.translations.slice(0, 4).map(esc).join('<span aria-hidden="true"> · </span>')}</p>` : ''}
    ${context && e.inContext ? `<p class="dict-here-en">${esc(e.inContext)}</p>` : ''}
    ${e.form ? `<p class="dict-form">${icon('pen')}<span>${esc(e.form)}${e.headword && norm(e.headword) !== norm(e.word || '') ? ` · <span lang="fr" class="dict-head-fr">${esc(e.headword)}</span>` : ''}</span></p>` : ''}
    ${e.note ? `<p class="note">${esc(e.note)}</p>` : ''}
    ${e.examples?.length ? `<h3 class="dict-h">Examples</h3><ul class="swaps">${list(e.examples)}</ul>` : ''}
    ${e.related?.length ? `<h3 class="dict-h">Related</h3><ul class="swaps">${list(e.related)}</ul>` : ''}
    ${e.credit?.url && /^https:\/\/[a-z.]*wiktionary\.org\//.test(e.credit.url) ? `<p class="dict-credit">Definition from <a href="${esc(e.credit.url)}" target="_blank" rel="noopener">${esc(e.credit.name || 'Wiktionary')}</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA</a>.</p>` : ''}`;
}

const tagsHtml = (e) =>
  [e?.pos, e?.gender, e?.register && e.register !== 'everyday' ? e.register : ''].filter(Boolean).map((t) => `<span class="pill">${esc(t)}</span>`).join('');

export function openDictionary(word, context = '', { unglow } = {}) {
  word = clean(word).replace(/^[\s,.;:!?«»"“”()]+|[\s,.;:!?«»"“”()]+$/g, ''); // as the server keys it
  const key = dictKey(word);
  const phrase = word.includes(' ');
  const ckey = context ? contextKey(key, context) : '';
  const course = phrase ? { exact: null, seen: [] } : courseEntry(word);
  const say = phrase ? word : word.replace(/['’]$/, 'e');
  const html = `
  <section class="dict" aria-label="Dictionary: ${esc(word)}">
    <header class="dict-top">
      <div class="dict-title">
        <h2 class="dict-word${word.length > 18 ? ' long' : ''}" lang="fr">${esc(word)}</h2>
        <p class="dict-ipa" data-f="ipa"></p>
      </div>
      <div class="dict-tools">
        <button type="button" class="round-btn" data-say="${esc(say)}" aria-label="Hear it">${icon('play')}</button>
        <button type="button" class="round-btn" data-dict="save" aria-label="Save to notebook">${icon('bookmark')}</button>
      </div>
    </header>
    <div class="dict-tags" data-f="tags"></div>
    ${course.exact ? `<p class="dict-course"><span class="pill ok">In your course</span>${esc(course.exact.en)}</p>` : ''}
    ${context ? `<div class="well dict-ctx"><span class="dict-h">In this sentence</span><p>${contextHtml(context, word)}</p></div>` : ''}
    <div data-f="ai"><div class="dict-loading" aria-label="Looking it up"><i></i><i></i><i></i></div></div>
    ${course.seen.length ? `<h3 class="dict-h">Where you've seen it</h3><ul class="swaps">${course.seen.map((x) => `<li><div>${fr(x.fr)}</div><span>${esc(x.en)}${x.where ? ` · ${esc(x.where)}` : ''}</span></li>`).join('')}</ul>` : ''}
    ${phrase ? '' : `<h3 class="dict-h">How well do you know it?</h3>${levelPicker(word)}`}
  </section>`;

  let entry = null;
  if (!phrase) noteLookup(word, course.exact?.en);
  sheet(html, {
    onClose: () => unglow?.(),
    onMount: (el) => {
      el.classList.add('sheet-dict');
      const host = el.querySelector('.dict');
      // noteLookup has just changed it; show the new level.
      const level = host.querySelector('.dict-level');
      if (level) level.outerHTML = levelPicker(word);
      host.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lvl], [data-dict]');
        if (!b) return;
        if (b.dataset.lvl) {
          setWord(word, Number(b.dataset.lvl), 'you', { en: entry?.translations?.[0] });
          host.querySelectorAll('[data-lvl]').forEach((x) => x.setAttribute('aria-checked', x === b));
          toast(`Saved in My words: ${LEVEL_NAME[Number(b.dataset.lvl)].toLowerCase()}.`);
        }
        if (b.dataset.dict === 'save') {
          addToNotebook({ fr: entry?.headword && !phrase ? entry.headword : word, en: (entry?.translations || [course.exact?.en]).filter(Boolean).join(', '), context, source: 'Dictionary' });
          b.classList.add('on');
          toast('Saved to your notebook.');
        }
      });
      const ai = host.querySelector('[data-f="ai"]');
      const show = (e, inContext = '') => {
        entry = { ...e, word };
        if (!host.isConnected) return;
        ai.innerHTML = aiHtml({ ...entry, inContext }, context);
        host.querySelector('[data-f="ipa"]').textContent = e.ipa || '';
        host.querySelector('[data-f="tags"]').innerHTML = tagsHtml(e);
        if (!phrase) setEnglish(word, e.translations?.[0]);
      };
      const fail = (msg, action = '') => host.isConnected && (ai.innerHTML = `<p class="dict-off">${esc(msg)}${action}</p>`);
      lookUp(word, key, context, ckey, show, fail);
    },
  });
}

// This device first, then the shared library, then (only for a word nobody has looked up) the AI.
async function lookUp(word, key, context, ckey, show, fail) {
  const local = await getEntry(key);
  const here = ckey ? await getContext(ckey) : '';
  if (local) {
    show(local.entry, here || '');
    saveEntry(key, local.entry); // you looked it up: keep it
    if (here !== null) return;
  }
  if (!navigator.onLine) {
    if (!local) fail("You're offline and this one isn't saved on your device yet. What the course knows is below.");
    return;
  }
  try {
    const e = await post('/api/define', { word, context }, { quiet: true });
    await saveEntry(key, e);
    if (ckey && e.inContext) await saveContext(ckey, e.inContext);
    show(e, e.inContext);
  } catch (err) {
    if (local) return; // the entry is showing; only the in-this-sentence line is missing
    if (['login', 'trial-ended', 'daily-limit', 'monthly-limit', 'budget'].includes(err.code))
      return fail(`${err.message} We couldn’t find this one in the dictionary. The AI coach can explain it.`, err.code === 'login' ? ' <a class="link" href="#/account" data-close>Create a free account</a>' : '');
    fail(err.message);
  }
}

// --- Keeping the device's dictionary stocked ---------------------------------------------------------

// French that appears on screen (a conversation, a friend's message, a lesson) is looked up in
// the shared library quietly, a batch at a time, so a tap later opens instantly, offline too.
// Library only: this never calls the AI.
export function bindLibrary() {
  const seen = new Set();
  const pending = new Set();
  let timer = null;
  const flush = async () => {
    timer = null;
    if (!navigator.onLine || document.hidden) return schedule(15000);
    const words = [...pending].slice(0, 80);
    words.forEach((w) => pending.delete(w));
    await fetchShared(words);
    if (pending.size) schedule();
  };
  const schedule = (wait = 4000) => (timer ||= setTimeout(flush, wait));
  const collect = (text) => {
    for (const w of tokenize(text)) {
      if (seen.has(w)) continue;
      seen.add(w);
      pending.add(w);
    }
    if (pending.size) schedule();
  };
  const scan = (node) => {
    if (node.nodeType !== 1 || node.closest('.sheet-wrap .dict, input, textarea, [contenteditable]')) return;
    if (node.matches(FRENCH)) return collect(node.textContent);
    node.querySelectorAll(FRENCH).forEach((el) => collect(el.textContent));
  };
  new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach(scan);
  }).observe(document.body, { childList: true, subtree: true });
  scan(document.body);

  const sync = () => syncPopular();
  (window.requestIdleCallback || ((f) => setTimeout(f, 3000)))(sync);
  window.addEventListener('online', sync);
}

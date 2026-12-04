// My words: the learner's own word and phrase library. It fills itself as they learn
// (lessons, chats, lookups, placement) and every entry carries a level: Known, Getting
// there or New to you. Tap a word for its dictionary card; change its level there.

import { ITEM_BY_ID } from '../content.js';
import { state } from '../store.js';
import { wordList, phraseLevel, counts, whyText, LEVEL_NAME, LEVEL_KEY, KNOWN, SOME, NEW } from '../knowledge.js';
import { openDictionary } from '../dictionary.js';
import { esc, fr, on, icon, plural, toast } from '../ui.js';
import { shareWordsSheet, sortSelect } from './social-feed.js';
import { sortWords, filterWords, sourcesIn, SHARE_MAX } from '../word-tools.js';

// The sort and source picked last, kept while the app is open.
const pref = { words: { sort: 'level', source: '' }, phrases: { sort: 'level', source: '' } };

const PAGE = 120;

function phraseList() {
  const out = [];
  const seen = new Set();
  const add = (id, frText, en, source) => {
    if (!frText || seen.has(id)) return;
    const level = phraseLevel(state.cards[id], state.skillEvidence?.[id]);
    if (level == null) return;
    seen.add(id);
    const card = state.cards[id];
    out.push({ id, fr: frText, en, level, at: card?.last || state.skillEvidence?.[id]?.last || 0, source });
  };
  for (const id of new Set([...Object.keys(state.cards), ...Object.keys(state.skillEvidence || {})])) {
    const item = ITEM_BY_ID.get(id);
    if (item) add(id, item.fr, item.en, item.kind === 'word' ? 'Vocabulary' : 'Course');
  }
  for (const n of state.notebook) add(n.id, n.fr, n.en, 'Notebook');
  return out;
}

const ago = (t) => {
  if (!t) return '';
  const d = Math.floor((Date.now() - t) / 86_400_000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short' });
};

export function renderMyWords(head, query) {
  const tab = query?.get('tab') === 'phrases' ? 'phrases' : 'words';
  const words = wordList();
  const phrases = phraseList();
  const list = tab === 'words' ? words : phrases;
  const c = counts(list);
  const canShare = true; // signed out or no friends yet: the share sheet points to inviting one
  const p = pref[tab];
  const sources = sourcesIn(list);
  if (p.source && !sources.some(([k]) => k === p.source)) p.source = '';
  const sourceName = (k) => (tab === 'words' ? whyText(k) || k : k);
  const html = `
  ${head}
  <p class="lede">Every word and phrase you meet lands here, sorted by how well you know it. Double-tap any French word in the app to look it up.</p>
  <div class="mw-tabrow">
  <div class="tabs" role="tablist" aria-label="Words or phrases">
    <a class="tab${tab === 'words' ? ' active' : ''}" role="tab" href="#/library/mine"${tab === 'words' ? ' aria-selected="true"' : ''}>Words · ${words.length}</a>
    <a class="tab${tab === 'phrases' ? ' active' : ''}" role="tab" href="#/library/mine?tab=phrases"${tab === 'phrases' ? ' aria-selected="true"' : ''}>Phrases · ${phrases.length}</a>
  </div>
  ${canShare && list.length ? `<button type="button" class="btn sm wt-select" id="mwpick" aria-pressed="false">${icon('upload')}<span>Share</span></button>` : ''}
  </div>
  <div class="glass stats know-stats" role="group" aria-label="Filter by level">
    ${[KNOWN, SOME, NEW].map((l) => `<button type="button" class="stat know-${LEVEL_KEY[l]}" data-level="${l}" aria-pressed="false"><b>${c[l]}</b><span>${LEVEL_NAME[l]}</span></button>`).join('')}
  </div>
  <div class="search"><span aria-hidden="true">${icon('search')}</span><input type="search" id="mwq" placeholder="Search your ${tab}" aria-label="Search your ${tab}" autocomplete="off" lang="fr"></div>
  ${list.length ? `<div class="word-tools">
    ${sortSelect('mwsort', tab === 'words' ? ['level', 'newest', 'oldest', 'az', 'used'] : ['level', 'newest', 'oldest', 'az'], p.sort)}
    ${sources.length > 1 ? `<label class="pill-select"><select id="mwsrc" aria-label="Where they came from"><option value="">All sources</option>${sources.map(([k, n]) => `<option value="${esc(k)}"${k === p.source ? ' selected' : ''}>${esc(sourceName(k))}</option>`).join('')}</select></label>` : ''}
  </div>` : ''}
  <ul class="know-list" id="mwl"></ul>
  <div class="center-row row-actions"><button type="button" class="btn" id="mwmore" hidden>Show more</button></div>
  ${list.length ? '' : `<p class="empty">${tab === 'words' ? 'Nothing yet. Words arrive as you chat, practise and look things up. A placement conversation fills in the common ones you already know.' : 'Nothing yet. Phrases arrive as you practise and save them.'}</p>`}
  ${tab === 'phrases' && c[NEW] ? `<div class="row-actions"><a class="btn primary" href="#/practice/go">Practise what's due</a></div>` : ''}
  ${canShare ? `<div class="select-bar" id="mwbar" hidden role="region" aria-label="Selected ${tab}">
    <span class="sb-count" aria-live="polite">Tap ${tab} to pick them</span>
    <button type="button" class="link" id="mwall">Select all</button>
    <button type="button" class="btn primary sm" id="mwshare" disabled>Share</button>
  </div>` : ''}`;

  const bind = (root) => {
    const ul = root.querySelector('#mwl');
    const more = root.querySelector('#mwmore');
    const q = root.querySelector('#mwq');
    const sortBox = root.querySelector('#mwsort');
    const srcBox = root.querySelector('#mwsrc');
    const pickBtn = root.querySelector('#mwpick');
    const bar = root.querySelector('#mwbar');
    let level = null;
    let shown = PAGE;
    let picking = false;
    const picked = new Map(); // text → item
    let hits = [];
    const textOf = (x) => x.word || x.fr;
    const syncBar = () => {
      if (!bar) return;
      bar.hidden = !picking;
      bar.querySelector('.sb-count').textContent = picked.size ? `${plural(picked.size, tab === 'words' ? 'word' : 'phrase')} picked` : `Tap ${tab} to pick them`;
      bar.querySelector('#mwshare').disabled = !picked.size;
      const all = hits.length && hits.slice(0, SHARE_MAX).every((x) => picked.has(textOf(x)));
      bar.querySelector('#mwall').textContent = all ? 'Clear' : hits.length > SHARE_MAX ? `Select first ${SHARE_MAX}` : `Select all ${hits.length}`;
    };
    const paint = () => {
      hits = sortWords(filterWords(list, { level, source: p.source, term: q.value }), p.sort);
      ul.classList.toggle('picking', picking);
      ul.innerHTML = hits
        .slice(0, shown)
        .map((x) => {
          const meta = tab === 'words' ? [x.en, whyText(x.why), x.uses > 1 ? `used ${x.uses}×` : '', ago(x.at)] : [x.en, x.source, ago(x.at)];
          const on_ = picking && picked.has(textOf(x));
          return `<li><button type="button" class="know-row${on_ ? ' picked' : ''}" data-word="${esc(textOf(x))}"${picking ? ` aria-pressed="${on_}"` : ''}>
            ${picking ? `<span class="pick-dot" aria-hidden="true">${on_ ? icon('check') : ''}</span>` : ''}
            <span class="know-text"><span class="know-fr">${tab === 'words' ? `<span lang="fr">${esc(x.word)}</span>` : fr(x.fr)}</span><span class="know-meta">${esc(meta.filter(Boolean).join(' · '))}</span></span>
            <span class="know-pill know-${LEVEL_KEY[x.level]}">${LEVEL_NAME[x.level]}</span>
          </button></li>`;
        })
        .join('');
      more.hidden = hits.length <= shown;
      if (!hits.length && list.length) ul.innerHTML = `<li class="empty">No ${tab} match.</li>`;
      syncBar();
    };
    paint();
    q.addEventListener('input', () => ((shown = PAGE), paint()));
    sortBox?.addEventListener('change', () => ((p.sort = sortBox.value), (shown = PAGE), paint()));
    srcBox?.addEventListener('change', () => ((p.source = srcBox.value), (shown = PAGE), paint()));
    more.addEventListener('click', () => ((shown += PAGE), paint()));
    on(root, 'click', '[data-level]', (b) => {
      const l = Number(b.dataset.level);
      level = level === l ? null : l;
      root.querySelectorAll('[data-level]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.level) === level)));
      shown = PAGE;
      paint();
    });
    const setPicking = (v) => {
      picking = v;
      if (!v) picked.clear();
      pickBtn?.setAttribute('aria-pressed', String(v));
      if (pickBtn) pickBtn.querySelector('span').textContent = v ? 'Done' : 'Share';
      document.body.classList.toggle('has-select-bar', v);
      paint();
    };
    pickBtn?.addEventListener('click', () => setPicking(!picking));
    on(ul, 'click', '.know-row', (b) => {
      if (!picking) return openDictionary(b.dataset.word, tab === 'phrases' ? b.dataset.word : '');
      const k = b.dataset.word;
      if (picked.has(k)) picked.delete(k);
      else if (picked.size >= SHARE_MAX) return toast(`That’s ${SHARE_MAX}: share these first.`);
      else picked.set(k, hits.find((x) => textOf(x) === k) || { fr: k });
      paint();
    });
    root.querySelector('#mwall')?.addEventListener('click', () => {
      const first = hits.slice(0, SHARE_MAX);
      if (first.length && first.every((x) => picked.has(textOf(x)))) picked.clear();
      else {
        picked.clear();
        for (const x of first) picked.set(textOf(x), x);
      }
      paint();
    });
    root.querySelector('#mwshare')?.addEventListener('click', () =>
      shareWordsSheet({ words: [...picked.values()], onSent: () => setPicking(false) }),
    );
    // Leaving the page takes the bar with it.
    window.addEventListener('hashchange', () => document.body.classList.remove('has-select-bar'), { once: true });
  };
  return { html, bind };
}

export const myWordsSub = () => {
  const words = wordList();
  return words.length ? `${plural(words.length, 'word')} · ${counts(words)[KNOWN]} known` : 'Fills up as you learn';
};

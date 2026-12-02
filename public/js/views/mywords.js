// My words: the learner's own word and phrase library. It fills itself as they learn
// (lessons, chats, lookups, placement) and every entry carries a level: Known, Getting
// there or New to you. Tap a word for its dictionary card; change its level there.

import { ITEM_BY_ID } from '../content.js';
import { state } from '../store.js';
import { wordList, phraseLevel, counts, whyText, LEVEL_NAME, LEVEL_KEY, KNOWN, SOME, NEW } from '../knowledge.js';
import { openDictionary } from '../dictionary.js';
import { esc, fr, on, icon, plural } from '../ui.js';
import { account } from '../account.js';
import { social } from '../social.js';
import { shareWordsSheet } from './social-feed.js';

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
  const html = `
  ${head}
  <p class="lede">Every word and phrase you meet lands here, sorted by how well you know it. Double-tap any French word in the app to look it up.</p>
  ${account.user && social.friends.length + (social.groups?.length || 0) ? `<div class="head-actions"><button type="button" class="btn" data-act="share-my-words">${icon('upload')}Share words with a friend</button></div>` : ''}
  <div class="tabs" role="tablist" aria-label="Words or phrases">
    <a class="tab${tab === 'words' ? ' active' : ''}" role="tab" href="#/library/mine"${tab === 'words' ? ' aria-selected="true"' : ''}>Words · ${words.length}</a>
    <a class="tab${tab === 'phrases' ? ' active' : ''}" role="tab" href="#/library/mine?tab=phrases"${tab === 'phrases' ? ' aria-selected="true"' : ''}>Phrases · ${phrases.length}</a>
  </div>
  <div class="glass stats know-stats" role="group" aria-label="Filter by level">
    ${[KNOWN, SOME, NEW].map((l) => `<button type="button" class="stat know-${LEVEL_KEY[l]}" data-level="${l}" aria-pressed="false"><b>${c[l]}</b><span>${LEVEL_NAME[l]}</span></button>`).join('')}
  </div>
  <div class="search"><span aria-hidden="true">${icon('search')}</span><input type="search" id="mwq" placeholder="Search your ${tab}" aria-label="Search your ${tab}" autocomplete="off" lang="fr"></div>
  <ul class="know-list" id="mwl"></ul>
  <div class="center-row row-actions"><button type="button" class="btn" id="mwmore" hidden>Show more</button></div>
  ${list.length ? '' : `<p class="empty">${tab === 'words' ? 'Nothing yet. Words arrive as you chat, practise and look things up. A placement conversation fills in the common ones you already know.' : 'Nothing yet. Phrases arrive as you practise and save them.'}</p>`}
  ${tab === 'phrases' && c[NEW] ? `<div class="row-actions"><a class="btn primary" href="#/practice/go">Practise what's due</a></div>` : ''}`;

  const bind = (root) => {
    root.querySelector('[data-act="share-my-words"]')?.addEventListener('click', () => shareWordsSheet());
    const ul = root.querySelector('#mwl');
    const more = root.querySelector('#mwmore');
    const q = root.querySelector('#mwq');
    let level = null;
    let shown = PAGE;
    const sorted = [...list].sort((a, b) => (a.level - b.level) || (b.at || 0) - (a.at || 0));
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const paint = () => {
      const term = norm(q.value.trim());
      const hits = sorted.filter((x) => (level == null || x.level === level) && (!term || norm(`${x.word || x.fr} ${x.en}`).includes(term)));
      ul.innerHTML = hits
        .slice(0, shown)
        .map((x) => {
          const meta = tab === 'words' ? [x.en, whyText(x.why), x.uses > 1 ? `used ${x.uses}×` : '', ago(x.at)] : [x.en, x.source, ago(x.at)];
          return `<li><button type="button" class="know-row" data-word="${esc(x.word || x.fr)}">
            <span class="know-text"><span class="know-fr">${tab === 'words' ? `<span lang="fr">${esc(x.word)}</span>` : fr(x.fr)}</span><span class="know-meta">${esc(meta.filter(Boolean).join(' · '))}</span></span>
            <span class="know-pill know-${LEVEL_KEY[x.level]}">${LEVEL_NAME[x.level]}</span>
          </button></li>`;
        })
        .join('');
      more.hidden = hits.length <= shown;
      if (!hits.length && list.length) ul.innerHTML = `<li class="empty">No ${tab} match.</li>`;
    };
    paint();
    q.addEventListener('input', () => ((shown = PAGE), paint()));
    more.addEventListener('click', () => ((shown += PAGE), paint()));
    on(root, 'click', '[data-level]', (b) => {
      const l = Number(b.dataset.level);
      level = level === l ? null : l;
      root.querySelectorAll('[data-level]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.level) === level)));
      shown = PAGE;
      paint();
    });
    on(ul, 'click', '.know-row', (b) => openDictionary(b.dataset.word, tab === 'phrases' ? b.dataset.word : ''));
  };
  return { html, bind };
}

export const myWordsSub = () => {
  const words = wordList();
  return words.length ? `${plural(words.length, 'word')} · ${counts(words)[KNOWN]} known` : 'Fills up as you learn';
};

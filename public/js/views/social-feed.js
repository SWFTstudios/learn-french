// Friends, together: what friends have been up to (the activity feed), a friend's profile with
// their words, sharing words with friends, and group chats.
//
//   #/feed             your friends' activity (and yours): XP, new words, levels, streaks
//   #/friend/<room>    a friend: their progress, recent activity and words (if they share them)
//
// Everything here comes from the Worker, which only ever returns a learner's activity and words
// to people who are their friends right now, and only while they share them (src/feed.js).

import { account, onAccount } from '../account.js';
import { social, refreshFriends, socialApi, socialError } from '../social.js';
import { state, addToNotebook, today } from '../store.js';
import { wordList, LEVEL_NAME, LEVEL_KEY } from '../knowledge.js';
import { esc, on, icon, hueStyle, toast, sheet, plural } from '../ui.js';
import { personAvatar, hueOf } from '../profile.js';
import { markActivitySeen } from '../chat-tabs.js';
import { SORTS, SHARE_MAX, sortWords, filterWords, toShare } from '../word-tools.js';

// A person's avatar: pass their name, or the friend (name and photo).
export const avatar = (who, cls = '') => personAvatar(typeof who === 'string' ? { name: who } : who, cls);
export const groupAvatar = (name, cls = '') => `<span class="avatar group-av${cls ? ` ${cls}` : ''}" style="${hueStyle(hueOf(name))}" aria-hidden="true">${icon('dialogue')}</span>`;

const accountReady = () =>
  account.ready
    ? Promise.resolve()
    : new Promise((resolve) => {
        const off = onAccount(() => account.ready && (off(), resolve()));
      });

export function ago(ts) {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 2 * 86400) return 'yesterday';
  return new Date(ts).toLocaleDateString('en', { day: 'numeric', month: 'short' });
}

// --- The activity feed ---------------------------------------------------------------------------

const KIND_ICON = { xp: 'sparkle', words: 'book', level: 'target', streak: 'flame' };

export function activityText(item) {
  const who = `<strong>${esc(item.name)}</strong>`;
  if (item.kind === 'xp') return `${who} earned <b class="act-xp">+${item.xp} xp</b>`;
  if (item.kind === 'words') return `${who} ${item.mine ? 'now know' : 'now knows'} ${plural(item.n, 'new word')}`;
  if (item.kind === 'level') return `${who} reached <b class="act-lvl">${esc(item.level || '')}</b>`;
  if (item.kind === 'streak') return `${who} ${item.mine ? 'are' : 'is'} on a <b>${item.days}-day streak</b>`;
  return who;
}

function cheerHtml(item) {
  if (item.mine) {
    if (!item.cheers) return '';
    const names = item.cheeredBy?.length ? item.cheeredBy.join(', ') : plural(item.cheers, 'friend');
    return `<span class="act-cheered">${icon('sparkle')}<span>Bravo from ${esc(names)}</span></span>`;
  }
  return `<button type="button" class="act-cheer${item.cheered ? ' on' : ''}" data-cheer="${esc(item.id)}" aria-pressed="${item.cheered}">${icon('sparkle')}<span>${item.cheered ? 'Bravo sent' : 'Bravo'}</span>${item.cheers ? `<b>${item.cheers}</b>` : ''}</button>`;
}

export function feedItemHtml(item) {
  const words = item.kind === 'words' && item.words?.length ? `<div class="chips act-words">${item.words.map((w) => `<span class="chip sm" lang="fr">${esc(w)}</span>`).join('')}</div>` : '';
  const friend = item.room ? social.friends.find((f) => f.room === item.room) : null;
  const who = item.mine
    ? social.me?.photo
      ? avatar(social.me)
      : `<span class="avatar act-me" aria-hidden="true">${icon('user')}</span>`
    : item.room
      ? `<a href="#/friend/${encodeURIComponent(item.room)}" aria-label="${esc(item.name)}’s profile">${avatar(friend || item.name)}</a>`
      : avatar(item.name);
  return `<li class="act-item act-${esc(item.kind)}" data-id="${esc(item.id)}">
    ${who}
    <div class="act-body">
      <p>${activityText(item)} <span class="act-ic" aria-hidden="true">${icon(KIND_ICON[item.kind] || 'sparkle')}</span></p>
      ${words}
      <div class="act-foot"><time>${esc(ago(item.at))}</time>${cheerHtml(item)}</div>
    </div>
  </li>`;
}

export const feedListHtml = (items, empty = 'Nothing yet. When friends practise, it shows up here.') => (items.length ? `<ul class="act-list">${items.map(feedItemHtml).join('')}</ul>` : `<p class="empty">${esc(empty)}</p>`);

export async function loadFeed(room) {
  const data = await socialApi(`/api/feed?today=${today()}${room ? `&room=${encodeURIComponent(room)}` : ''}`, { method: 'GET' });
  return data.items || [];
}

// Cheer buttons inside `root`; `items` is the list currently shown (updated in place).
export function bindCheers(root, getItems, repaint) {
  on(root, 'click', '[data-cheer]', async (b) => {
    const item = getItems().find((i) => i.id === b.dataset.cheer);
    if (!item || b.disabled) return;
    b.disabled = true;
    const next = !item.cheered;
    try {
      const res = await socialApi('/api/feed/cheer', { body: { id: item.id, on: next } });
      Object.assign(item, { cheered: res.cheered, cheers: res.cheers });
      if (next) toast(`Bravo sent to ${item.name}.`);
    } catch (err) {
      toast(socialError(err));
    }
    repaint();
  });
}

// The small card at the top of Chat → Friends: the latest few things friends did.
export function feedCardHtml(items) {
  const friendsOnly = (items || []).filter((i) => !i.mine).slice(0, 4);
  return `<section class="card act-card">
    <div class="act-card-head"><h3>${icon('sparkle')}Friends’ activity</h3><a class="link" href="#/feed">See all</a></div>
    ${items == null ? '<p class="muted">Loading…</p>' : feedListHtml(friendsOnly, 'When friends practise, their XP, new words and streaks show up here.')}
  </section>`;
}

// The feed cut into days ("Today", "Yesterday", "Monday 1 Dec"), newest first.
export function feedGroupsHtml(items) {
  const groups = new Map();
  for (const i of items) {
    const d = new Date(i.at);
    const key = d.toDateString() === new Date().toDateString() ? 'Today' : d.toDateString() === new Date(Date.now() - 86_400_000).toDateString() ? 'Yesterday' : d.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'short' });
    groups.set(key, [...(groups.get(key) || []), i]);
  }
  return items.length
    ? [...groups].map(([day, list]) => `<h2 class="section-title">${esc(day)}</h2>${feedListHtml(list)}`).join('')
    : `<p class="empty">Nothing yet. Activity appears as you and your friends practise (with sharing on).</p><div class="row-actions"><a class="btn" href="#/chat?with=messages">${icon('dialogue')}Back to messages</a></div>`;
}

// Chat → Activity: what you and your friends have practised in the last two weeks. Opening it
// counts as having seen it (the badge on the tab and the line on Messages go away).
export function activityHalf() {
  const html = `<p class="half-note">What you and your friends have practised in the last two weeks. Only friends see it, and only while you share your progress. Tap <b>Bravo</b> to cheer someone on.</p><div id="actBody"><p class="muted">Loading…</p></div>`;
  const bind = (root) => {
    const box = root.querySelector('#actBody');
    let items = social.feed || [];
    let dead = false;
    const paint = () => (box.innerHTML = feedGroupsHtml(items));
    bindCheers(box, () => items, paint);
    if (social.feed) {
      paint();
      markActivitySeen();
    }
    accountReady().then(() => {
      if (dead) return;
      if (!account.user) {
        box.innerHTML = `<section class="card"><p>Log in to see what your friends are up to.</p><a class="btn primary" href="#/account">Log in</a></section>`;
        return;
      }
      loadFeed()
        .then((list) => {
          if (dead || !box.isConnected) return;
          items = social.feed = list;
          paint();
          markActivitySeen();
        })
        .catch((err) => !dead && !social.feed && (box.innerHTML = `<p class="empty">${esc(socialError(err))}</p>`));
    });
    return () => (dead = true);
  };
  return { html, bind };
}

export function renderFeed() {
  const html = `
  <a href="#/chat?with=messages" class="back">${icon('back')}Chat</a>
  <header class="page-head"><p class="eyebrow">Friends</p><h1>Activity</h1>
    <p class="lede">What you and your friends have practised in the last two weeks. Only friends see it, and only while you share your progress.</p></header>
  <div id="feedBody"><p class="muted">Loading…</p></div>`;
  const bind = async (root) => {
    const box = root.querySelector('#feedBody');
    await accountReady();
    if (!account.user) {
      box.innerHTML = `<section class="card"><p>Log in to see what your friends are up to.</p><a class="btn primary" href="#/account">Log in</a></section>`;
      return;
    }
    let items = [];
    const paint = () => (box.innerHTML = feedGroupsHtml(items));
    bindCheers(box, () => items, paint);
    try {
      items = await loadFeed();
      social.feed = items;
      paint();
      markActivitySeen();
    } catch (err) {
      box.innerHTML = `<p class="empty">${esc(socialError(err))}</p>`;
    }
  };
  return { html, bind };
}

// --- A friend's profile ---------------------------------------------------------------------------

const PAGE = 80;

export function renderFriendProfile(roomId, { progressPanelHtml }) {
  const friend = social.friends.find((f) => f.room === roomId);
  const html = `
  <a href="#/friends/${encodeURIComponent(roomId)}" class="back">${icon('back')}Conversation</a>
  <div id="profile"><p class="muted">Loading…</p></div>`;
  const bind = async (root) => {
    const box = root.querySelector('#profile');
    await accountReady();
    if (!account.user) {
      box.innerHTML = `<section class="card"><p>Log in to see your friends.</p><a class="btn primary" href="#/account">Log in</a></section>`;
      return;
    }
    if (!social.ready) await refreshFriends();
    const f = social.friends.find((x) => x.room === roomId) || friend;
    if (!f) {
      box.innerHTML = `<p class="empty">This friend isn’t in your list any more.</p>`;
      return;
    }
    const since = f.since ? new Date(f.since).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    box.innerHTML = `
      <section class="profile-hero">
        ${avatar(f, 'xl')}
        <h1>${esc(f.name)}</h1>
        ${f.username ? `<p class="fp-user">@${esc(f.username)}</p>` : ''}
        ${since ? `<p class="muted">Friends since ${esc(since)}</p>` : ''}
      </section>
      ${progressPanelHtml(f, f.progress, null, { head: false })}
      <div class="row-actions profile-acts">
        <a class="btn primary" href="#/friends/${encodeURIComponent(roomId)}">${icon('dialogue')}Message</a>
        <button class="btn" data-act="share-words">${icon('upload')}Share words with ${esc(f.name)}</button>
      </div>
      <h2 class="section-title">Recent activity</h2>
      <div id="pfFeed"><p class="muted">Loading…</p></div>
      <h2 class="section-title" id="pfWordsTitle">${esc(f.name)}’s words</h2>
      <div id="pfWords"><p class="muted">Loading…</p></div>`;
    on(box, 'click', '[data-act="share-words"]', () => shareWordsSheet({ to: { room: roomId, name: f.name } }));

    // Activity
    let items = [];
    const feedBox = box.querySelector('#pfFeed');
    const paintFeed = () => (feedBox.innerHTML = feedListHtml(items, `Nothing in the last two weeks${f.progress ? '' : `, or ${f.name} keeps their progress private`}.`));
    bindCheers(feedBox, () => items, paintFeed);
    loadFeed(roomId)
      .then((list) => ((items = list), paintFeed()))
      .catch((err) => (feedBox.innerHTML = `<p class="empty">${esc(socialError(err))}</p>`));

    // Words
    const wordsBox = box.querySelector('#pfWords');
    let data;
    try {
      data = await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/words`, { method: 'GET' });
    } catch (err) {
      wordsBox.innerHTML = `<p class="empty">${esc(socialError(err))}</p>`;
      return;
    }
    if (!data.words) {
      wordsBox.innerHTML = `<p class="empty">${esc(f.name)} keeps their words private.</p>`;
      return;
    }
    box.querySelector('#pfWordsTitle').textContent = `${f.name}’s words · ${data.total}`;
    const mine = new Set(wordList().map((w) => w.word));
    const inNotebook = () => new Set(state.notebook.map((n) => n.fr.toLowerCase()));
    let level = null;
    let shown = PAGE;
    wordsBox.innerHTML = `
      <p class="muted">${data.total > data.words.length ? `The ${data.words.length} words ${esc(f.name)} met most recently. ` : ''}Tap <b>+</b> to add one to your notebook and practise it.</p>
      <div class="chips pf-levels" role="group" aria-label="Filter by level">${[2, 1, 0].map((l) => `<button type="button" class="chip know-${LEVEL_KEY[l]}" data-level="${l}" aria-pressed="false">${LEVEL_NAME[l]}</button>`).join('')}</div>
      <div class="search"><span aria-hidden="true">${icon('search')}</span><input type="search" id="pfq" placeholder="Search ${esc(f.name)}’s words" aria-label="Search their words" autocomplete="off" lang="fr"></div>
      <div class="word-tools">
        ${sortSelect('pfsort', ['level', 'newest', 'az'], 'newest')}
        <button type="button" class="btn sm" id="pfall" hidden>${icon('plus')}<span></span></button>
      </div>
      <ul class="know-list pf-words" id="pfl"></ul>
      <div class="center-row row-actions"><button type="button" class="btn" id="pfmore" hidden>Show more</button></div>`;
    const ul = wordsBox.querySelector('#pfl');
    const q = wordsBox.querySelector('#pfq');
    const more = wordsBox.querySelector('#pfmore');
    const sortBox = wordsBox.querySelector('#pfsort');
    const addAll = wordsBox.querySelector('#pfall');
    let hits = [];
    const paint = () => {
      const nb = inNotebook();
      hits = sortWords(filterWords(data.words, { level, term: q.value }), sortBox.value);
      const missing = hits.filter((w) => !nb.has(w.w.toLowerCase())).length;
      addAll.hidden = !missing;
      addAll.querySelector('span').textContent = level == null && !q.value.trim() ? `Add all ${missing} to my notebook` : `Add these ${missing} to my notebook`;
      ul.innerHTML = hits
        .slice(0, shown)
        .map((w) => {
          const have = nb.has(w.w.toLowerCase());
          return `<li class="pf-row"><span class="know-text"><span class="know-fr"><span lang="fr">${esc(w.w)}</span>${mine.has(w.w) ? '<span class="pf-also">you too</span>' : ''}</span><span class="know-meta">${esc(w.en || '')}</span></span>
            <span class="know-pill know-${LEVEL_KEY[w.level] || 'some'}">${LEVEL_NAME[w.level] || ''}</span>
            <button type="button" class="icon-btn pf-add${have ? ' done' : ''}" data-add-word="${esc(w.w)}" data-en="${esc(w.en || '')}" aria-label="${have ? 'In your notebook' : `Add ${esc(w.w)} to your notebook`}"${have ? ' disabled' : ''}>${icon(have ? 'check' : 'plus')}</button></li>`;
        })
        .join('');
      if (!hits.length) ul.innerHTML = '<li class="empty">No words match.</li>';
      more.hidden = hits.length <= shown;
    };
    paint();
    q.addEventListener('input', () => ((shown = PAGE), paint()));
    sortBox.addEventListener('change', () => ((shown = PAGE), paint()));
    more.addEventListener('click', () => ((shown += PAGE), paint()));
    on(wordsBox, 'click', '[data-level]', (b) => {
      const l = Number(b.dataset.level);
      level = level === l ? null : l;
      wordsBox.querySelectorAll('[data-level]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.level) === level)));
      paint();
    });
    // Everything the current filter shows, in one go (the + on each row still adds one).
    addAll.addEventListener('click', () => {
      addSharedWords(hits.map((w) => ({ fr: w.w, en: w.en || '' })), f.name, `From ${f.name}’s words`);
      paint();
    });
    on(wordsBox, 'click', '[data-add-word]', (b) => {
      addToNotebook({ fr: b.dataset.addWord, en: b.dataset.en, source: `From ${f.name}’s words` });
      toast('Added to your notebook.');
      paint();
    });
  };
  return { html, bind };
}

// A small "Sort" menu for a word list. `keys`: which of SORTS to offer.
export const sortSelect = (id, keys, value = keys[0]) =>
  `<label class="pill-select"><span>Sort</span><select id="${id}" aria-label="Sort">${keys.map((k) => `<option value="${k}"${k === value ? ' selected' : ''}>${SORTS[k]}</option>`).join('')}</select></label>`;

// --- Sharing words ---------------------------------------------------------------------------

// Words someone shared in a conversation: add them all (or one) to your notebook.
export function addSharedWords(words, from, source = `Shared by ${from}`) {
  let n = 0;
  const have = new Set(state.notebook.map((x) => x.fr.toLowerCase()));
  for (const w of words) {
    if (have.has(String(w.fr).toLowerCase())) continue;
    have.add(String(w.fr).toLowerCase());
    if (addToNotebook({ fr: w.fr, en: w.en || '', source })) n += 1;
  }
  toast(n ? `${plural(n, 'word')} added to your notebook. Practise them in Practice → My notebook.` : 'They’re already in your notebook.');
  return n;
}

export function wordShareHtml(m, fromName) {
  const shown = m.words.slice(0, 6);
  const have = new Set(state.notebook.map((x) => x.fr.toLowerCase()));
  const allIn = m.words.every((w) => have.has(String(w.fr).toLowerCase()));
  return `<div class="word-share">
    <span class="ws-head">${icon('book')}<span><strong>${esc(m.title || (m.mine ? 'Words you shared' : `Words from ${fromName}`))}</strong><small>${plural(m.words.length, 'word')} to learn</small></span></span>
    <ul class="ws-list">${shown.map((w) => `<li><strong lang="fr">${esc(w.fr)}</strong>${w.en ? `<span>${esc(w.en)}</span>` : ''}</li>`).join('')}</ul>
    ${m.words.length > shown.length ? `<button type="button" class="link ws-more" data-ws-all="${esc(m.id)}">See all ${m.words.length}</button>` : ''}
    ${m.mine ? '' : `<button type="button" class="btn sm${allIn ? ' done' : ' primary'}" data-ws-add="${esc(m.id)}"${allIn ? ' disabled' : ''}>${allIn ? `${icon('check')}In your notebook` : `${icon('plus')}Add to my notebook`}</button>`}
  </div>`;
}

export function openWordShare(m, fromName, onAdded) {
  sheet(`<h3>${esc(m.title || `Words from ${fromName}`)}</h3><p class="muted">${plural(m.words.length, 'word')}${m.mine ? ', shared by you' : `, shared by ${esc(fromName)}`}.</p>
    <ul class="ws-list ws-sheet">${m.words.map((w) => `<li><strong lang="fr">${esc(w.fr)}</strong>${w.en ? `<span>${esc(w.en)}</span>` : ''}</li>`).join('')}</ul>
    ${m.mine ? '' : `<div class="row-actions"><button class="btn primary" data-ws-sheet-add>${icon('plus')}Add all to my notebook</button></div>`}`, {
    onMount: (s, close) =>
      s.querySelector('[data-ws-sheet-add]')?.addEventListener('click', () => {
        addSharedWords(m.words, fromName);
        close();
        onAdded?.();
      }),
  });
}

// Pick words from your notebook or My words and share them with friends and groups.
// `to`: { room, name } to send straight there; without it, the sheet asks who to send to
// (one or several: each gets the same list). `words`: a selection made already (My words in
// select mode), so the sheet skips straight to who gets it.
export function shareWordsSheet({ to = null, words: preset = null, onSent } = {}) {
  const notebook = state.notebook.map((n) => ({ fr: n.fr, en: n.en || '' }));
  const words = wordList()
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, 300)
    .map((w) => ({ fr: w.word, en: w.en || '' }));
  let tab = notebook.length ? 'notebook' : 'words';
  const picked = new Map(); // fr → { fr, en }
  for (const w of toShare(preset || [])) picked.set(w.fr, w);
  const targets = [...social.friends.map((f) => ({ room: f.room, name: f.name, who: f })), ...(social.groups || []).map((g) => ({ room: g.room, name: g.name, group: true }))];
  const chosen = new Set(to ? [to.room] : []); // rooms
  if (!preset && !notebook.length && !words.length) {
    sheet(`<h3>Share words</h3><p class="muted">Your notebook and My words are empty so far. Words arrive as you chat, practise and look things up.</p>`);
    return;
  }
  if (!to && !targets.length) {
    sheet(`<h3>Share words</h3><p class="muted">Add a friend first, then you can share words with them.</p><div class="row-actions"><a class="btn primary" href="#/chat?with=messages" data-close>Invite a friend</a></div>`);
    return;
  }
  const pickerHtml = preset
    ? `<div class="ws-chosen" aria-label="Words to share">${[...picked.values()].slice(0, 24).map((w) => `<span class="chip" lang="fr">${esc(w.fr)}</span>`).join('')}${picked.size > 24 ? `<span class="chip muted">+${picked.size - 24} more</span>` : ''}</div>`
    : `<div class="tabs" role="tablist">
      <button type="button" class="tab" data-tab="notebook" role="tab">Notebook · ${notebook.length}</button>
      <button type="button" class="tab" data-tab="words" role="tab">My words · ${words.length}</button>
    </div>
    <div class="search"><span aria-hidden="true">${icon('search')}</span><input type="search" id="wsq" placeholder="Search" aria-label="Search" autocomplete="off" lang="fr"></div>
    <ul class="ws-pick" id="wsl"></ul>`;
  const html = `<h3>${preset ? `Share ${plural(picked.size, 'word')}` : 'Share words'}${to ? ` with ${esc(to.name)}` : ''}</h3>
    <p class="muted">${preset ? 'They can add them to their notebook with one tap.' : `Pick up to ${SHARE_MAX}. They can add them to their notebook with one tap.`}</p>
    ${to ? '' : `<p class="ws-label">Send to</p><ul class="ws-pick friend-pick ws-targets">${targets.map((t) => `<li><label><input type="checkbox" data-target="${esc(t.room)}">${t.group ? groupAvatar(t.name, 'sm') : avatar(t.who, 'sm')}<span><strong>${esc(t.name)}</strong>${t.group ? '<small>Group</small>' : ''}</span></label></li>`).join('')}</ul>`}
    ${pickerHtml}
    <label class="ws-title">Title (optional)<input id="wsTitle" maxlength="60" placeholder="e.g. Au café" autocomplete="off"></label>
    <div class="row-actions"><button class="btn primary" id="wsSend" disabled>Share</button><span class="muted" id="wsCount">Nothing picked yet</span></div>`;
  sheet(html, {
    onMount: (s, close) => {
      const ul = s.querySelector('#wsl');
      const q = s.querySelector('#wsq');
      const send = s.querySelector('#wsSend');
      const count = s.querySelector('#wsCount');
      const ready = () => {
        const who = chosen.size > 1 ? ` · ${chosen.size} people and groups` : '';
        count.textContent = picked.size ? `${plural(picked.size, 'word')}${who}` : 'Nothing picked yet';
        send.disabled = !picked.size || !chosen.size;
      };
      const paint = () => {
        if (!ul) return ready();
        s.querySelectorAll('[data-tab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.tab === tab);
          b.setAttribute('aria-selected', String(b.dataset.tab === tab));
        });
        const list = tab === 'notebook' ? notebook : words;
        const hits = filterWords(list, { term: q.value }).slice(0, 150);
        ul.innerHTML = hits.length
          ? hits.map((w) => `<li><label><input type="checkbox" data-pick="${esc(w.fr)}" data-en="${esc(w.en)}"${picked.has(w.fr) ? ' checked' : ''}><span><strong lang="fr">${esc(w.fr)}</strong>${w.en ? `<small>${esc(w.en)}</small>` : ''}</span></label></li>`).join('')
          : `<li class="empty">${list.length ? 'No matches.' : tab === 'notebook' ? 'Your notebook is empty.' : 'No words yet.'}</li>`;
        ready();
      };
      paint();
      on(s, 'click', '[data-tab]', (b) => ((tab = b.dataset.tab), paint()));
      q?.addEventListener('input', paint);
      s.querySelector('.ws-targets')?.addEventListener('change', (e) => {
        const box = e.target.closest('[data-target]');
        if (!box) return;
        box.checked ? chosen.add(box.dataset.target) : chosen.delete(box.dataset.target);
        ready();
      });
      ul?.addEventListener('change', (e) => {
        const box = e.target.closest('[data-pick]');
        if (!box) return;
        if (box.checked) {
          if (picked.size >= SHARE_MAX) {
            box.checked = false;
            return toast(`That’s ${SHARE_MAX} words: share these first.`);
          }
          picked.set(box.dataset.pick, { fr: box.dataset.pick, en: box.dataset.en });
        } else picked.delete(box.dataset.pick);
        ready();
      });
      send.addEventListener('click', async () => {
        send.disabled = true;
        const rooms = to ? [to] : targets.filter((t) => chosen.has(t.room));
        const body = { kind: 'words', title: s.querySelector('#wsTitle').value, words: [...picked.values()] };
        const sent = [];
        let failed = null;
        // One message per person or group, one after another (each room has its own checks).
        for (const t of rooms) {
          try {
            sent.push([t, (await socialApi(`/api/rooms/${encodeURIComponent(t.room)}/messages`, { body })).message]);
          } catch (err) {
            failed = failed || [t, err];
          }
        }
        if (!sent.length) {
          toast(socialError(failed[1]));
          send.disabled = false;
          return;
        }
        close();
        const names = sent.length === 1 ? sent[0][0].name : `${sent.length} friends and groups`;
        toast(`Shared ${plural(picked.size, 'word')} with ${names}.${failed ? ` Couldn’t send to ${failed[0].name}.` : ''}`);
        if (onSent) sent.forEach(([, m]) => onSent(m));
        else if (sent.length === 1 && !preset) location.hash = `#/friends/${encodeURIComponent(sent[0][0].room)}`;
      });
    },
  });
}

// --- Groups ---------------------------------------------------------------------------------

// Pick some of your friends: used to start a group and to add people to one.
function friendPicker(friends, picked) {
  return `<ul class="ws-pick friend-pick">${friends.map((f) => `<li><label><input type="checkbox" data-friend="${esc(f.room)}"${picked.has(f.room) ? ' checked' : ''}>${avatar(f, 'sm')}<span><strong>${esc(f.name)}</strong></span></label></li>`).join('')}</ul>`;
}

export function newGroupSheet() {
  if (!social.friends.length) {
    sheet(`<h3>Start a group</h3><p class="muted">Groups are for your friends. Invite someone first, then start a group once they’ve accepted.</p>`);
    return;
  }
  const picked = new Set();
  sheet(`<h3>Start a group</h3>
    <p class="muted">Chat in French with a few friends at once. Everyone in it can add their own friends.</p>
    <form class="settings" id="groupForm" novalidate>
      <label>Group name<input name="name" maxlength="40" required placeholder="e.g. Club de français" autocomplete="off"></label>
      <p class="muted">Who’s in it?</p>
      ${friendPicker(social.friends, picked)}
      <p class="form-error" role="alert"></p>
      <button class="btn primary" type="submit" disabled>Start the group</button>
    </form>`, {
    onMount: (s, close) => {
      const form = s.querySelector('#groupForm');
      const btn = form.querySelector('button[type=submit]');
      const ready = () => (btn.disabled = !picked.size || !form.name.value.trim());
      form.addEventListener('input', ready);
      form.addEventListener('change', (e) => {
        const box = e.target.closest('[data-friend]');
        if (box) box.checked ? picked.add(box.dataset.friend) : picked.delete(box.dataset.friend);
        ready();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        btn.disabled = true;
        try {
          const res = await socialApi('/api/groups', { body: { name: form.name.value, members: [...picked] } });
          close();
          await refreshFriends();
          location.hash = `#/friends/${encodeURIComponent(res.room)}`;
        } catch (err) {
          form.querySelector('.form-error').textContent = socialError(err);
          ready();
        }
      });
    },
  });
}

// The options of a group: who's in it, rename, add friends, leave.
export function groupMenu(roomId, group, { onChange, onLeft }) {
  const inIt = new Set(group.members.filter((m) => !m.me).map((m) => m.name));
  const addable = social.friends.filter((f) => !inIt.has(f.name));
  sheet(`<h3>${esc(group.name)}</h3>
    <p class="muted">${plural(group.members.length, 'person', 'people')} in this group. Your XP stays private; everyone in it sees your messages and, unless you turn that off, the language tips on them.</p>
    <ul class="member-list">${group.members.map((m) => `<li>${m.me ? `<span class="avatar sm act-me" aria-hidden="true">${icon('user')}</span>` : avatar(m.name, 'sm')}<span>${esc(m.name)}</span></li>`).join('')}</ul>
    <div class="list">
      ${addable.length ? `<button class="list-row" data-g="add"><div><strong>Add friends</strong><span>Only people who are your friends.</span></div>${icon('plus', 'chev')}</button>` : ''}
      <button class="list-row" data-g="rename"><div><strong>Rename the group</strong><span>Everyone sees the new name.</span></div>${icon('pen', 'chev')}</button>
      <button class="list-row danger" data-g="leave"><div><strong>Leave the group</strong><span>You stop getting its messages. Someone can add you back.</span></div></button>
    </div>`, {
    onMount: (s, close) =>
      on(s, 'click', '[data-g]', async (b) => {
        const act = b.dataset.g;
        if (act === 'leave') {
          if (!confirm(`Leave “${group.name}”?`)) return;
          try {
            await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/leave`);
            close();
            await refreshFriends();
            toast('You left the group.');
            onLeft?.();
          } catch (err) {
            toast(socialError(err));
          }
        }
        if (act === 'rename') {
          close();
          sheet(`<h3>Rename the group</h3><form class="settings" id="renameForm"><label>Group name<input name="name" maxlength="40" required value="${esc(group.name)}" autocomplete="off"></label><p class="form-error" role="alert"></p><button class="btn primary" type="submit">Save</button></form>`, {
            onMount: (s2, close2) =>
              s2.querySelector('#renameForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                  await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/rename`, { body: { name: e.target.name.value } });
                  close2();
                  refreshFriends();
                  onChange?.();
                } catch (err) {
                  e.target.querySelector('.form-error').textContent = socialError(err);
                }
              }),
          });
        }
        if (act === 'add') {
          close();
          const picked = new Set();
          sheet(`<h3>Add friends to ${esc(group.name)}</h3>${friendPicker(addable, picked)}<div class="row-actions"><button class="btn primary" id="addGo" disabled>Add</button></div>`, {
            onMount: (s2, close2) => {
              const go = s2.querySelector('#addGo');
              s2.addEventListener('change', (e) => {
                const box = e.target.closest('[data-friend]');
                if (box) box.checked ? picked.add(box.dataset.friend) : picked.delete(box.dataset.friend);
                go.disabled = !picked.size;
              });
              go.addEventListener('click', async () => {
                go.disabled = true;
                try {
                  const res = await socialApi(`/api/rooms/${encodeURIComponent(roomId)}/add`, { body: { members: [...picked] } });
                  close2();
                  toast(`Added ${res.added.join(', ')}.`);
                  refreshFriends();
                  onChange?.();
                } catch (err) {
                  toast(socialError(err));
                  go.disabled = false;
                }
              });
            },
          });
        }
      }),
  });
}

// Photo cards: pair a real photo (from the camera or your photo library) with a French word or
// phrase, then practise it like flashcards, offline. The word syncs with your notebook; the
// picture stays on this device (photos.js).
//
// Definitions without spending AI: when a card is saved, the shared dictionary library is asked
// for the word (free). "Save definitions" fetches the rest in one tap, and only words the library
// doesn't have are explained by the AI (a few at a time, and only when you press the button).
// Each answer is kept on this device and in the shared library, so it is only ever paid for once.

import { state, save, addToNotebook, removeFromNotebook } from '../store.js';
import { isDue } from '../srs.js';
import { shrink, putPhoto, deletePhoto, newPhotoId, hydratePhotos, photoStats, keepPhotos } from '../photos.js';
import { dictKey, getEntry, saveEntry, fetchShared } from '../dict-store.js';
import { openDictionary } from '../dictionary.js';
import { post } from '../api.js';
import { esc, fr, on, icon, toast, sheet, plural, playBtn } from '../ui.js';

const AI_PER_TAP = 8;
const mine = () => state.notebook.filter((n) => n.photo);
const dueCount = () => mine().filter((n) => state.cards[n.id] && isDue(state.cards[n.id])).length;
const size = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(1)} MB`);

export const photoCardsSub = () => (mine().length ? `${plural(mine().length, 'card')}${dueCount() ? `, ${dueCount()} due` : ''}` : 'Pictures + words');

// How many of these cards have a dictionary entry saved on this device.
async function withEntries(items) {
  let n = 0;
  for (const it of items) if (await getEntry(dictKey(it.fr))) n += 1;
  return n;
}

// Ask the shared library about a word at most once a visit (it is free, but it keeps count of what is asked).
const asked = new Set();
const askOnce = async (word) => {
  const key = dictKey(word);
  if (!key || asked.has(key) || !navigator.onLine) return;
  asked.add(key);
  await fetchShared([word]);
};

// The English a dictionary entry suggests, from this device or the shared library (never the AI).
async function suggestEnglish(word) {
  const key = dictKey(word);
  if (!key) return '';
  let e = await getEntry(key);
  if (!e) {
    await askOnce(word);
    e = await getEntry(key);
  }
  return e?.entry?.translations?.[0] || '';
}

// Get the definitions for every photo card onto this device: library first (free), then the AI for
// a few that nobody has looked up. Returns what happened, for a message.
async function saveDefinitions(items) {
  await fetchShared(items.map((i) => i.fr));
  const left = [];
  for (const it of items) if (!(await getEntry(dictKey(it.fr)))) left.push(it);
  let asked = 0;
  let stopped = '';
  for (const it of left.slice(0, AI_PER_TAP)) {
    try {
      const e = await post('/api/define', { word: it.fr, context: '' }, { quiet: true });
      await saveEntry(dictKey(it.fr), e);
      asked += 1;
    } catch (err) {
      stopped = err.message || 'The AI is not available right now.';
      break;
    }
  }
  return { missing: left.length, asked, stopped, remaining: Math.max(0, left.length - asked) };
}

function tileHtml(n) {
  const card = state.cards[n.id];
  const due = card && isDue(card);
  return `<button type="button" class="pc-tile" data-open="${esc(n.id)}" aria-label="${esc(n.fr)}${due ? ', due' : ''}">
    <img data-photo="${esc(n.photo)}" alt="" loading="lazy">
    <span class="pc-cap" lang="fr">${esc(n.fr)}</span>
    ${due ? '<span class="pc-due" aria-hidden="true"></span>' : ''}
  </button>`;
}

export function renderPhotoCards(head) {
  const html = `
  ${head}
  <p class="lede">Pair a real photo with a word, then practise on your own, like flashcards. It all works with no signal. Photos stay on this device; the words sync with your notebook.</p>
  <div class="head-actions pc-actions">
    <button type="button" class="btn primary" data-pick="camera">${icon('camera')}Take a photo</button>
    <button type="button" class="btn" data-pick="library">${icon('upload')}Choose a photo</button>
  </div>
  <input type="file" id="pcCamera" accept="image/*" capture="environment" hidden>
  <input type="file" id="pcLibrary" accept="image/*" hidden>
  <div id="pcBody"></div>`;

  const bind = (root) => {
    const body = root.querySelector('#pcBody');

    async function draw() {
      const items = mine();
      const st = await photoStats();
      if (!root.isConnected) return;
      if (!items.length) {
        body.innerHTML = `<p class="empty">No photo cards yet. Take a photo of something around you, say a coffee or a street sign, and add its French word.</p>`;
        return;
      }
      const have = await withEntries(items);
      if (!root.isConnected) return;
      const due = dueCount();
      const fresh = items.filter((n) => !state.cards[n.id]).length;
      body.innerHTML = `
        <div class="row-actions"><a class="btn go" href="#/practice/go?track=photos">${icon('play')}Practise${due ? ` · ${due} due` : fresh ? ` · ${fresh} new` : ''}</a></div>
        <div class="pc-grid">${items.map(tileHtml).join('')}</div>
        <div class="card pc-offline">
          <p><strong>Ready for offline:</strong> ${have} of ${items.length} cards have a dictionary entry on this device. ${st.count ? `${plural(st.count, 'photo')} · ${size(st.bytes)} on this device.` : ''}</p>
          ${
            have < items.length
              ? `<button type="button" class="btn sm" data-defs>${icon('download')}Save definitions</button><p class="muted">Free from the shared dictionary where it can; the AI explains up to ${AI_PER_TAP} others per tap.</p>`
              : '<p class="muted">Every card has its dictionary entry saved. Tap a card, then Dictionary, to read it with no signal.</p>'
          }
        </div>`;
      hydratePhotos(body, 'Photo on another device');
    }
    draw();

    // --- Adding ------------------------------------------------------------------------------
    for (const [id, kind] of [['#pcCamera', 'camera'], ['#pcLibrary', 'library']]) {
      const input = root.querySelector(id);
      root.querySelector(`[data-pick="${kind}"]`).addEventListener('click', () => input.click());
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        try {
          editSheet({ blob: await shrink(file), onDone: draw });
        } catch (err) {
          toast(err.message || 'That picture could not be read.');
        }
      });
    }

    on(body, 'click', '[data-open]', (el) => {
      const n = state.notebook.find((x) => x.id === el.dataset.open);
      if (n) detailSheet(n, draw);
    });

    on(body, 'click', '[data-defs]', async (el) => {
      el.disabled = true;
      el.textContent = 'Saving…';
      const r = await saveDefinitions(mine());
      toast(r.stopped ? `Saved what I could. ${r.stopped}` : r.remaining ? `Saved ${r.asked} with the AI. Tap again for the other ${r.remaining}.` : 'All definitions are saved on this device.');
      draw();
    });
  };
  return { html, bind };
}

// --- Add or change a card ------------------------------------------------------------------------

function editSheet({ entry = null, blob = null, onDone }) {
  const preview = blob ? URL.createObjectURL(blob) : '';
  sheet(
    `<form class="pc-form" novalidate>
      <p class="eyebrow">${entry ? 'Edit card' : 'New photo card'}</p>
      ${preview ? `<figure class="q-photo"><img src="${preview}" alt="Your photo"></figure>` : entry ? `<figure class="q-photo"><img data-photo="${esc(entry.photo)}" alt="Your photo"></figure>` : ''}
      <label class="field"><span>French word or phrase</span><input name="fr" lang="fr" required autocomplete="off" autocapitalize="off" value="${esc(entry?.fr || '')}" placeholder="e.g. un croissant"></label>
      <label class="field"><span>English <small class="muted">(optional)</small></span><input name="en" autocomplete="off" value="${esc(entry?.en || '')}" placeholder="a meaning, filled in from the dictionary if it can"></label>
      <label class="field"><span>Note <small class="muted">(optional)</small></span><input name="note" autocomplete="off" value="${esc(entry?.note || '')}" placeholder="where you saw it, a memory hook"></label>
      <p class="pc-err" role="alert" hidden></p>
      <div class="row-actions"><button type="submit" class="btn primary">Save card</button><button type="button" class="btn" data-close>Cancel</button></div>
    </form>`,
    {
      onClose: () => preview && URL.revokeObjectURL(preview),
      onMount: (el, close) => {
        hydratePhotos(el);
        const form = el.querySelector('form');
        const fr_ = form.elements.fr;
        const en = form.elements.en;
        const err = form.querySelector('.pc-err');
        // Suggest the English once the French is in (this device or the shared library, never the AI).
        fr_.addEventListener('change', async () => {
          if (en.value.trim() || !fr_.value.trim()) return;
          const hint = await suggestEnglish(fr_.value);
          if (hint && !en.value.trim() && form.isConnected) en.value = hint;
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const word = fr_.value.trim();
          if (!word) {
            err.textContent = 'Add the French word first.';
            err.hidden = false;
            return fr_.focus();
          }
          const btn = form.querySelector('[type="submit"]');
          btn.disabled = true;
          try {
            let photo = entry?.photo || '';
            if (blob) {
              const id = newPhotoId();
              await putPhoto(id, blob);
              keepPhotos();
              if (photo) deletePhoto(photo);
              photo = id;
            }
            let n = entry;
            if (n) {
              Object.assign(n, { fr: word, en: en.value.trim(), note: form.elements.note.value.trim(), photo, updated: Date.now() });
              save();
            } else {
              n = addToNotebook({ fr: word, en: en.value.trim(), note: form.elements.note.value.trim(), source: 'Photo card', photo });
              if (!n.en && en.value.trim()) n.en = en.value.trim();
            }
            askOnce(word); // quietly, for offline: the shared library only, never the AI
            toast('Photo card saved.');
            close();
            onDone?.();
          } catch (ex) {
            err.textContent = ex.message || 'That card could not be saved.';
            err.hidden = false;
            btn.disabled = false;
          }
        });
        fr_.focus({ preventScroll: true });
      },
    },
  );
}

// --- One card ------------------------------------------------------------------------------------

function detailSheet(n, onDone) {
  sheet(
    `<section class="pc-detail">
      <figure class="q-photo"><img data-photo="${esc(n.photo)}" alt="${esc(n.fr)}"></figure>
      <h2 lang="fr">${fr(n.fr)} ${playBtn(n.fr)}</h2>
      ${n.en ? `<p class="pc-en">${esc(n.en)}</p>` : '<p class="muted">No English yet. Edit the card to add one.</p>'}
      ${n.note ? `<p class="note">${esc(n.note)}</p>` : ''}
      <div class="row-actions">
        <button type="button" class="btn primary" data-dict>${icon('book')}Dictionary</button>
        <button type="button" class="btn" data-edit>${icon('pen')}Edit</button>
        <button type="button" class="btn" data-del>${icon('trash')}Delete</button>
      </div>
    </section>`,
    {
      onMount: (el, close) => {
        hydratePhotos(el);
        el.querySelector('[data-dict]').addEventListener('click', () => {
          close();
          setTimeout(() => openDictionary(n.fr), 220);
        });
        el.querySelector('[data-edit]').addEventListener('click', () => {
          close();
          setTimeout(() => editSheet({ entry: n, onDone }), 220);
        });
        const del = el.querySelector('[data-del]');
        del.addEventListener('click', () => {
          if (!del.dataset.sure) {
            del.dataset.sure = '1';
            del.textContent = 'Tap again to delete';
            return;
          }
          deletePhoto(n.photo);
          removeFromNotebook(n.id);
          toast('Card deleted.');
          close();
          onDone?.();
        });
      },
    },
  );
}

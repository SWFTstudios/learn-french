// Optional extras on a notebook card (the cards you practise): a photo, and an offline dictionary
// entry. A photo is taken with the camera or chosen from the photo library and is kept on this
// device only (photos.js); the card's words and schedule sync as usual, and a card whose photo is
// on another device just shows without it.
//
// Definitions cost no AI by default: the shared dictionary library is asked (free). "Save
// definitions" fetches the rest the same way, and only words nobody has looked up go to the AI:
// a few per tap, only when you press it, and each answer is kept on this device and in the shared
// library, so it is only ever paid for once.

import { state, save } from '../store.js';
import { shrink, putPhoto, deletePhoto, newPhotoId, keepPhotos, hydratePhotos, photoStats } from '../photos.js';
import { dictKey, getEntry, saveEntry, fetchShared } from '../dict-store.js';
import { post } from '../api.js';
import { esc, icon, toast, sheet, plural } from '../ui.js';

const AI_PER_TAP = 8;
const size = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(1)} MB`);

// A small picture beside a card in a list ('' when it has none).
export const thumbHtml = (n) => (n.photo ? `<img class="nb-thumb" data-photo="${esc(n.photo)}" alt="" loading="lazy">` : '');
export { hydratePhotos };

// Keep a shrunk photo and return its id.
export async function storePhoto(blob) {
  const id = newPhotoId();
  await putPhoto(id, blob);
  keepPhotos();
  return id;
}

// --- Picking a photo ------------------------------------------------------------------------------

// The two buttons (camera, photo library) with their hidden inputs. `onBlob(blob)` gets the shrunk photo.
export const pickerHtml = () => `<span class="photo-pick">
  <button type="button" class="btn sm" data-take>${icon('camera')}Take a photo</button>
  <button type="button" class="btn sm" data-choose>${icon('upload')}Choose a photo</button>
  <input type="file" accept="image/*" capture="environment" data-file="camera" hidden>
  <input type="file" accept="image/*" data-file="library" hidden>
</span>`;

export function bindPicker(root, onBlob) {
  const wire = (button, input) => {
    root.querySelector(button).addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      try {
        onBlob(await shrink(file));
      } catch (err) {
        toast(err.message || 'That picture could not be read.');
      }
    });
  };
  wire('[data-take]', root.querySelector('[data-file="camera"]'));
  wire('[data-choose]', root.querySelector('[data-file="library"]'));
}

// The optional photo in the "add a phrase" form. Returns { blob() } for the form to read on submit.
export function bindPhotoField(box) {
  let blob = null;
  let url = '';
  const draw = () => {
    box.querySelector('.photo-preview').innerHTML = blob ? `<img src="${url}" alt="Your photo"><button type="button" class="btn sm" data-clear>${icon('x')}Remove</button>` : '';
  };
  bindPicker(box, (b) => {
    if (url) URL.revokeObjectURL(url);
    blob = b;
    url = URL.createObjectURL(b);
    draw();
  });
  box.addEventListener('click', (e) => {
    if (!e.target.closest('[data-clear]')) return;
    if (url) URL.revokeObjectURL(url);
    blob = null;
    url = '';
    draw();
  });
  return {
    blob: () => blob,
    reset() {
      if (url) URL.revokeObjectURL(url);
      blob = null;
      url = '';
      draw();
    },
  };
}

// Add, change or remove the photo on a card that already exists.
export function photoSheet(n, onDone) {
  sheet(
    `<section class="pc-detail">
      <p class="eyebrow">Photo for “${esc(n.fr)}”</p>
      ${n.photo ? `<figure class="q-photo"><img data-photo="${esc(n.photo)}" alt="Your photo"></figure>` : '<p class="muted">No photo yet. A picture helps a word stick, and it comes up when you practise this card.</p>'}
      ${pickerHtml()}
      ${n.photo ? `<div class="row-actions"><button type="button" class="btn" data-remove>${icon('trash')}Remove photo</button></div>` : ''}
      <p class="muted">Photos stay on this device.</p>
    </section>`,
    {
      onMount: (el, close) => {
        hydratePhotos(el, 'The photo is on another device. Choose a new one to replace it.');
        bindPicker(el, async (blob) => {
          try {
            const old = n.photo;
            n.photo = await storePhoto(blob);
            n.updated = Date.now();
            if (old) deletePhoto(old);
            save();
            toast('Photo saved.');
            close();
            onDone?.();
          } catch (err) {
            toast(err.message || 'That photo could not be saved.');
          }
        });
        el.querySelector('[data-remove]')?.addEventListener('click', () => {
          deletePhoto(n.photo);
          delete n.photo;
          n.updated = Date.now();
          save();
          toast('Photo removed.');
          close();
          onDone?.();
        });
      },
    },
  );
}

// --- Offline definitions ---------------------------------------------------------------------------

async function withEntries(items) {
  let n = 0;
  for (const it of items) if (await getEntry(dictKey(it.fr))) n += 1;
  return n;
}

// Get the definitions for these cards onto this device: library first (free), then the AI for a few
// that nobody has looked up. Returns what happened, for a message.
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
  return { asked, stopped, remaining: Math.max(0, left.length - asked) };
}

// "Ready for offline" line and the Save definitions button, drawn into `box`.
export async function bindOffline(box, items) {
  async function draw() {
    if (!items.length) return void (box.innerHTML = '');
    const [have, st] = await Promise.all([withEntries(items), photoStats()]);
    if (!box.isConnected) return;
    box.innerHTML = `<div class="card pc-offline">
      <p><strong>Ready for offline:</strong> ${have} of ${items.length} cards have a dictionary entry on this device.${st.count ? ` ${plural(st.count, 'photo')}, ${size(st.bytes)}.` : ''}</p>
      ${
        have < items.length
          ? `<button type="button" class="btn sm" data-defs>${icon('download')}Save definitions</button><p class="muted">Free from the shared dictionary where it can; the AI explains up to ${AI_PER_TAP} others per tap.</p>`
          : '<p class="muted">Every card has its dictionary entry saved, so a tap on a word opens it with no signal.</p>'
      }
    </div>`;
  }
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-defs]');
    if (!b) return;
    b.disabled = true;
    b.textContent = 'Saving…';
    const r = await saveDefinitions(items);
    toast(r.stopped ? `Saved what I could. ${r.stopped}` : r.remaining ? `Saved ${r.asked} with the AI. Tap again for the other ${r.remaining}.` : 'All definitions are saved on this device.');
    draw();
  });
  draw();
}

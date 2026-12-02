// Photos for photo cards, kept on this device (IndexedDB) so they work with no signal. A photo is
// shrunk before it is kept (about 700 px on the long side, JPEG), so a few hundred cost only a few
// tens of megabytes. They are not synced: the card's words sync with the rest of your progress, the
// picture stays here. Without IndexedDB (a private window) they are kept in memory for the visit.

export const MAX_SIDE = 700;
export const QUALITY = 0.72;
const DB_NAME = 'parlons-photos';

// The size a picture should be shrunk to: fits inside `max`, never enlarged.
export function fitWithin(w, h, max = MAX_SIDE) {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export const newPhotoId = () => `ph.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// --- Shrinking ---------------------------------------------------------------------------------

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

// A File (from the camera or the photo library) → a small JPEG Blob.
export async function shrink(file, { max = MAX_SIDE, quality = QUALITY } = {}) {
  const src = await decode(file);
  const { w, h } = fitWithin(src.width || src.naturalWidth, src.height || src.naturalHeight, max);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // transparent PNGs become white, not black
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);
  src.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('That picture could not be read.');
  return blob;
}

// --- Keeping them -------------------------------------------------------------------------------

let dbp = null;
const memory = new Map();

function open() {
  dbp ||= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = r.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbp;
}

const done = (req) => new Promise((resolve) => ((req.onsuccess = () => resolve(req.result)), (req.onerror = () => resolve(null))));

export async function putPhoto(id, blob) {
  const db = await open();
  if (!db) return void memory.set(id, { id, blob, at: Date.now() });
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').put({ id, blob, at: Date.now() });
  const ok = await new Promise((resolve) => ((tx.oncomplete = () => resolve(true)), (tx.onerror = tx.onabort = () => resolve(false))));
  if (!ok) {
    memory.set(id, { id, blob, at: Date.now() });
    throw new Error('There is no room left to keep this photo on your device.');
  }
}

async function row(id) {
  const db = await open();
  if (!db) return memory.get(id) || null;
  try {
    return (await done(db.transaction('photos').objectStore('photos').get(id))) || memory.get(id) || null;
  } catch {
    return memory.get(id) || null;
  }
}

const urls = new Map();

// A URL an <img> can show, or null when this device doesn't have the photo (a card made elsewhere).
export async function photoUrl(id) {
  if (!id) return null;
  if (urls.has(id)) return urls.get(id);
  const r = await row(id);
  if (!r?.blob) return null;
  const url = URL.createObjectURL(r.blob);
  urls.set(id, url);
  return url;
}

export async function deletePhoto(id) {
  if (urls.has(id)) {
    URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
  }
  memory.delete(id);
  const db = await open();
  if (!db) return;
  try {
    db.transaction('photos', 'readwrite').objectStore('photos').delete(id);
  } catch {}
}

// How much the photos on this device take up.
export async function photoStats() {
  const db = await open();
  const rows = db ? (await done(db.transaction('photos').objectStore('photos').getAll())) || [] : [...memory.values()];
  return { count: rows.length, bytes: rows.reduce((n, r) => n + (r.blob?.size || 0), 0), ids: new Set(rows.map((r) => r.id)) };
}

// Ask the browser not to clear them when space is short (it may say no; nothing breaks).
export const keepPhotos = () => navigator.storage?.persist?.().catch(() => false);

// Fill every <img data-photo="id"> under `root`. A photo this device doesn't have is replaced by `missing`.
export async function hydratePhotos(root, missing = '') {
  for (const img of root.querySelectorAll('img[data-photo]')) {
    const url = await photoUrl(img.dataset.photo);
    if (!img.isConnected) continue;
    if (url) img.src = url;
    else img.replaceWith(Object.assign(document.createElement('p'), { className: 'q-nophoto muted', textContent: missing || 'This photo is on another device.' }));
  }
}

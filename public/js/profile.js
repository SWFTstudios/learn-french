// People's faces in the Friends part of the app: a photo when they have one, their initial when
// not, and the sheet where you edit your own profile (photo, name, @username).
//
// Photos are small squares: the app shrinks and crops what you pick before it is sent, the Worker
// checks it again, and only you and your friends are ever shown it (src/social.js).

import { social, saveProfile, uploadPhoto, removePhoto, socialError } from './social.js';
import { coverCrop, PHOTO_SIZE, PHOTO_MAX_BYTES, usernameProblem, tidyUsername, USERNAME_MAX } from './profile-rules.js';
import { esc, hueStyle, icon, toast, sheet } from './ui.js';

export const hueOf = (name) => [...String(name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 17);

// <span class="avatar …">: the person's photo, or their initial on a colour of their own.
// `person`: { name, photo? }. `cls`: '', 'sm', 'big' or 'xl'.
export function personAvatar(person, cls = '') {
  const name = person?.name || '?';
  const base = `avatar${cls ? ` ${cls}` : ''}`;
  const style = hueStyle(hueOf(name));
  const initial = esc(String(name)[0].toUpperCase());
  if (person?.photo) return `<span class="${base} photo" style="${style}" data-initial="${initial}"><img src="${esc(person.photo)}" alt="" loading="lazy" decoding="async"></span>`;
  return `<span class="${base}" style="${style}">${initial}</span>`;
}

// A photo that can't be loaded (taken away, offline) falls back to the initial. (An inline onerror
// would be blocked by our security headers, so this listens once for the whole page.)
if (typeof document !== 'undefined') {
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const holder = img.closest('.avatar.photo');
      if (!holder) return;
      holder.classList.remove('photo');
      holder.textContent = holder.dataset.initial || '?';
    },
    true,
  );
}

// --- Shrinking a photo ---------------------------------------------------------------------------

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => (URL.revokeObjectURL(url), resolve(img));
    img.onerror = () => (URL.revokeObjectURL(url), reject(new Error('bad-photo')));
    img.src = url;
  });
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

// A picture the person chose → a square JPEG of at most PHOTO_SIZE pixels, well under the size limit.
// Redrawing it also drops any location data the camera put in the file.
export async function resizePhoto(file) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('bad-photo');
  let source;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await loadImage(file);
  }
  const w = source.width || source.naturalWidth;
  const h = source.height || source.naturalHeight;
  const { sx, sy, side } = coverCrop(w, h);
  const size = Math.min(PHOTO_SIZE, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // a transparent PNG gets a white background rather than black
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
  source.close?.();
  for (const q of [0.86, 0.7, 0.5]) {
    const blob = await toBlob(canvas, 'image/jpeg', q);
    if (blob && blob.size <= PHOTO_MAX_BYTES) return blob;
  }
  throw new Error('bad-photo');
}

// --- Your profile -------------------------------------------------------------------------------------

const PROFILE_ERRORS = {
  'username-short': 'A username needs at least 3 characters.',
  'username-long': `A username can be at most ${USERNAME_MAX} characters.`,
  'bad-username': 'Use letters, numbers, “_” or “.”, starting with a letter (no spaces).',
  'username-reserved': 'That username isn’t available. Try another.',
  'username-taken': 'Someone already has that username. Try another.',
};
const profileError = (err) => PROFILE_ERRORS[err?.code] || socialError(err);

// The row at the top of the sharing settings: your photo, name and @username, and the button to change them.
export function myProfileHtml() {
  const me = social.me || {};
  return `<div class="my-profile">
    ${personAvatar(me, 'big')}
    <div><strong>${esc(me.name || '')}</strong><span class="muted">${me.username ? `@${esc(me.username)}` : 'Add a username so friends recognise you'}</span></div>
    <button class="btn sm" data-act="edit-profile">${icon('pen')}Edit profile</button>
  </div>`;
}

// The sheet for your photo, name and username. `onSaved` runs after anything changes.
export function openProfileSheet({ onSaved } = {}) {
  const me = social.me || {};
  sheet(
    `<h3>Your profile</h3>
    <p class="muted">Friends see your photo, name and username. Your email stays private.</p>
    <div class="pf-photo">
      <span id="pfAvatar">${personAvatar(me, 'xl')}</span>
      <div class="pf-photo-acts">
        <button type="button" class="btn sm" data-p="pick">${icon('upload')}${me.photo ? 'Change photo' : 'Add a photo'}</button>
        <button type="button" class="btn sm danger" data-p="remove"${me.photo ? '' : ' hidden'}>Remove</button>
        <input type="file" id="pfFile" accept="image/*" hidden>
      </div>
    </div>
    <p class="form-error" role="alert" id="pfPhotoErr"></p>
    <form class="settings" id="profileForm" novalidate>
      <label>Name<input name="name" maxlength="24" autocomplete="nickname" required value="${esc(me.name || '')}"></label>
      <label>Username<span class="user-field"><span aria-hidden="true">@</span><input name="username" maxlength="${USERNAME_MAX + 1}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="ada_l" value="${esc(me.username || '')}" aria-describedby="pfUserHint"></span><small id="pfUserHint">3–${USERNAME_MAX} letters, numbers, “_” or “.”. Friends see it next to your name.</small></label>
      <p class="form-error" role="alert" id="pfErr"></p>
      <button class="btn primary" type="submit">Save</button>
    </form>`,
    {
      onMount: (s, close) => {
        const photoErr = s.querySelector('#pfPhotoErr');
        const file = s.querySelector('#pfFile');
        const paintPhoto = () => {
          s.querySelector('#pfAvatar').innerHTML = personAvatar(social.me, 'xl');
          s.querySelector('[data-p="pick"]').lastChild.textContent = social.me?.photo ? 'Change photo' : 'Add a photo';
          s.querySelector('[data-p="remove"]').hidden = !social.me?.photo;
        };

        s.querySelector('[data-p="pick"]').addEventListener('click', () => file.click());
        file.addEventListener('change', async () => {
          const picked = file.files?.[0];
          file.value = '';
          if (!picked) return;
          photoErr.textContent = '';
          const pick = s.querySelector('[data-p="pick"]');
          pick.disabled = true;
          try {
            const res = await uploadPhoto(await resizePhoto(picked));
            social.me = res.me;
            paintPhoto();
            onSaved?.();
            toast('Photo updated.');
          } catch (err) {
            photoErr.textContent = err?.message === 'bad-photo' ? 'That file isn’t a picture we can use. Try a JPEG or PNG.' : socialError(err);
          }
          pick.disabled = false;
        });
        s.querySelector('[data-p="remove"]').addEventListener('click', async () => {
          photoErr.textContent = '';
          try {
            social.me = (await removePhoto()).me;
            paintPhoto();
            onSaved?.();
          } catch (err) {
            photoErr.textContent = socialError(err);
          }
        });

        const form = s.querySelector('#profileForm');
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const err = s.querySelector('#pfErr');
          err.textContent = '';
          const name = form.name.value.trim();
          const username = tidyUsername(form.username.value);
          const problem = username ? usernameProblem(username) : null;
          if (problem) return void (err.textContent = PROFILE_ERRORS[problem]);
          const body = {};
          if (name !== (me.name || '')) body.name = name;
          if (username !== (me.username || '')) body.username = username || null;
          if (!Object.keys(body).length) return close();
          const btn = form.querySelector('button[type=submit]');
          btn.disabled = true;
          try {
            social.me = (await saveProfile(body)).me;
            close();
            onSaved?.();
            toast('Profile saved.');
          } catch (er) {
            err.textContent = profileError(er);
            btn.disabled = false;
          }
        });
      },
    },
  );
}

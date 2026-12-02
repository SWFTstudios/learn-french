// What makes a profile: a username and a photo. Pure rules, shared by the Worker (which
// enforces them) and the app (which uses them to give friendly feedback before asking the
// server). Tested in tests/profile.test.js.

// --- Usernames ----------------------------------------------------------------------------------
// A handle like @ada_l: 3–20 characters, lower case letters, numbers, "_" and ".", starting with a
// letter. Stored lower case, so Ada and ada are the same person.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
const RESERVED = new Set(['admin', 'administrator', 'parlons', 'support', 'help', 'team', 'staff', 'moderator', 'mod', 'system', 'root', 'null', 'undefined', 'anonymous', 'everyone', 'you', 'me']);

// The username a person typed, tidied (an "@" in front, capitals and spaces around it forgiven).
export const tidyUsername = (v) => String(v ?? '').normalize('NFKC').trim().replace(/^@+/, '').toLowerCase();

// null when it's fine, otherwise a stable error code the app turns into friendly text.
export function usernameProblem(v) {
  const u = tidyUsername(v);
  if (u.length < USERNAME_MIN) return 'username-short';
  if (u.length > USERNAME_MAX) return 'username-long';
  if (!/^[a-z][a-z0-9_.]*$/.test(u)) return 'bad-username';
  if (/\.\.|__|\._|_\.|[._]$/.test(u)) return 'bad-username';
  if (RESERVED.has(u)) return 'username-reserved';
  return null;
}

// --- Photos -------------------------------------------------------------------------------------
// The app shrinks a photo to a small square before it is sent; the Worker checks what arrives
// really is a JPEG, PNG or WebP (never an SVG or anything that could carry a script) and small.

export const PHOTO_SIZE = 384; // pixels, square
export const PHOTO_MAX_BYTES = 256 * 1024;

// "image/jpeg" | "image/png" | "image/webp" for those three formats, judged by the file's own
// first bytes (not by what the sender says it is), else null.
export function sniffImage(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

// The square to cut from the middle of a picture `w` × `h`: { sx, sy, side }.
export function coverCrop(w, h) {
  const side = Math.max(1, Math.min(w, h));
  return { sx: Math.floor((w - side) / 2), sy: Math.floor((h - side) / 2), side };
}

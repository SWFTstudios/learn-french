// Which half of the Chat page to show: Friends (real people) or AI partners.
// The last one the learner picked is remembered on this device only (it's a habit of the
// device, not a setting to sync). Without a pick: Friends if they have a friend, else AI.

export const HALVES = ['friends', 'ai'];
const KEY = 'learn-french:chat-half';

export function pickHalf(saved, friendCount = 0) {
  if (HALVES.includes(saved)) return saved;
  return friendCount > 0 ? 'friends' : 'ai';
}

export function savedHalf() {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return HALVES.includes(v) ? v : null;
  } catch {
    return null;
  }
}

export function rememberHalf(half) {
  if (!HALVES.includes(half)) return;
  try {
    globalThis.localStorage?.setItem(KEY, half);
  } catch {
    /* private mode: it just won't be remembered */
  }
}

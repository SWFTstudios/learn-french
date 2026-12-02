// Which part of the Chat page to show: Messages (your friends and groups, in one list), Activity
// (what friends have been up to) or AI partners. The last one picked is remembered on this device
// only (it's a habit of the device, not a setting to sync). Without a pick: Messages if you have
// a friend or a group, else AI partners. "friends" is the old name for Messages and still works
// (old links, old saved choices).

export const HALVES = ['messages', 'activity', 'ai'];
const KEY = 'learn-french:chat-half';
const SEEN_KEY = 'learn-french:activity-seen';

// A tab id as given by a link or from storage → one of HALVES, or null.
export function normalizeHalf(v) {
  const half = v === 'friends' ? 'messages' : v;
  return HALVES.includes(half) ? half : null;
}

export function pickHalf(saved, friendCount = 0) {
  return normalizeHalf(saved) || (friendCount > 0 ? 'messages' : 'ai');
}

export function savedHalf() {
  try {
    return normalizeHalf(globalThis.localStorage?.getItem(KEY));
  } catch {
    return null;
  }
}

export function rememberHalf(half) {
  const h = normalizeHalf(half);
  if (!h) return;
  try {
    globalThis.localStorage?.setItem(KEY, h);
  } catch {
    /* private mode: it just won't be remembered */
  }
}

// --- Activity you haven't looked at yet ---------------------------------------------------------

export function activitySeenAt() {
  try {
    return Number(globalThis.localStorage?.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function markActivitySeen(at = Date.now()) {
  try {
    globalThis.localStorage?.setItem(SEEN_KEY, String(at));
  } catch {
    /* private mode */
  }
}

// What friends did since `seenAt` (their items only, never your own), newest first.
export const unseenActivity = (items, seenAt) => (items || []).filter((i) => !i.mine && i.at > seenAt);

// --- One list for friends and groups --------------------------------------------------------------

// Friends and groups together, the most recent conversation first (a new friendship counts as
// activity, so someone you just added isn't buried). Each entry says which kind it is.
export function conversationList(friends = [], groups = []) {
  const at = (c) => c.lastAt || c.since || 0;
  return [...friends.map((f) => ({ ...f, kind: 'friend' })), ...groups.map((g) => ({ ...g, kind: 'group' }))].sort((a, b) => at(b) - at(a));
}

// Are we online? The browser's online/offline events are reliable when they say "offline"
// but not when they say "online" (a hotel Wi-Fi login page counts as online), so every
// "online" is confirmed with a tiny request to our own server before anything reacts to it.

export const net = { online: typeof navigator === 'undefined' ? true : navigator.onLine !== false };
const listeners = new Set();
export const onNet = (fn) => (listeners.add(fn), () => listeners.delete(fn));

function set(online) {
  if (net.online === online) return;
  net.online = online;
  for (const fn of listeners) fn(online);
}

export async function probe() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const res = await fetch('/api/status', { cache: 'no-store', signal: ctl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let retry = null;
function retryLater() {
  if (retry) return;
  retry = setInterval(async () => {
    if (await probe()) {
      clearInterval(retry);
      retry = null;
      set(true);
    }
  }, 8000);
}

// A request failed at the network level: treat that as being offline and keep checking.
export function reportFailure() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) set(false);
  else probe().then((ok) => {
    if (!ok) {
      set(false);
      retryLater();
    }
  });
}

export function startConnectivity() {
  window.addEventListener('offline', () => {
    set(false);
    retryLater();
  });
  window.addEventListener('online', async () => {
    if (await probe()) set(true);
    else retryLater();
  });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && !net.online && (await probe())) set(true);
  });
  if (!net.online) retryLater();
}

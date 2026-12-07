// Offline support. Network-first so a new deploy is picked up immediately;
// the cache is the fallback when there's no connection. API calls are never cached.

const CACHE = 'parlons-v41-lesson-plans';
const SHELL = [
  '/',
  '/app.css',
  '/theme.js',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/fonts/atkinson-next.woff2',
  '/fonts/atkinson-next-italic.woff2',
  '/fonts/atkinson-next-ext.woff2',
  '/fonts/atkinson-mono.woff2',
  '/fonts/instrument-sans.woff2',
  '/fonts/instrument-sans-ext.woff2',
  '/vendor/motion.js',
  '/vendor/gsap.min.js',
  '/vendor/SplitText.min.js',
  '/js/anim.js',
  '/js/views/sprint.js',
  '/js/views/placement.js',
  '/js/views/conversations.js',
  '/js/xp.js',
  '/js/mistakes.js',
  '/js/forecast.js',
  '/js/activity.js',
  '/js/social.js',
  '/js/highlight.js',
  '/js/views/friends.js',
  '/js/views/social-feed.js',
  '/js/views/tip-panel.js',
  '/js/profile.js',
  '/js/profile-rules.js',
  '/js/tips.js',
  '/js/rewrites.js',
  '/js/rewrite-store.js',
  '/js/lesson-plans.js',
  '/js/lesson-plan-store.js',
  '/js/views/chat.js',
  '/js/chat-tabs.js',
  '/js/friend-progress.js',
  '/js/word-tools.js',
  '/js/views/progress.js',
  '/js/anatomy.js',
  '/js/views/structures.js',
  '/js/views/grammar.js',
  '/js/conjugate.js',
  '/js/data/grammar.js',
  '/js/views/onboarding.js',
  '/js/views/account.js',
  '/js/views/about.js',
  '/js/views/admin.js',
  '/js/views/netbar.js',
  '/js/account.js',
  '/js/connectivity.js',
  '/js/data-tools.js',
  '/js/vocab.js',
  '/js/merge.js',
  '/js/data/frames.js',
  '/js/data/slang.js',
  '/js/data/scenes.js',
  '/js/scene-rules.js',
  '/js/custom-scenes.js',
  '/js/views/scenes.js',
  '/js/main.js',
  '/js/avatars.js',
  '/js/dictionary.js',
  '/js/dict-store.js',
  '/js/select-lookup.js',
  '/js/report.js',
  '/js/knowledge.js',
  '/js/data/common-words.js',
  '/js/views/mywords.js',
  '/js/views/card-media.js',
  '/js/photos.js',
  '/js/views/message.js',
  '/js/rewards.js',
  '/js/views/rewards.js',
  '/js/colorways.js',
  '/js/badges.js',
  '/js/appearance.js',
  '/js/whatsnew.js',
  '/js/swipe-nav.js',
  '/js/views/colorways.js',
  '/js/views/badges.js',
  '/js/chat-ui.js',
  '/js/views/streak.js',
  '/js/ui.js',
  '/js/scroll-lock.js',
  '/js/store.js',
  '/js/adaptive.js',
  '/js/srs.js',
  '/js/answer.js',
  '/js/session.js',
  '/js/content.js',
  '/js/speech.js',
  '/js/api.js',
  '/js/views/dialogue.js',
  '/js/views/practice.js',
  '/js/views/plan.js',
  '/js/views/coach.js',
  '/js/data/functions.js',
  '/js/data/words.js',
  '/js/data/upgrades.js',
  '/js/data/spoken.js',
  '/js/data/dialogues.js',
  '/js/data/resources.js',
  '/js/data/prompts.js',
  '/js/data/scenarios.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || (event.request.mode === 'navigate' ? caches.match('/') : Response.error()))),
  );
});

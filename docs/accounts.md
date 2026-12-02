# Accounts, sync and offline

Learners can create an account (email + password + an emailed code) to save their progress, pick it up on any device, and use the AI features during a free trial. **Accounts are optional**: without one, the whole app except the AI coach works, and progress stays on the device.

## How it fits together

```
Browser (works offline)                          Cloudflare
  localStorage  ←→  account.js  ── /api/sync ──→  Worker ──→ R2  parlons-data   progress document per learner + daily snapshots
  (always the source of truth on the device)      │       └─→ D1  parlons-db     users, sessions, codes, profile summary, AI usage
                                                  └── Email Service (send_email binding)  verification and reset codes
```

- **The device always works first.** Every change saves to the device immediately. When signed in, a background sync (4 seconds after the last change, on coming back online, on returning to the app, and every 5 minutes) merges the device's progress with the server's and keeps both. If the sync fails or the phone is offline, nothing is lost; it catches up later.
- **Merging, not overwriting** (`public/js/merge.js`, shared by the browser and the Worker): the furthest review progress per card, the highest XP per day, the union of notebook entries and conversations (deleted notebook entries stay deleted), and the most recently changed settings. Merging the same data twice changes nothing, so devices can sync as often as they like.
- **Two devices at once** can't overwrite each other: every R2 write is conditional on the stored version not having changed, and retries with a fresh merge if it had.
- **Safety net:** one dated snapshot per day is kept in R2 for 14 days.
- **Private by design:** passwords are hashed with PBKDF2-SHA256 (100,000 iterations, random salt), session tokens are random and only their hash is stored, codes expire in 10 minutes and burn after 5 wrong guesses, sign-in is locked for 15 minutes after 5 wrong passwords, the coach access code and voice choice never leave the device, and **Delete account** removes every database row and every stored object.

## Learner flow

1. **Create account**: email + password, then a 6-digit code emailed to them. Entering it verifies the email, **starts the trial** and signs them in.
2. **Log in**: email + password. (An unverified account gets a fresh code instead.)
3. **Forgot password**: emailed code, then a new password; every other device is signed out.
4. **Account page** (`#/account`): plan and trial status, sync status and "Sync now", vocabulary stats, vocabulary CSV export, importing a word list, log out, delete account.

## The trial and AI access (`src/entitlement.js`, `src/gate.js`)

A signed-in learner may use the AI when they are on the trial, on `plan = 'pro'`, or have prepaid credit. Otherwise the AI pauses and the app says so; everything else keeps working. See [`pricing.md`](pricing.md) for the numbers and limits. The owner's `ACCESS_CODE` still works without an account, for testing.

## Vocabulary, import and export

- Every French word a learner uses in chats and the speaking test, and every phrase they learn in lessons, is recorded in their vocabulary (`public/js/vocab.js`) and synced. This is also the on-device word bank for the offline conversation mode planned next.
- **Export:** Account or Settings → Export vocabulary (CSV): word, times used, last used, first seen, source.
- **Import:** Account or Settings → Import a word list. It reads a CSV (with a `french` / `word` / `front` column and optional `english` / `meaning` / `back`), an Anki or spreadsheet export, or a plain text file with one word or phrase per line, up to 2 MB. Words go into the vocabulary, phrases with a meaning go to the notebook to practise, and the app suggests a starting level from the vocabulary size (a rough guide: the placement conversation is the real test). Word documents and PDFs are not read; export them as text or CSV first.

## Friends

Signed-in learners can invite each other and text in French (see the README). Messages live in D1 (`messages`, `friendships`), not in R2, because both people read them. The server never shows one learner another's email; corrections and XP on a message are only returned to its sender. Invite emails are limited to 10 a day per learner and one per address per day; addresses are stored only as hashes, plus a mask (b••@example.com) for the sender's list. **Delete account** also removes the learner's friendships, conversations, invites, blocks and progress summary.

- **Consent:** a friendship (and so a conversation) is only created when the invited person taps **Accept** on the invite. Each invite is single-use, expires after 14 days, and can be cancelled by its sender; at most 50 can wait for an answer at once. Links made before migration 0003 were reusable; each now works once more, for 14 days from the migration. Every room route (reading, sending, coaching, reply ideas) checks the friendship first.
- **Friend progress:** on every sync the Worker works out a small summary from the merged progress (`public/js/friend-progress.js`): streak (the device sends its local day; the server only trusts a day within one day of UTC), best streak, level, XP for each of the last 7 days, words known, last day practised, and the learner's *Share my progress with friends* choice (a synced setting, on by default). It's stored in `progress_summary` (D1). The friends list and a conversation return it only for friends who share it, aged to the viewer's day; with sharing off, only the choice itself is kept. Resetting progress deletes it.

## Offline

The app shell is cached by the service worker and all progress is on the device, so lessons, reviews, dialogues and the notebook work with no connection. A small indicator at the top shows the connection: a red dot with a short message when offline (it tucks itself away after a few seconds; tap or swipe it up to dismiss, tap the dot to read it again), then green with "Back online" before it fades. AI features need a connection and say so.

**Not built yet:** conversation practice without the AI (stringing together replies from the learner's saved vocabulary while offline, then handing back to the AI when the connection returns). The vocabulary store above is the foundation for it.

## Setup (already done for the production account)

```bash
npx wrangler d1 create parlons-db                        # done: id is in wrangler.jsonc
npx wrangler r2 bucket create parlons-data               # done
npx wrangler d1 migrations apply parlons-db --remote     # done: creates the tables
```

- **Email:** `parlons.swftstudios.com` (and `swftstudios.com`) are onboarded to Cloudflare Email Service. Codes are sent from `MAIL_FROM` (`no-reply@parlons.swftstudios.com`); change it in `wrangler.jsonc` to use another address on an onboarded domain.
- **New migrations:** add `migrations/0002_….sql` and run the apply command above.
- **Local testing:** `npm run dev` runs the Worker with local copies of D1 and R2, and prints each email (with its code) in the terminal instead of sending it. Run `npx wrangler d1 migrations apply parlons-db --local` once first.
- **Before you launch to the public:** add a privacy policy and terms (you now store email addresses), and decide on the trial and daily limits in [`pricing.md`](pricing.md).

## Files

```
migrations/0001_init.sql   users, sessions, email_codes, profiles, usage_events
migrations/0002_friends.sql display names, invites, friendships, blocks, messages
migrations/0003_friend_progress.sql progress_summary; single-use, expiring, cancellable invites
src/auth.js                sign-up, verify, login, forgot/reset, logout, delete, /api/me
src/session.js, crypto.js  cookie sessions, PBKDF2, codes (Web Crypto only)
src/mail.js                verification, reset and invite emails
src/social.js, peer.js     friends, invites and conversations; coaching on them
src/sync.js                progress sync to R2 with conditional writes and daily snapshots
src/entitlement.js, gate.js, usage.js   who may use AI, trial and budget limits, cost recording
public/js/merge.js         the merge rules (shared)
public/js/account.js       sign-in state and the sync engine (device side)
public/js/connectivity.js, views/netbar.js   online/offline detection and the indicator
public/js/vocab.js, data-tools.js            vocabulary tracking, CSV import and export
public/js/views/account.js                   the account screen
```

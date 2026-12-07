# learn-french · Parlons

**Parlons** is a web app for getting better at French *conversation*. It teaches you to spot the patterns in how French people talk, and gives you natural phrases and advanced vocabulary for saying what you mean.

It's built for learners who want to sound natural, from first conversations (A1) to fine nuance (C1).

## The Sprint: one loop, about 7 minutes a day

The home screen leads with a single continuous session, designed for fast progress rather than browsing:

1. **Warm-up:** a few due reviews. Retrieval keeps yesterday's phrases alive.
2. **The scene:** "learn the thought, not just the translation". You get a real situation and an English intention ("Actually, I meant to call you"). **Say it first** (speech recognition or typing), then compare with the natural French and the near-alternatives labelled *Natural*, *Also works* or *Changes the meaning* (*je voulais* vs *j'ai voulu* vs *je devais* vs *je voudrais*). Then a meaning check, a short scene you act out (your line is hidden until you've said it), and two **transfer** prompts that reuse the pattern with new verbs.
3. **Your ear:** three lines from the dialogues, played with no text. Catch the move you heard.
4. **Use it:** the scene becomes an accepted challenge in a chat with Joey, so you use the pattern in conversation while it's fresh. The scene's patterns join your reviews the next day.

### Scenes for every level

There are 27 built-in scenes, at least five per level, written from [`lessons/conversational-french.md`](lessons/conversational-french.md). Each follows the lesson template: setting, intention, natural French, alternatives with nuance, a grammar contrast, a dialogue and transfer prompts.

| Level | Scenes | Language |
| --- | --- | --- |
| A1 | introducing yourself, ordering a coffee, asking the way, saying what you like, asking a price | present tense, very common words, simple questions |
| A2 | suggesting a plan, your weekend, tonight's plans, asking for another size, things you've never done | passé composé vs present, futur proche, ne… jamais |
| B1 | intentions, changed plans, asking what someone meant, polite follow-ups, talking about learning, near misses, favours | imparfait vs passé composé, polite requests |
| B2 | regret, gentle doubt, giving advice, conceding a point, passing on hearsay | conditional, si-clauses, concession, the subjunctive after doubt |
| C1 | formal follow-ups, irony, disagreeing without contradicting, *avoir beau*, switching to *tu* | nuance, register, the subjunctive in careful speech |

The Sprint picks scenes at your level (Settings → Your level, set by the placement conversation too; a C2 result gets C1 scenes): first the ones you haven't played at your level, then the level above (a stretch), then the level below, then whichever of those you played longest ago. **Library → Scenes** shows them all, grouped by level with yours first.

### Made for you

Behind the scenes the app also writes scenes for *you*, from what you choose to talk about and learn: your placement topics, the partners and missions you chat with and a few of your own recent messages, your notebook, and the patterns you're working on. They appear as **Made for you** with a one-line reason ("Because you talked about cooking with Inès") at the top of Library → Scenes, and play through exactly the same steps; their patterns join your reviews like any other scene's.

- **When they're made:** quietly in the background, only when you're online and the AI is available to you: after a Sprint, a chat (a finished mission, or every few messages) or a placement, at most one every 2 hours and only while fewer than 3 are waiting; and on app start if fewer than 2 are waiting and none was made in the last 12 hours. If anything fails, nothing is shown and it simply tries again at the next moment.
- **When they're played (the rule):** Sprints take turns. If a Made-for-you scene is waiting and the last scene you finished was a level scene, today's Sprint is the Made-for-you one; otherwise it's the next level scene.
- **How:** the app sends a small profile (about 4 KB at most) to `/api/scene` (`src/scene.js`), which asks `claude-opus-5-5` at medium effort for one scene in the same JSON shape as the built-in ones. The Worker treats your text as data, never as instructions, and checks the answer (`public/js/scene-rules.js`: required fields, one natural option, a meaning-changing option, a contrast that matches, only real pattern ids, capped lengths). The app checks it again before keeping it. The 12 newest are kept in your progress and sync across devices.

## Lesson plans from your mistakes

Every correction the coach gives you (in AI partner chats and in friends' chats) is a clue about what to practise next. In the background, Parlons gathers them, groups them into a few themes you'd recognise (**Le or la?**, **verb endings**, **sayings and set phrases**, **the right word**, spelling, word order, register) and turns them into a short **lesson plan**: the rule in one line, the sentences where it caught you (struck through, with the fix), and a set of cards. Your own sentences come back as *Say it like you would now* cards; the plan adds a few fresh sentences that make you use the same pattern again.

- **When:** while you practise, once 5 new corrections have piled up (at most one plan every 8 hours), and **overnight**: the hourly job builds one for anyone who's been away 3+ hours with 3 new corrections (at most one every 16 hours). An overnight plan arrives with your next sync.
- **How you hear about it:** a card floats up ("While you were away · A new lesson plan, made from your mistakes") with the themes and your slips; *Later* leaves a banner on Today. While a plan is unfinished, Today shows it with a progress ring; **Practice → Your lesson plan** and **#/plans** keep the last six.
- **Cost:** building a plan needs no AI. If your trial or Pro includes the AI, one Haiku call names the themes, writes the rule and a memory hook, and adds the fresh sentences (about half a cent). It is billed like any AI call and never runs past half the daily AI budget. `LESSON_PLANS_PER_RUN` (0 = off) and `LESSON_PLAN_AWAY_HOURS` in `wrangler.jsonc`.
- **Code:** rules in `public/js/lesson-plans.js` (pure, tested), app side in `public/js/lesson-plan-store.js` and `public/js/views/plan.js`, Worker side in `src/lesson-plan.js` (`GET /api/lessons/mistakes`, `POST /api/lessons/polish`, the overnight job). Plans live in your synced progress (`lessonPlans`), so no migration is needed.

## Placement conversation

**Chat → AI partners → Find your level** (also on the Today screen) is a level test that doesn't feel like one.

- **You set it up:** any topic you like (or pick a suggestion), 3, 5, 10 or 15 minutes, and your own language.
- **You text first, and that starts the clock.** Chloé, the partner, replies like a native speaker: natural French at normal complexity, on your topic, with real follow-up questions. Behind the scenes she runs it like an oral placement interview, inviting you to narrate the past, talk about plans, give opinions and imagine hypotheticals, and gently raising the difficulty when you cope.
- **Help only when you really need it.** If you show you didn't understand ("pardon ?", "je comprends pas", an unrelated answer, a question in your own language), she re-says it in **simpler French**. Only if you're still lost does she give a short **translation into your language**, then carries straight on in French. Mistakes and short answers don't trigger help. There are no corrections and no hints during the test.
- **Hidden assessment:** every reply carries an assessor note, a running CEFR estimate and whether you understood, which you never see. When time runs out (or you end early), a separate review of the whole transcript produces your **CEFR level (A1–C2)** with a confidence rating, a level for each skill (understanding, range, accuracy, fluency, interaction), strengths, priorities, corrections quoted from your own messages, and the conversation moves to learn first.
- Your coach, chat partners and daily scenes then match your level (A1–C1; a C2 result gets C1 content). Past placements are kept on your device.

The conversation runs on `claude-haiku-5-5` for quick, low-cost replies. The report uses `claude-opus-5-5` at medium effort (`src/placement.js`).

## Chat: friends and AI partners

The **Chat** tab (formerly Coach; `#/coach` still works) has two halves behind a switch at the top: **Friends**, real people you text, and **AI partners**, the AI characters with missions plus the tools. It opens on the half you picked last on this device; the first time, on Friends if you have any, otherwise AI partners. AI partners keep their illustrated portraits and an "AI" label; friends get their initial and name, and each conversation's header says which it is.

## Friends: practise with real people

**Chat → Friends** (also on Today). Learners with an account invite each other and text in French, and the conversation works like the AI partners:

- **Invite, with consent:** *Add a friend* makes an invite link to share or copy, or emails an invite from the app. Each invite is for one person: it works once, for 14 days, and can be cancelled from **Waiting for them to accept** (email invites are listed by a masked address like b••@example.com; the address itself is never stored). Opening an invite shows who it's from and asks: *"Ada would like to practise French with you. If you accept, you can message each other. You can remove or block them at any time."* Only tapping **Accept** makes you friends and opens a conversation; *Not now* does nothing. Signed out, it asks you to create an account and brings you back. Friends see the name you choose, never your email. **Remove and block** deletes the conversation and stops them adding you again.
- **See each other's progress:** each friend in the list shows their streak, level and XP this week; in a conversation, the flame button opens a small panel with their streak, best streak, level, XP this week, the days they practised this week and how many words they know (from My words), plus "You both practised today" when you did. No rankings. **Share my progress with friends** (on by default; in Chat → Friends and Settings) turns it off. Only these numbers are shared, and only with friends: the Worker works them out when you sync (`public/js/friend-progress.js`) and keeps just the summary in D1 (`progress_summary`), never your email, notebook, chats or words.
- **Live:** an open chat checks for new messages every 2.5 seconds (slower when the app is in the background), with "Seen" receipts and an unread badge on the Chat tab.
- **One Chat page:** three tabs. **Messages** lists your friends and groups together, newest first, with the last message, the time, unread badges and a friend's streak, plus a line when friends have new activity and the AI partners as a row of faces; **Activity** is what friends practised (with Bravo, and a badge for what's new); **AI partners** has the characters and tools. **+ New** (header) adds a friend by link or email or starts a group; your face (header) opens your profile and what friends see.
- **Highlights as you go:** phrases from the course light up in both people's messages the moment they're sent, found on the device with no AI (accents optional). Phrases already in your reviews get a yellow underline; tap any highlight for its meaning and *Add to reviews*.
- **Language tips on every message, for both of you:** after you send a message, the coach (`claude-haiku-5-5`) reviews it: each mistake with its fix and a one-line reason, a more natural version, the conversation moves you used and a vocabulary upgrade. Your friend sees the tips too (turn that off with *Show my language tips to friends* in Chat → Friends; your XP is always private). It uses the same trial, limits and billing as the coach, and each version of a message is coached (and charged) once.
  - **A soft glow in each bubble tells you at a glance**, the same for both people and built like the glows on the app's cards: calm glass bubbles whose bottom-right corner glows **green** (perfect), **blue** (nearly there), **yellow** (a few fixes), **orange** (worth a rewrite) or **red** (needs another go), blending between bands. The words keep the normal ink colour; bubbles not coached yet have no glow. A **perfect** message (nothing to fix) also gets a glowing green border and **+2 bonus XP** (a real sentence of 3+ words, not a pasted reply idea; rewriting a message into a perfect one earns it too).
  - **Red means "look here", and nothing else does:** the parts of the message the coach found wrong are highlighted red right in the bubble. Course phrases and the sentence anatomy are quiet neutral marks (still tappable), so they're never mistaken for mistakes.
  - **The small glowing "i"** in the bubble's corner (the same colour as the glow) opens the bubble in place: the **% correct** (the share of words that aren't part of a mistake; a message that needed fixing tops out at 85%, an unnatural-but-understood one at 95% and never drops below 70%), each fix with its reason, the natural version (with audio and *save to notebook*) and the upgrade. Close it and carry on, or **Rewrite** the message. The scale (`TIP_STOPS`) is one table in `public/js/tips.js`; the glow strength is the app's `--glow-a`.
  - **Graded in context, texting French included:** the coach judges each message as a turn in the conversation (short answers, fragments and words that point back to earlier messages are fine when they fit) and treats texting and spoken French as real French: *mnt, bcp, chais pas, t'es, y a, pcq*, a dropped *ne*, no capitals or accents are never mistakes, unless the register is formal and slang would really sound wrong (then it's one "Tone" note). As a safety net, a "fix" that only spells out texting French is dropped (`isTextingOnly`, `settleFeedback` in `public/js/tips.js`).
  - **Another language:** a message written in English (or another language) isn't graded: no %, no glow, no perfect bonus, only effort XP. The tip says *Not graded · You wrote this in English* and shows how to say it in French, and the AI partner answers in simple French that models it. A mostly-French message with some English is graded, with the English counted as fixes, and tops out at 90% (*part English*). Older notes are checked too, so an English message never shows as "100% Spot on".
  - **Rewriting:** the message shows as *Edited*; both of you can open it to read the original, with what was wrong in it and its first score, and the new words are coached again (the XP already earned stays; up to 5 rewrites). Rules in `public/js/tips.js` (pure, tested), markup in `public/js/views/tip-panel.js`.
  - **Your rewrites become flashcards:** once a rewritten message is 100% correct, the pair (how you first put the thought together, and how it's actually said) becomes a personal review card in **Practice → From your messages** (and in the Sprint warm-up when due). The front shows what you first wrote; you say or type it as natural spoken French; the back shows your 100% version with the changed words marked, the coach's fixes and your first score. An exact match grades itself, otherwise you compare and rate how close you were (there's more than one natural way to say a thing). Only pairs whose final version scored 100% count, and only the writer gets them (`GET /api/friends/rewrites`, rules in `public/js/rewrites.js`, device copy in `public/js/rewrite-store.js`; no migration needed).
- **XP and progress in real time:** every message earns XP (effort first, more for natural French and new moves, the same rules as the AI chats), and a strip at the top of the chat shows what you've practised in it: XP, moves used, course phrases spotted (by you or them), and new words.
- **Reply ideas** and **Suggest a topic** (a speaking prompt with phrases to try) when the conversation stalls. *Explain selection* works on either person's messages.

- **Profiles:** a photo, your name and a unique **@username** (3–20 lower-case letters, numbers, `_` and `.`). Friends see them in the list, the conversation header and each other's profile page (**#/friend/<room>**, with progress, activity and words). Photos are shrunk to a 384 px square in the browser, checked again by the Worker (JPEG, PNG or WebP by their own bytes, 256 KB at most, never SVG), stored in R2 under `avatars/` and shown only to you and your friends (not through groups). Rules in `public/js/profile-rules.js`, UI in `public/js/profile.js`.

Server: `src/social.js` (friends, profiles, invites, messages, rewrites, friend progress) and `src/peer.js` (coaching and reply ideas), tables in `migrations/0002_friends.sql`, `0003_friend_progress.sql` and `0006_profiles_and_tips.sql` (run `npx wrangler d1 migrations apply parlons-db --remote` after pulling). Code is live as soon as it merges but migrations are applied by hand, so the Worker checks for migration 0006's columns (`schemaReady` in `src/social.js`, re-checked every 10 s while missing): until it is applied, friends and conversations keep working on the old queries, the app shows a notice, and photos, usernames, the tips setting and rewriting answer `update-pending`. Messages are stored in D1 so both people can read them; deleting an account deletes its friendships and conversations.

## Friends, together: activity, words and groups

- **Friends' activity** (top of Chat → Friends, and **#/feed** for the last two weeks): when a friend syncs, the Worker compares their new progress summary with the last one and adds what changed: XP earned (added up within two hours), new words they now know (named, if they share their words), a new level, and streak milestones (3, 7, 14, 30… days). Tap **Bravo** to cheer a friend; you see who cheered yours. Only accepted friends see it, only while you share your progress; turning sharing off deletes it. Items are kept 30 days (`src/feed.js`, rules in `progressEvents()` in `public/js/friend-progress.js`).
- **A friend's profile** (#/friend/<room>, from their avatar or the progress panel): their progress, recent activity and **their words** (the 600 they met most recently in My words, with level and English), searchable, with **+** to add one to your notebook. **Share my words with friends** (on by default, only while progress is shared) controls this.
- **Share words:** in any conversation (or My words → *Share words with a friend*), pick up to 50 from your notebook or My words, give the list a title, and send it. It arrives as a card the other person can add to their notebook with one tap.
- **Group chats:** Chat → Friends → *Start a group* with some of your friends. Everything a friend chat has works in a group (highlights, private coaching, XP, reply ideas, topics, shared words), plus who said what and "Seen by…". Anyone in a group can add their own friends, rename it or leave; the last one out deletes it. Being in a group with someone doesn't show you their progress or words: that stays between friends.

Tables in `migrations/0005_social.sql`.

**XP rewards.** XP can be spent on the Rewards page (`#/rewards`, `public/js/rewards.js`): streak freezes (50 XP, hold up to 2; one is used automatically for a missed day, only when it saves the streak) and chat bubble colours (120 XP each). Your XP total never goes down: purchases are a grow-only ledger kept with your progress, so devices merge without double-spending. Rewards are device-side and cosmetic, so they cost the server nothing.

**Definitions without the AI.** A looked-up word is served from the shared dictionary when it's there. When it isn't and the learner can't use the AI (signed out, allowance used up, over budget, or no key on the server), `src/wiktionary.js` fetches the French entry from Wiktionary, saves it for everyone (`source = 'wiktionary'`), and the app shows a CC BY-SA credit link. Inflected forms ("mange") are explained through their dictionary form ("manger"). With no AI, the cron job also fills the words learners keep meeting from Wiktionary, 15 per run. `WIKTIONARY_BASE` overrides the host (for tests).

**Friend message emails.** Settings → Notifications asks permission before Parlons emails anything optional (`src/notify.js`, migration `0007`). The hourly cron sends one digest ("Ben wrote to you", never the message text) to someone who allowed it and switched on *Messages from friends*, when a 1:1 message has sat unread for an hour and they haven't been in the app for two. At most one digest per six hours; group chats aren't emailed. It needs migration `0008` and an `APP_URL` var (the site's public address, used for links in the email); without them nothing is sent.

**Practice reminders.** Same hourly cron, for people who switched on *Practice reminders*: one short email once they've been away a day, at most one per three days, only between 10:00 and 19:00 UTC (time zones aren't stored), and none to anyone away more than two weeks. It mentions their streak only while it's still alive. Needs migration `0009` and `APP_URL`; without them nothing is sent.

**Photos on cards.** Any notebook card can carry an optional photo: add one when you save a phrase (camera or photo library), or later with the camera button on its row (`public/js/photos.js`, `views/card-media.js`). A card with a photo is sometimes asked as the picture itself ("Which word is this?", then type it), and the picture shows when the card is introduced. Photos are shrunk to about 700 px and kept in this device's IndexedDB, so they work offline; they are not synced (the card's words and schedule are, and a card whose photo is on another device simply shows without it). For offline help, *Save definitions* in the Notebook fetches dictionary entries onto the device: free from the shared library first, and only words nobody has looked up go to the AI, at most 8 per tap and only when pressed. Each answer is kept on the device and in the shared library, so it's paid for once.

## Progress: streak calendar and fluency forecast

**Today → your calendar** (or tap the streak).

- **Calendar:** practised days join into a band that gets hotter the longer the streak runs (yellow → orange → red → magenta at 30+ days). A ring marks days you met your goal; today pulses if your streak is waiting on it. Future days show your next placement test, when you should reach each level, and upcoming streak milestones (7, 14, 30…).
- **Fluency forecast:** "Fluent (C1) around May 2030 at 16 min a day". It starts from your last placement result (where within the level too) plus the practice since, and assumes your average over the last two weeks, rest days included. Choose *Conversational (B2)* or *Fluent (C1)* as your goal, and drag the *What if* slider to see how more practice moves the date. Levels use typical guided-learning hours for French, so dates are shown as months.
- **Placement tests:** suggested when your forecast says you're reaching the next level, and at least monthly, but never sooner than two weeks after the last one. Pick another day (in the card or by tapping the calendar), go back to the suggestion, or take it right now.
- **Study time** is measured while the app is on screen and you're using it (idle after 90 seconds); older days are estimated from XP. It syncs with the rest of your progress.

The rules (hours per level, pace window, test spacing, streak milestones) are all at the top of `public/js/forecast.js`.

## Design

The brand is "conversation as subtitles": ink-black stages, subtitle-yellow captions for the French you're aiming for, and Yves Klein blue for actions.

The current look is the **calm glass** redesign (the "Parlons calm redesign" canvas):

- **One heading and one short line per card.** Everything else is one tap deeper. Sprint steps and reviews open full screen; a phrase opens as a sheet (swipe or use the arrows for the next one).
- **Big targets:** cards are 84px or taller, buttons 56px, with 18–20px padding.
- **Layered glass surfaces:** a light top edge, a soft shadow and a gentle colour glow. Each place has its colour: Klein blue for Today, violet for the Library, teal for Practice, coral for dialogues and Chat. Yellow stays for French captions and the streak. Hero cards (the Sprint, reviews, partners) stay on a dark stage in both themes.
- **Quiet gamification:** the streak, the XP ring and the Sprint progress sit at the edges, never in the reading path.
- **Four places, not five:** Today, Library, Practice and Chat. Dialogues live in the Library; account and settings sit behind the avatar (phones) or at the foot of the sidebar (desktop).

- **Type:** all reading text, every French phrase and the interface use [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/), made by the Braille Institute for legibility: letters that are easy to confuse in most typefaces (l / I / 1, O / 0, rn / m) are drawn to be distinct. Labels and timecodes use Atkinson Hyperlegible Mono. Headlines use [Instrument Sans](https://fonts.google.com/specimen/Instrument+Sans), set semi-condensed and semibold. All are self-hosted from `public/fonts/` under the SIL Open Font License; the license files sit next to them.
- **Motion:** [Motion](https://motion.dev) (vendored in `public/vendor/motion.js`, MIT) for springy, staggered entrances and answer feedback, plus the browser's View Transitions API for page changes. Everything respects *reduced motion*.
- Light and dark themes follow the system (or Settings → Appearance). Dark is the redesign as drawn; light keeps the same glass structure on warm paper. Phones get a floating four-tab bar; desktop gets a sidebar.

## The idea: learn phrases by the job they do

Most courses group phrases by topic (food, travel…). Real conversation is built from **moves**: reacting, hedging, conceding, buying time, telling a story, changing the subject. Every phrase in the app is tagged with the move it performs. Once you know the 16 moves, you start *hearing* them in podcasts and series, and you always have a phrase ready for each one.

| Move | Examples |
| --- | --- |
| React & show interest | Ah bon ? · Sans blague ! · Tu m'étonnes ! · Quelle galère ! |
| Agree / Disagree politely | Carrément · Je suis plutôt d'accord · Pas forcément · Ça m'étonnerait |
| Give an opinion / Soften & nuance | J'ai l'impression que… · Il me semble que… · Disons que… · a priori |
| Buy time | Bah… · En fait… · Enfin… · Comment on dit… ? |
| Tell a story | Figure-toi que… · Du coup… · Et là… · Le pire, c'est que… · Bref |
| Link & contrast ideas | En revanche · D'ailleurs · Quant à… · Or… · Dans la mesure où… |
| Check & clarify | Comment ça ? · Si je comprends bien… · C'est-à-dire ? |
| Suggest & invite | Ça te dirait de… ? · Et si on… ? · Ça marche ! |
| Express feelings | J'en ai marre · Ça me saoule · J'ai hâte · Ça me tient à cœur |
| Concede & persuade | Je te l'accorde · Certes… mais… · Il n'empêche que… · quand même |
| Imagine & advise | Si j'étais toi… · Tu ferais mieux de… · Au pire… · Ça vaut le coup |
| Emphasise | Ce qui me plaît, c'est… · Moi, je… · Je t'assure · Surtout pas ! |
| Express intentions & missed plans | Je voulais… · Je comptais… · J'ai failli… · J'aurais dû… |
| Steer the conversation | Au fait… · Sinon… · Pour en revenir à… · Bon, je vais te laisser |

## What's in it

- **Streak calendar:** tap the flame (top bar or Today) to see your current and best streak and a month-by-month calendar of the days you practised, with the days you met your goal lit up.
- **Today:** the Sprint, then a rail of next steps (spot the moves in today's dialogue, the move of the day, a 2-minute speaking prompt, scene progress), a daily XP goal, a streak and a weekly chart.
- **Double-tap any French word** anywhere in the app, **or highlight a phrase** (or part of a sentence) and tap the *Look up* button that appears once you stop selecting: a dictionary card opens with the translations, what it means in that sentence, its form (e.g. "1st person of aller"), register, a usage note, examples and related words, plus where you've already met it in the course.
- **One shared dictionary, AI only once per word.** An entry is looked up on the device first (IndexedDB, works offline), then in the app's shared library in D1 (`src/dictionary.js`), and only a word or phrase nobody has ever looked up goes to the AI; its answer is saved for every learner. The sentence-specific line is cached per sentence too, and a new sentence for a known word asks only for that one line. Library answers are free: no AI call, no trial allowance, and they work signed out. Devices download the most looked-up entries about once a day and quietly fetch library entries for French words that appear on screen, so a train ride without signal still has a dictionary. An hourly cron (`DICT_PREFILL_PER_RUN` in `wrangler.jsonc`, 0 turns it off) fills in words learners keep meeting, then the most common words, using at most half the daily AI budget.
- **My words** (Library): your own word and phrase library that fills itself. Every word gets a level, *Known*, *Getting there* or *New to you*, from what you do: using a word in a chat lifts it, getting it right in a lesson lifts it, looking it up or missing it drops it. After a placement conversation the most common words below your level start as known (`public/js/data/common-words.js`). Phrases take their level from their review cards. You can change any level by hand from the dictionary card.
- **Conversation partners have faces:** an original illustrated portrait for each character (`public/js/avatars.js`).
- **Library:** a front page with where you left off and one card per shelf.
  - **Moves:** 199 phrases in 16 conversation moves, each with a register label (casual / everyday / formal), an example in context, audio and usage notes. Searchable in French or English.
  - **How French works:** the patterns underneath the phrases, in four groups. **Tenses & moods** (10: présent to impératif, each with when to use it, how it's built, endings, signal words, examples and a common trap), **Contrasts** (5, where the choice changes the meaning: imparfait vs passé composé, futur proche vs futur simple, conditionnel vs futur, être vs avoir, indicatif vs subjonctif), **Irregular verbs** (18, each with its présent table, key stems, all six tenses and the verbs that share its pattern) and **Word patterns** (16 English → French endings with false friends, gender by ending, prefixes, suffixes and word families). Every table comes from the conjugation engine, and each page has a *Drill this* button.
  - **Say it better:** 40 plain "textbook" sentences, each with a casual and a refined native alternative (*Je suis très fatigué* → *Je suis crevé* / *Je suis épuisé*).
  - **Spoken French:** the 10 rules textbooks skip (dropped *ne*, *on* for *nous*, *t'as*, questions by intonation, "Mon frère, il…", clefts, *ça*, *faut que*, tags, verlan), written vs spoken side by side.
  - **Vocabulary:** 94 words in 6 sets: power verbs (*aborder, susciter, s'avérer…*), idioms, casual French, nuanced adjectives, words for discussions, and false friends.
  - **Notebook:** phrases you collect from the coach, the dialogues, or real life. They can be practised like everything else.
  - **Resources:** curated podcasts, YouTube channels, series, speaking-partner platforms, tools and books, each with *how to use it* for pattern-mining, plus the **Listen → Spot → Steal → Use** method and a balanced weekly plan.
- **Library → Dialogues:** 9 annotated conversations (catching up, making plans, a debate, a story, a meeting, a dinner, a complaint, asking for advice) at B1–B2 across casual and formal registers.
  - **Read:** every move highlighted; tap one to see what it does and save it.
  - **Spot:** the highlights are hidden and you hunt for them, either all moves or one kind ("find the 4 concessions"). This trains your ear to notice patterns.
  - **Shadow:** each line is spoken, then you get a timed pause to repeat it. If your browser supports speech recognition, it scores your pronunciation.
- **Practice:** spaced repetition (an SM-2-style scheduler) across moves, vocabulary, upgrades and your notebook. Exercises get harder as you learn: meaning → *what is this phrase doing?* → fill the gap in context → type it in French → say it aloud. Misses come back later in the same session. Typing is forgiving: accents are optional, and *(e)* endings and small typos are accepted.
  - **Conjugation:** 26 verbs (the 18 irregulars plus parler, finir, vendre, manger, commencer, appeler, acheter, préférer) in six tenses (présent, passé composé, imparfait, futur simple, conditionnel, subjonctif): 936 forms on the same spaced repetition. A new form is a choice between neighbours (*nous irons* or *nous irions*?); once known, you type it. Typing is strict on endings (one letter separates futur and conditionnel) but forgiving on accents, pronouns and *(e)* agreement, and if you type a real form of the wrong tense it tells you which.
- **Chat → AI partners**
  - **Conversation partners:** 8 characters (a friend at a café, a contrarian at dinner, a job interviewer, your landlord…). Each gives you a **mission** that needs specific moves. Every message you send gets a more natural version, the moves you used, a vocabulary upgrade and reply ideas.
  - **Say it naturally:** type what you want to say (in English or rough French) and get it back in three registers, with the reusable chunks and vocabulary upgrades pulled out.
  - **Pattern spotter:** paste any French (a podcast transcript, subtitles, a message) and every conversation move is highlighted, with the best phrases picked out to save.
  - **Speaking prompts:** 18 topics, each with target moves. Talk for two minutes (dictated in Chrome, Edge and Safari), see which target moves you used, then get a natural rewrite of what you said. The timer, dictation and move check work without AI.

Audio uses the browser's built-in French voices (free and offline). Pick a voice and speed in Settings. "Natural" or "Enhanced" voices sound best.

## Your data

Progress, notebook, chats and vocabulary are saved on your device first, so the app is an installable PWA that works offline (except the AI features). Use **Settings → Export backup** to keep a copy.

**Accounts are optional.** Create one (email, password and an emailed code) to sync your progress across devices and to use the AI features free for a short trial. After the trial the AI pauses and everything else, including your saved progress, stays free. Your vocabulary can be exported as a CSV, and you can import a word list from elsewhere. See [`docs/accounts.md`](docs/accounts.md) for how it works and [`docs/pricing.md`](docs/pricing.md) for costs and limits.

## Architecture

```
public/              Static app (no build step), served from Cloudflare's edge
  index.html, app.css, sw.js, manifest.webmanifest
  js/main.js         Shell, router, Today, Library, Settings
  js/views/          sprint.js (the daily loop), practice.js (shared player),
                     dialogue.js (Read/Spot/Shadow), chat.js (the Chat tab's switch),
                     coach.js (AI partners), friends.js, progress.js
  js/forecast.js     Fluency forecast, placement-test plan, streaks (pure, tested)
  js/highlight.js    Finds course phrases in chat messages, on the device
  js/social.js       Friends API client and unread checks; activity.js measures study time
  js/friend-progress.js  The progress summary friends see (pure, shared with the Worker)
  js/anim.js         Motion helpers and page transitions
  js/adaptive.js     Evidence from chats feeding practice
  js/data/scenes.js  Intention-first scenes used by the Sprint, A1 to C1
  js/scene-rules.js  Which scene is next, and the checker for personalised scenes (shared with the Worker)
  js/custom-scenes.js  "Made for you" scenes: the learner profile, when to ask, storing them
  js/data/           Course content: functions.js (moves + phrases), words.js,
                     upgrades.js, spoken.js, dialogues.js, resources.js,
                     prompts.js, scenarios.js
  js/content.js      All practisable items and practice tracks
  js/session.js      Builds practice sessions (pure, tested)
  js/conjugate.js    Conjugation engine: forms, stems, glosses, strict answer check (pure, tested)
  js/data/grammar.js "How French works": tenses, contrasts, irregular verbs, word patterns
  js/views/grammar.js  The How French works shelf and its pages
  js/srs.js          Spaced-repetition scheduler
  js/answer.js       Forgiving answer checking for typed French
  js/store.js        Local storage, streaks, XP, notebook, backup
  js/account.js      Signed-in state and background sync (merge.js holds the merge rules)
  js/vocab.js        Vocabulary tracking, CSV import and export
  js/speech.js       Text-to-speech and speech recognition
src/worker.js        API Worker: the AI routes, /api/auth/*, /api/me, /api/sync, /api/friends*, /api/rooms/*, /api/status
src/social.js        Friends, invites and conversations; peer.js: coaching and reply ideas in them
src/auth.js          Accounts: sign-up, email code, login, reset, delete (sessions in session.js)
src/sync.js          Progress sync to R2; usage.js, gate.js, entitlement.js: AI trial, limits, cost records
migrations/          D1 schema (users, sessions, profiles, AI usage)
src/coach.js         Prompts and JSON schemas for the coach features
src/scene.js         "Made for you" scenes (/api/scene); scene-input.js checks what goes in and comes out
src/placement.js     Placement conversation: per-turn partner and the final CEFR report
src/claude.js        Shared Claude API call (structured output, refusal fallbacks, errors)
tests/               Content integrity, answer checking, scheduler, session builder, conjugation
```

**AI models:** conversations (chat, placement chat, friend coaching, explain-a-selection) and the dictionary run on `claude-haiku-5-5`, for speed and cost. "Say it naturally", the pattern spotter and "Made for you" scenes (at medium effort) run on `claude-opus-5-5`, where nuance matters most. All of them use structured JSON output, low effort for quick responses and prompt caching; the Opus calls also use server-side refusal fallbacks (Haiku has none, so a refusal there shows "try rephrasing"). The AI tags phrases with the same move ids as the library, so its output links back to the course.

**Content rules:** dialogue markup is `[move:phrase]`. Never change an existing item `id` (`react.1`, `idioms.4`, `conj.aller.futur.nous`, …): saved progress is keyed by it. `npm test` checks that ids are unique, that every dialogue tag is a real move, and that every multiple-choice question has exactly one right answer.

## Develop

```bash
npm install
npm run dev     # http://localhost:8787
npm test
```

To try the coach locally, copy `.dev.vars.example` to `.dev.vars` and add a Claude API key.

## Deploy (Cloudflare Workers)

```bash
npx wrangler deploy
```

Or connect the repository in the Cloudflare dashboard (**Workers & Pages → Create → Import a repository**) so every push to `main` deploys, as with `learn-lingala`.

### Accounts

The Worker needs a D1 database (`DB`), an R2 bucket (`PROGRESS`) and the Email Service binding (`EMAIL`); all three are declared in `wrangler.jsonc`. Create the tables with `npx wrangler d1 migrations apply parlons-db --remote` (run it again after pulling new migrations, such as `0002_friends.sql` for friends `0003_friend_progress.sql` for friend progress and single-use invites, and `0004_dictionary.sql` for the shared dictionary). The free trial length and spending limits are `vars` in the same file. Full details: [`docs/accounts.md`](docs/accounts.md).

### Turn on the AI coach

1. Create an API key in the [Claude Console](https://platform.claude.com/) and set a monthly spend limit there.
2. `npx wrangler secret put ANTHROPIC_API_KEY`
3. AI features are available to signed-in learners during their free trial (and to paid or prepaid accounts afterwards). Every call is rate-limited per learner, counted per day, and recorded with its cost; a daily spending cap (`DAILY_BUDGET_USD`) pauses the AI for everyone if reached. See [`docs/pricing.md`](docs/pricing.md).
4. **Optional:** `npx wrangler secret put ACCESS_CODE` with a passphrase, then enter it in the app under **Settings → Coach access code**. It lets you (the owner) use the coach without an account, unmetered, for testing.

Until the key is set, the coach shows a notice and everything else works.

### Turn on Parlons Pro (Stripe)

After the free trial, the AI features need Parlons Pro ($14.99 a month or $99 a year, set in `wrangler.jsonc`). Apply `migrations/0011_billing.sql`, then `npx wrangler secret put STRIPE_SECRET_KEY` and `npx wrangler secret put STRIPE_WEBHOOK_SECRET`. The webhook endpoint, events and customer-portal setup are in [`docs/pricing.md`](docs/pricing.md). Without the keys the app shows Pro as coming soon.

> The AI is good at natural French but can still make mistakes. Check anything surprising against Reverso Context or a native speaker.

## Ideas for next

- Native-speaker recordings for the dialogues (stored in R2) instead of browser voices
- More dialogues at C1 (arguments, humour, irony) and regional varieties (Québec, Belgium, Africa)
- Listening drills: hear a clip, name the move
- Offline conversation practice from your saved vocabulary (no AI), handing back to the AI when you're online
- Payments: prepaid AI credit packs and a subscription (see `docs/pricing.md`), then Google sign-in

## Adaptive chat (experimental)
Choose blue or green original bubble themes in chat. Joey is a fictional cousin. Optional challenges appear periodically; accepting a challenge does not reveal its example. Select any word/phrase in a message and choose Explain selected text (or double-click a word). Explanations use the existing server-side Claude credential. Conversation observations are mapped to stable course pattern IDs. Exposure and help add due cards, not mastery; independent use is recorded separately. Practice offers a personalized queue and shows chat exposure across existing tracks. The existing course is track-based, not a numbered unlock path. All progress is local and included in backups. No API credential is exposed in the browser.

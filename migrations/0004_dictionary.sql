-- The shared French dictionary. Every word or phrase any learner looks up is explained by the
-- AI once, saved here, and served to every other learner from then on without another AI call.
-- An entry is split in two: the part that is true of the word everywhere (translations, form,
-- examples...) and the one line that explains it in a particular sentence, which is cached per
-- sentence (the app's own lessons and dialogues repeat the same sentences for every learner).

CREATE TABLE dict_entries (
  key TEXT PRIMARY KEY,                  -- the word or phrase: lower case, NFC, ’ → ', single spaces
  word TEXT NOT NULL,                    -- as first looked up
  kind TEXT NOT NULL DEFAULT 'word',     -- 'word' | 'phrase'
  entry TEXT NOT NULL,                   -- JSON: the sentence-independent dictionary entry
  model TEXT,                            -- which model wrote it
  source TEXT NOT NULL DEFAULT 'lookup', -- 'lookup' (a learner asked) | 'prefill' (the background job)
  hits INTEGER NOT NULL DEFAULT 0,       -- lookups served, AI or not: what devices download first
  created_at INTEGER NOT NULL,
  last_hit_at INTEGER
);
CREATE INDEX dict_entries_hits ON dict_entries(hits DESC);

CREATE TABLE dict_contexts (
  key TEXT PRIMARY KEY,                  -- SHA-256 of "<entry key>|<normalised sentence>"
  word_key TEXT NOT NULL,
  in_context TEXT NOT NULL,              -- what the word means in that sentence
  hits INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX dict_contexts_word ON dict_contexts(word_key);

-- Words learners met (in conversations, lessons, friends' messages) that the dictionary doesn't
-- have yet. The background job fills the most-met ones first, so they are ready before anyone
-- double-taps them, and can be read offline once a device has synced.
CREATE TABLE dict_wanted (
  key TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 1,
  first_seen INTEGER NOT NULL
);
CREATE INDEX dict_wanted_seen ON dict_wanted(seen DESC);

-- Friend progress, and invites that need the other person's consent.

-- A small summary of each learner's progress, worked out by the Worker each time they sync
-- (public/js/friend-progress.js), so the friends list never has to read anyone's progress
-- document. Friends see it only while `share` is 1; with sharing off, only the choice is kept.
CREATE TABLE progress_summary (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  share INTEGER NOT NULL DEFAULT 1,      -- "Share my progress with friends"
  as_of TEXT NOT NULL,                   -- the learner's local day when it was worked out (YYYY-MM-DD)
  last_day TEXT,                         -- the most recent day they practised (on or before as_of)
  run INTEGER NOT NULL DEFAULT 0,        -- the streak that ends on last_day
  best INTEGER NOT NULL DEFAULT 0,       -- their longest streak
  level TEXT,                            -- A1–C2: latest placement, else their chosen level
  week TEXT NOT NULL DEFAULT '[]',       -- JSON: XP on each of the 7 days ending on as_of, oldest first
  known INTEGER NOT NULL DEFAULT 0,      -- words at "Known" in My words
  updated_at INTEGER NOT NULL
);

-- Invites are person to person now: each link or email invite works once, for 14 days, and
-- the inviter can cancel it. A friendship (and so a conversation) only exists once the invited
-- person has tapped Accept.
ALTER TABLE invites ADD COLUMN kind TEXT NOT NULL DEFAULT 'link'; -- 'link' | 'email'
ALTER TABLE invites ADD COLUMN email_mask TEXT;                   -- e.g. b••@example.com (never the address)
ALTER TABLE invites ADD COLUMN expires_at INTEGER;                -- ms since epoch
ALTER TABLE invites ADD COLUMN accepted_at INTEGER;               -- set once someone accepts: the invite is spent
ALTER TABLE invites ADD COLUMN accepted_by TEXT;

-- Links made before this migration were reusable. Each still works once, for 14 more days.
UPDATE invites SET expires_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 + 14 * 86400000 WHERE expires_at IS NULL;

CREATE INDEX invites_pending ON invites(user_id, revoked, accepted_at, expires_at);

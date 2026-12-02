-- Friends, more social: an activity feed of friends' progress, word lists friends can see,
-- words shared in conversations, and group chats.

-- The activity feed. Worked out by the Worker when a learner syncs (src/feed.js): XP gained,
-- new words known, a new level, a streak milestone. Friends see it only while the learner
-- shares their progress; turning sharing off deletes it. Kept for 30 days.
CREATE TABLE activity (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                    -- 'xp' | 'words' | 'level' | 'streak'
  day TEXT NOT NULL,                     -- the learner's local day (YYYY-MM-DD)
  xp INTEGER NOT NULL DEFAULT 0,
  detail TEXT,                           -- JSON: { n, words } | { level } | { days }
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL            -- XP within the same couple of hours is added to one item
);
CREATE INDEX activity_user ON activity(user_id, updated_at);

-- A friend's "well done" on an activity item.
CREATE TABLE activity_cheers (
  activity_id TEXT NOT NULL REFERENCES activity(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (activity_id, user_id)
);

-- "Share my words with friends" (on by default; only while progress is shared too).
ALTER TABLE progress_summary ADD COLUMN share_words INTEGER NOT NULL DEFAULT 1;

-- The words a learner's friends can browse: the most recent 600 from My words, with their
-- level and English. Worked out at sync time; deleted when word sharing is off.
CREATE TABLE word_lists (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  words TEXT NOT NULL,                   -- JSON: [[word, level 0–2, english, when], …] newest first
  total INTEGER NOT NULL DEFAULT 0,      -- how many words they have in all
  hash TEXT NOT NULL,                    -- so an unchanged list isn't written again
  updated_at INTEGER NOT NULL
);

-- Group chats between friends. Anyone in a group can add their own friends to it.
CREATE TABLE chat_groups (
  id TEXT PRIMARY KEY,                   -- 'g-' + uuid, so room addresses can tell groups apart
  name TEXT NOT NULL,
  owner TEXT,                            -- who made it (passed on if they leave)
  created_at INTEGER NOT NULL,
  last_message_at INTEGER
);

CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  read_at INTEGER NOT NULL DEFAULT 0,
  added_by TEXT,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user ON group_members(user_id);

-- Same shape as `messages`, for groups.
CREATE TABLE group_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  sender TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'text',     -- 'text' | 'topic' | 'words' | 'event' (joined, left, renamed)
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  coach TEXT
);
CREATE INDEX group_messages_room ON group_messages(room_id, updated_at);
CREATE INDEX group_messages_room_created ON group_messages(room_id, created_at);

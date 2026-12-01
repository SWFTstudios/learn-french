-- Friends and person-to-person conversations.
-- A learner shares an invite link (or emails one); whoever opens it while signed in becomes
-- their friend, and the two get a private conversation. Messages live here (not in R2) so
-- both people can read them; the AI coaching on each message is stored alongside it.

-- The name friends see. Email addresses are never shown to other learners.
ALTER TABLE profiles ADD COLUMN display_name TEXT;

-- Each learner has one live invite code at a time; making a new one retires the old link.
CREATE TABLE invites (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX invites_user ON invites(user_id, revoked);

-- Emailed invites, kept to rate-limit them (the address itself is stored only as a hash).
CREATE TABLE invite_emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX invite_emails_user ON invite_emails(user_id, created_at);

-- A friendship is also the conversation between the two. user_a < user_b, so a pair is stored once.
CREATE TABLE friendships (
  id TEXT PRIMARY KEY,
  user_a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  a_read_at INTEGER NOT NULL DEFAULT 0,  -- when each side last read the conversation (ms)
  b_read_at INTEGER NOT NULL DEFAULT 0,
  last_message_at INTEGER,
  UNIQUE (user_a, user_b)
);
CREATE INDEX friendships_b ON friendships(user_b);

-- Removing someone with "block" stops them adding you again from an old link.
CREATE TABLE blocks (
  blocker TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker, blocked)
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES friendships(id) ON DELETE CASCADE,
  sender TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'text',     -- 'text' | 'topic' (a suggested topic to talk about)
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,           -- bumped when coaching is added, so the other device picks it up
  coach TEXT                             -- JSON: { xp, why, moves, feedback?, upgrade?, evidence? }
);
CREATE INDEX messages_room ON messages(room_id, updated_at);
CREATE INDEX messages_room_created ON messages(room_id, created_at);

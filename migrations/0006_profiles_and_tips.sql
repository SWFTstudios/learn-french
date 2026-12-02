-- Profiles you can recognise (a username and a photo), language tips both friends can see,
-- and messages you can rewrite.

-- A unique handle, stored in lower case (@ada). Friends see it next to the display name.
ALTER TABLE profiles ADD COLUMN username TEXT;
CREATE UNIQUE INDEX profiles_username ON profiles(username) WHERE username IS NOT NULL;

-- The photo itself lives in R2 (avatars/<user id>). This counts uploads (0 = no photo), so a new
-- photo gets a new address and friends' browsers never show a stale one.
ALTER TABLE profiles ADD COLUMN avatar_v INTEGER NOT NULL DEFAULT 0;

-- "Show my language tips to friends": the coach's notes on a learner's messages (what was off, the
-- fix, the percentage that was right) are shown to the friend they were sent to as well. On by
-- default; with it off, only the sender sees them. XP is always private.
ALTER TABLE profiles ADD COLUMN share_tips INTEGER NOT NULL DEFAULT 1;

-- Rewriting a message keeps the first version, so both people can still read it. The tips on the
-- first version are kept inside `coach` (as `was`).
ALTER TABLE messages ADD COLUMN original_text TEXT;
ALTER TABLE messages ADD COLUMN edited_at INTEGER;
ALTER TABLE messages ADD COLUMN edit_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE group_messages ADD COLUMN original_text TEXT;
ALTER TABLE group_messages ADD COLUMN edited_at INTEGER;
ALTER TABLE group_messages ADD COLUMN edit_count INTEGER NOT NULL DEFAULT 0;

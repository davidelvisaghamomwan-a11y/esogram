-- Esogram D1 schema.
-- The Worker runs these statements on first request (see SCHEMA in src/index.js);
-- this file is the readable copy used to review or apply them by hand:
--   npx wrangler d1 execute <database> --remote --file=worker/schema.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  -- Firebase uid that owns this row. New accounts store it in `id` as well;
  -- old rows get it from scripts/link-account.mjs and keep their own id.
  firebase_uid TEXT,
  username TEXT UNIQUE NOT NULL,
  email TEXT,
  display_name TEXT,
  bio TEXT,
  website TEXT,
  location TEXT,
  avatar_key TEXT,
  is_private INTEGER NOT NULL DEFAULT 0,
  -- Stored profile counters, maintained by the triggers below.
  followers_count INTEGER NOT NULL DEFAULT 0,
  following_count INTEGER NOT NULL DEFAULT 0,
  posts_count INTEGER NOT NULL DEFAULT 0,
  phone TEXT,
  phone_verified INTEGER NOT NULL DEFAULT 0,
  email_verified INTEGER NOT NULL DEFAULT 0,
  verified_email TEXT,
  birthday TEXT,
  -- From Edit profile, so a second phone shows the same details.
  gender TEXT,
  pronouns TEXT,
  -- Self-service lifecycle. A account with either timestamp is hidden.
  deactivated_at TEXT,
  deletion_requested_at TEXT,
  deletion_reason TEXT,
  created_at TEXT NOT NULL
);

-- Accounts created before email existed need the column added first:
--   ALTER TABLE users ADD COLUMN email TEXT;
-- The Worker does that migration itself on first request (ensureSchema in src/index.js).
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase ON users (firebase_uid);

-- Removed with the move to Firebase Authentication: the `password_resets`,
-- `sessions` and `link_attempts` tables. The Worker drops them on its next
-- request (`DROP TABLE IF EXISTS` in ensureSchema).
--
-- A `users` table made earlier may still carry a `password_hash` column, because
-- D1 cannot always drop a column. Nothing reads it: the Worker tries the drop
-- once and, when the column is still there, writes '' into it for new rows.

CREATE TABLE IF NOT EXISTS follows (
  follower_id TEXT NOT NULL,
  following_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (follower_id, following_id)
);

-- Following feed impressions: one row per viewer and post they have seen.
CREATE TABLE IF NOT EXISTS user_seen_posts (
  user_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_user_seen_posts_user_last ON user_seen_posts (user_id, last_seen_at);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  subscriber_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(subscriber_id, creator_id)
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT, city TEXT, country TEXT,
  lat REAL, lng REAL, created_by TEXT, custom INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_locations_name ON locations (name);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  image_key TEXT NOT NULL,
  -- The video poster frame, or nothing for a photo.
  poster_key TEXT,
  -- Smart Media Engine: the 320 px thumbnail and the 1080 px feed preview, and
  -- the original file when Original Quality was chosen (otherwise NULL, because
  -- the original is not kept). Every key is unique to one upload.
  thumb_key TEXT,
  preview_key TEXT,
  -- Smaller H.264 copy of a video (Data Saver).
  low_key TEXT,
  original_key TEXT,
  media_type TEXT NOT NULL DEFAULT 'image',
  -- Server profile classification: 'photo' (photos and mixed carousels) or 'reel'.
  post_kind TEXT NOT NULL DEFAULT '',
  -- What the device measured and what it did to the file.
  mime_type TEXT,
  original_bytes INTEGER,
  optimized_bytes INTEGER,
  original_width INTEGER,
  original_height INTEGER,
  optimized_width INTEGER,
  optimized_height INTEGER,
  duration_ms INTEGER,
  frame_rate REAL,
  compression_format TEXT,
  quality TEXT,
  -- 'ready' once R2 holds the object; the row is only inserted after that check.
  upload_status TEXT NOT NULL DEFAULT 'ready',
  caption TEXT,
  title TEXT,
  link_url TEXT,
  linked_post_id TEXT,
  location_id TEXT,
  tags TEXT,
  audio_track_id TEXT,
  audio_title TEXT,
  audio_artist TEXT,
  audio_artwork_url TEXT,
  -- Photo music clip: where it starts and how long it plays (15 s at most).
  audio_start_at REAL NOT NULL DEFAULT 0,
  audio_duration REAL,
  -- Sound button off: the added music stays silent while its label and level remain.
  music_muted INTEGER NOT NULL DEFAULT 0,
  -- Profile pin: the newest pinned_at is first; NULL means not pinned.
  pinned_at TEXT,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  moderation_status TEXT NOT NULL DEFAULT 'approved',
  allow_comments INTEGER NOT NULL DEFAULT 1,
  allow_reuse INTEGER NOT NULL DEFAULT 0,
  content_disclosure TEXT NOT NULL DEFAULT 'none',
  ai_generated INTEGER NOT NULL DEFAULT 0,
  subscriber_preview_seconds REAL NOT NULL DEFAULT 0,
  scheduled_at TEXT,
  schedule_status TEXT NOT NULL DEFAULT 'published',
  scheduled_moderation_status TEXT
);
CREATE INDEX IF NOT EXISTS idx_posts_schedule_due ON posts (schedule_status, scheduled_at);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_private INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_playlists_user ON playlists (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS playlist_items (
  playlist_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (playlist_id, post_id)
);
CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist ON playlist_items (playlist_id, added_at DESC);

CREATE TABLE IF NOT EXISTS audios (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  artwork_url TEXT,
  is_original INTEGER NOT NULL DEFAULT 0,
  source_post_id TEXT,
  source_key TEXT,
  duration REAL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audios_owner ON audios (owner_id, created_at DESC);
CREATE TABLE IF NOT EXISTS audio_saves (
  audio_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (audio_id, user_id)
);
CREATE TABLE IF NOT EXISTS likes (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE IF NOT EXISTS reposts (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_reposts_user ON reposts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reposts_post ON reposts (post_id, created_at DESC);

CREATE TABLE IF NOT EXISTS post_tags (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, tagged_by TEXT NOT NULL, x REAL NOT NULL DEFAULT 0.5, y REAL NOT NULL DEFAULT 0.5, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, tag_time REAL NOT NULL DEFAULT 0, tag_track TEXT, UNIQUE(post_id, user_id));
CREATE INDEX IF NOT EXISTS idx_post_tags_post ON post_tags (post_id);
CREATE INDEX IF NOT EXISTS idx_post_tags_user ON post_tags (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS saves (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  parent_id TEXT,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  moderation_status TEXT NOT NULL DEFAULT 'visible',
  moderation_category TEXT,
  moderation_severity TEXT,
  moderation_confidence REAL,
  moderation_provider TEXT,
  moderation_reason TEXT,
  moderation_updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments (parent_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_moderation_status ON comments (moderation_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_post_status ON comments (post_id, moderation_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_author_recent ON comments (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS comment_likes (
  comment_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_comment_likes_comment ON comment_likes (comment_id);
-- One pinned top-level comment per post or reel, set by the post owner.
CREATE TABLE IF NOT EXISTS comment_pins (
  post_id TEXT PRIMARY KEY,
  comment_id TEXT NOT NULL,
  pinned_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comment_thread_backfill (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  completed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  media_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  shared_story_id TEXT,
  allow_reshare INTEGER NOT NULL DEFAULT 0,
  moderation_status TEXT NOT NULL DEFAULT 'approved',
  save_to_archive INTEGER NOT NULL DEFAULT 1,
  -- Sound button off: the added music stays silent while its label and level remain.
  music_muted INTEGER NOT NULL DEFAULT 0,
  source TEXT,
  source_story_id TEXT
);

CREATE TABLE IF NOT EXISTS story_archive (
  story_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  media_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  archived_at TEXT NOT NULL,
  is_archived INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_story_archive_owner ON story_archive (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS story_mentions (
  story_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (story_id, user_id)
);

CREATE TABLE IF NOT EXISTS verification_codes (
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  target TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sends INTEGER NOT NULL DEFAULT 1,
  window_start TEXT NOT NULL,
  PRIMARY KEY (user_id, channel)
);

CREATE TABLE IF NOT EXISTS story_views (
  story_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  seen_at TEXT NOT NULL,
  PRIMARY KEY (story_id, viewer_id)
);


-- Story canvas fields (added by ensureSchema on old databases).
-- media_type, poster_key, duration, filter_id, filter_intensity, music_*,
-- background_color, audience, stickers, text_layers, link_url, caption,
-- is_highlighted, highlight_id.

CREATE TABLE IF NOT EXISTS story_reactions (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_story_reactions_one ON story_reactions (story_id, user_id, emoji);

-- One in-character AI answer per story reply or heart reaction. The row is
-- claimed before generation, so retries never send a second AI message.
CREATE TABLE IF NOT EXISTS story_reply_ai (
  message_id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL,
  character_id TEXT NOT NULL,
  reply_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS story_poll_votes (
  story_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  option_index INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (story_id, user_id)
);

CREATE TABLE IF NOT EXISTS story_question_answers (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  answer TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS story_highlights (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  cover_key TEXT,
  created_at TEXT NOT NULL,
  instagram_highlight_id TEXT,
  instagram_username TEXT,
  source TEXT,
  source_position INTEGER,
  paused INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT
);

CREATE TABLE IF NOT EXISTS story_highlight_items (
  highlight_id TEXT NOT NULL,
  story_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  instagram_item_id TEXT,
  source_date TEXT,
  source_position INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  PRIMARY KEY (highlight_id, story_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_story_highlights_instagram
  ON story_highlights(user_id, instagram_highlight_id) WHERE instagram_highlight_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_story_highlight_items_instagram
  ON story_highlight_items(highlight_id, instagram_item_id) WHERE instagram_item_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS notification_migration_markers (
  name TEXT PRIMARY KEY,
  completed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  type TEXT NOT NULL,
  post_id TEXT,
  comment_id TEXT,
  story_id TEXT,
  thread_id TEXT,
  moderation_reason TEXT,
  moderation_content_type TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);

CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS thread_members (
  thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (thread_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  body TEXT,
  media_key TEXT,
  kind TEXT NOT NULL DEFAULT 'text',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  story_id TEXT,
  story_action TEXT,
  story_highlight_id TEXT,
  story_thumb_key TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS message_deletions (
  message_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS thread_deletions (
  thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  PRIMARY KEY (thread_id, user_id)
);

CREATE TABLE IF NOT EXISTS message_reads (
  message_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  read_at TEXT NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS private_message_reads (
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, user_id)
);

-- Settings saved against the account, so another phone reads the same values.
CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- Two-factor authentication. The secret stays on the server; only the setup
-- screen and the code check ever read it.
CREATE TABLE IF NOT EXISTS user_two_factor (
  user_id TEXT PRIMARY KEY,
  method TEXT NOT NULL DEFAULT 'authenticator',
  secret TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  backup_codes TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Devices that passed the second step. The app holds the token; this table
-- holds only its SHA-256 hash.
CREATE TABLE IF NOT EXISTS two_factor_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

-- Live comment and caption translations. One row per text and target language;
-- comment_id is null for a caption. D1 does not enforce the live relation.
CREATE TABLE IF NOT EXISTS live_translations (
  id TEXT PRIMARY KEY,
  live_id TEXT NOT NULL,
  original_text TEXT NOT NULL,
  translated_text TEXT NOT NULL,
  source_lang TEXT NOT NULL,
  target_lang TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('COMMENT','CAPTION')),
  comment_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_translations_live ON live_translations (live_id, target_lang);
CREATE INDEX IF NOT EXISTS idx_live_translations_comment ON live_translations (comment_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_live_translations_one ON live_translations (live_id, comment_id, target_lang) WHERE comment_id IS NOT NULL;

-- Per-account translation choices. One row per account; missing row means the defaults.
CREATE TABLE IF NOT EXISTS user_translation_settings (
  user_id TEXT PRIMARY KEY,
  translate_comments INTEGER NOT NULL DEFAULT 1,
  translate_captions INTEGER NOT NULL DEFAULT 1,
  target_lang TEXT NOT NULL DEFAULT 'en',
  show_original INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- Device tokens for future FCM delivery; no Firebase SDK is wired yet.
CREATE TABLE IF NOT EXISTS live_sessions (
  id TEXT PRIMARY KEY,
  stream_uid TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  playback_hls TEXT,
  playback_whep TEXT,
  status TEXT NOT NULL DEFAULT 'created',
  created_at TEXT NOT NULL,
  ended_at TEXT
);

CREATE TABLE IF NOT EXISTS live_comments (
  id TEXT PRIMARY KEY,
  live_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_comments_live ON live_comments (live_id, created_at DESC);

CREATE TABLE IF NOT EXISTS live_viewers (
  live_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  joined_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (live_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_live_viewers_seen ON live_viewers (live_id, last_seen_at);

CREATE INDEX IF NOT EXISTS idx_live_sessions_created ON live_sessions (created_at DESC);

CREATE TABLE IF NOT EXISTS account_data_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_data_requests_user ON account_data_requests (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS support_reports (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  has_screenshot INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_reports_status ON support_reports (status, created_at DESC);


-- Delivery audit for automatic support notifications sent through Resend.
CREATE TABLE IF NOT EXISTS support_email_notifications (
  report_id TEXT PRIMARY KEY,
  support_status TEXT NOT NULL DEFAULT 'pending',
  support_email_id TEXT,
  requester_status TEXT NOT NULL DEFAULT 'pending',
  requester_email_id TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_email_ids ON support_email_notifications (support_email_id, requester_email_id);

-- Idempotent, signature-verified Resend delivery webhook events.
CREATE TABLE IF NOT EXISTS resend_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  email_id TEXT,
  recipient TEXT,
  payload_json TEXT NOT NULL,
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resend_webhook_email ON resend_webhook_events (email_id, received_at DESC);

CREATE TABLE IF NOT EXISTS follow_requests (
  requester_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (requester_id, target_id)
);
CREATE INDEX IF NOT EXISTS idx_follow_requests_target ON follow_requests (target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_drafts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  input_text TEXT,
  input_media_url TEXT,
  outputs TEXT NOT NULL DEFAULT '[]',
  selected_output TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_drafts_user ON ai_drafts (user_id, type, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  progress INTEGER NOT NULL DEFAULT 0,
  input_text TEXT,
  input_media_url TEXT,
  result_text TEXT,
  result_url TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_user ON ai_jobs (user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_hosts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  avatar_url TEXT,
  voice_id TEXT,
  personality TEXT NOT NULL,
  knowledge TEXT,
  is_active INTEGER NOT NULL DEFAULT 0,
  total_lives INTEGER NOT NULL DEFAULT 0,
  total_chats INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_tokens (
  user_id TEXT NOT NULL,
  token TEXT NOT NULL,
  platform TEXT,
  created_at TEXT NOT NULL,
  session_id TEXT,
  PRIMARY KEY (user_id, token)
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_token ON push_tokens (token);
CREATE INDEX IF NOT EXISTS idx_push_tokens_session ON push_tokens (session_id);

CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user_created_id ON posts (user_id, created_at DESC, id DESC);

-- One marker row guards the one-time backfill of the stored profile counters.
CREATE TABLE IF NOT EXISTS profile_counter_backfill (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  completed_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_follows_count_insert AFTER INSERT ON follows BEGIN
  UPDATE users SET followers_count = followers_count + 1 WHERE id = NEW.following_id;
  UPDATE users SET following_count = following_count + 1 WHERE id = NEW.follower_id;
END;
CREATE TRIGGER IF NOT EXISTS trg_follows_count_delete AFTER DELETE ON follows BEGIN
  UPDATE users SET followers_count = followers_count - 1 WHERE id = OLD.following_id AND followers_count > 0;
  UPDATE users SET following_count = following_count - 1 WHERE id = OLD.follower_id AND following_count > 0;
END;
CREATE TRIGGER IF NOT EXISTS trg_posts_count_insert AFTER INSERT ON posts
WHEN NEW.deleted_at IS NULL AND COALESCE(NEW.moderation_status, 'approved') IN ('approved', 'sensitive') BEGIN
  UPDATE users SET posts_count = posts_count + 1 WHERE id = NEW.user_id;
END;
CREATE TRIGGER IF NOT EXISTS trg_posts_count_delete AFTER DELETE ON posts
WHEN OLD.deleted_at IS NULL AND COALESCE(OLD.moderation_status, 'approved') IN ('approved', 'sensitive') BEGIN
  UPDATE users SET posts_count = posts_count - 1 WHERE id = OLD.user_id AND posts_count > 0;
END;
CREATE TRIGGER IF NOT EXISTS trg_posts_count_update AFTER UPDATE ON posts BEGIN
  UPDATE users SET posts_count = posts_count - 1
  WHERE id = OLD.user_id AND OLD.deleted_at IS NULL
    AND COALESCE(OLD.moderation_status, 'approved') IN ('approved', 'sensitive') AND posts_count > 0;
  UPDATE users SET posts_count = posts_count + 1
  WHERE id = NEW.user_id AND NEW.deleted_at IS NULL
    AND COALESCE(NEW.moderation_status, 'approved') IN ('approved', 'sensitive');
END;
CREATE TRIGGER IF NOT EXISTS trg_users_count_insert AFTER INSERT ON users BEGIN
  UPDATE users SET
    followers_count = (SELECT COUNT(*) FROM follows WHERE following_id = NEW.id),
    following_count = (SELECT COUNT(*) FROM follows WHERE follower_id = NEW.id),
    posts_count = (SELECT COUNT(*) FROM posts WHERE user_id = NEW.id AND deleted_at IS NULL
      AND COALESCE(moderation_status, 'approved') IN ('approved', 'sensitive'))
  WHERE id = NEW.id;
END;
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments (post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_stories_user ON stories (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages (thread_id, created_at);


CREATE TABLE IF NOT EXISTS live_hearts (
  id TEXT PRIMARY KEY, live_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_hearts_live ON live_hearts (live_id, created_at DESC);
CREATE TABLE IF NOT EXISTS live_moderators (
  live_id TEXT NOT NULL, user_id TEXT NOT NULL, added_by TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (live_id, user_id)
);
CREATE TABLE IF NOT EXISTS live_blocks (
  live_id TEXT NOT NULL, user_id TEXT NOT NULL, moderator_id TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (live_id, user_id)
);
CREATE TABLE IF NOT EXISTS live_mutes (
  live_id TEXT NOT NULL, user_id TEXT NOT NULL, moderator_id TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (live_id, user_id)
);
CREATE TABLE IF NOT EXISTS live_guest_invites (
  id TEXT PRIMARY KEY, live_id TEXT NOT NULL, host_id TEXT NOT NULL, guest_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_invites_guest ON live_guest_invites (guest_id, status, created_at DESC);
CREATE TABLE IF NOT EXISTS live_reports (
  id TEXT PRIMARY KEY, live_id TEXT NOT NULL, reporter_id TEXT NOT NULL, reason TEXT NOT NULL,
  details TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS live_wallets (
  user_id TEXT PRIMARY KEY, coin_balance INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS live_gifts (
  id TEXT PRIMARY KEY, live_id TEXT NOT NULL, sender_id TEXT NOT NULL, gift_id TEXT NOT NULL,
  gift_name TEXT NOT NULL, gift_emoji TEXT NOT NULL, coins INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_gifts_live ON live_gifts (live_id, created_at DESC);
CREATE TABLE IF NOT EXISTS live_replays (
  id TEXT PRIMARY KEY, live_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, title TEXT NOT NULL,
  video_url TEXT NOT NULL, thumbnail_url TEXT, duration_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, expires_at TEXT
);
CREATE TABLE IF NOT EXISTS live_history (
  id TEXT PRIMARY KEY, live_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, title TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0, viewers_count INTEGER NOT NULL DEFAULT 0,
  peak_viewers INTEGER NOT NULL DEFAULT 0, comments_count INTEGER NOT NULL DEFAULT 0,
  gifts_count INTEGER NOT NULL DEFAULT 0, gifts_coins INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, replay_url TEXT
);

CREATE TABLE IF NOT EXISTS live_pins (
  live_id TEXT PRIMARY KEY, comment_id TEXT NOT NULL, moderator_id TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS live_moderation_log (
  id TEXT PRIMARY KEY, live_id TEXT NOT NULL, moderator_id TEXT NOT NULL,
  target_user_id TEXT, action TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS live_replay_comments (
  id TEXT PRIMARY KEY, replay_id TEXT NOT NULL, username TEXT NOT NULL, avatar_key TEXT,
  body TEXT NOT NULL, timestamp_seconds REAL NOT NULL, created_at TEXT NOT NULL,
  is_pinned INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_live_replay_comments_time ON live_replay_comments (replay_id, timestamp_seconds);

CREATE TABLE IF NOT EXISTS live_settings (
  owner_id TEXT PRIMARY KEY,
  allow_gifts INTEGER NOT NULL DEFAULT 1,
  allow_hearts INTEGER NOT NULL DEFAULT 1,
  allow_comments INTEGER NOT NULL DEFAULT 1,
  allow_guests INTEGER NOT NULL DEFAULT 1,
  guest_approval_required INTEGER NOT NULL DEFAULT 1,
  save_replay_by_default INTEGER NOT NULL DEFAULT 1,
  show_gift_banner INTEGER NOT NULL DEFAULT 1,
  heart_sound INTEGER NOT NULL DEFAULT 0,
  auto_delete_replay_days INTEGER NOT NULL DEFAULT 7,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS live_stats (
  live_id TEXT PRIMARY KEY,
  peak_viewers INTEGER NOT NULL DEFAULT 0,
  total_viewers INTEGER NOT NULL DEFAULT 0
);


-- Stripe Connect creator payout onboarding state. Account IDs are server-owned and unique.
CREATE TABLE IF NOT EXISTS creator_payout_accounts (
  user_id TEXT PRIMARY KEY,
  stripe_account_id TEXT NOT NULL UNIQUE,
  country TEXT NOT NULL,
  details_submitted INTEGER NOT NULL DEFAULT 0,
  charges_enabled INTEGER NOT NULL DEFAULT 0,
  payouts_enabled INTEGER NOT NULL DEFAULT 0,
  requirements_due_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creator_payout_accounts_stripe ON creator_payout_accounts (stripe_account_id);

-- Stripe test-mode web coin purchases. Native iOS/Android purchases use store billing.
CREATE TABLE IF NOT EXISTS coin_purchases (
  id TEXT PRIMARY KEY,
  stripe_session_id TEXT NOT NULL UNIQUE,
  stripe_payment_intent TEXT,
  user_id TEXT NOT NULL,
  package_id TEXT NOT NULL,
  coins INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_coin_purchases_user ON coin_purchases (user_id, created_at DESC);

-- One immutable ledger credit per Stripe Checkout Session.
CREATE TABLE IF NOT EXISTS coin_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coin_ledger_user ON coin_ledger (user_id, created_at DESC);


-- Platform-wide moderation reports, actions and immutable audit history.
CREATE TABLE IF NOT EXISTS platform_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_user_id TEXT,
  content_type TEXT NOT NULL,
  content_id TEXT,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'normal',
  assigned_to TEXT,
  resolution TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_platform_reports_status ON platform_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_reports_target ON platform_reports (target_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS moderation_audit (
  id TEXT PRIMARY KEY,
  moderator_id TEXT NOT NULL,
  target_user_id TEXT,
  report_id TEXT,
  action TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moderation_audit_created ON moderation_audit (created_at DESC);

CREATE TABLE IF NOT EXISTS moderation_enforcements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  expires_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS account_appeals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  enforcement_id TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  front_key TEXT NOT NULL,
  back_key TEXT NOT NULL,
  evidence_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_account_appeals_status ON account_appeals (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_enforcements_user ON moderation_enforcements (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_reports_content ON platform_reports (content_type, content_id, status);
CREATE INDEX IF NOT EXISTS idx_platform_reports_reporter_recent ON platform_reports (reporter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_enforcements_active ON moderation_enforcements (user_id, action, status, expires_at);

-- Structured moderation decisions and violation history for comments.
CREATE TABLE IF NOT EXISTS comment_moderation_events (
  id TEXT PRIMARY KEY,
  comment_id TEXT,
  user_id TEXT NOT NULL,
  post_id TEXT,
  action TEXT NOT NULL,
  category TEXT,
  severity TEXT,
  confidence REAL,
  provider TEXT,
  detected INTEGER NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0,
  explanation TEXT,
  signals_json TEXT NOT NULL DEFAULT '[]',
  reviewer_id TEXT,
  review_note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comment_mod_events_user ON comment_moderation_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comment_mod_events_comment ON comment_moderation_events (comment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comment_mod_events_action ON comment_moderation_events (action, created_at DESC);

-- Appeals against temporary commenting restrictions created by comment moderation.
CREATE TABLE IF NOT EXISTS comment_restriction_appeals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  enforcement_id TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_comment_restriction_appeals_status ON comment_restriction_appeals (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comment_restriction_appeals_user ON comment_restriction_appeals (user_id, created_at DESC);


-- Platform moderator allowlist. Invitations may be added before account registration.
CREATE TABLE IF NOT EXISTS platform_moderators (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  user_id TEXT,
  added_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_platform_moderators_user ON platform_moderators (user_id);


-- AI media moderation decisions. Non-approved posts and stories stay hidden until
-- a moderator explicitly approves them. Media previews are served only through
-- the moderator-authenticated Worker endpoint.
CREATE TABLE IF NOT EXISTS ai_moderation_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  content_id TEXT NOT NULL,
  media_key TEXT NOT NULL,
  preview_key TEXT,
  media_type TEXT NOT NULL,
  status TEXT NOT NULL,
  category TEXT NOT NULL,
  score REAL NOT NULL DEFAULT 0,
  provider TEXT NOT NULL,
  provider_request_id TEXT,
  evidence_json TEXT,
  created_at TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_moderation_status ON ai_moderation_items (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_moderation_user ON ai_moderation_items (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_moderation_appeals (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_moderation_appeals_status ON ai_moderation_appeals (status, created_at DESC);


-- Sightengine asynchronous moderation jobs for Cloudflare Stream live broadcasts.
CREATE TABLE IF NOT EXISTS ai_live_moderation_jobs (
  id TEXT PRIMARY KEY,
  live_id TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  provider_media_id TEXT,
  callback_token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_event_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_live_moderation_status ON ai_live_moderation_jobs (status, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_moderation_provider_event ON ai_moderation_items (provider_request_id) WHERE provider_request_id IS NOT NULL;


-- Advertising, boosts, idempotent delivery events and translation cache.
CREATE TABLE IF NOT EXISTS ads (
  id TEXT PRIMARY KEY, advertiser_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
  media_url TEXT NOT NULL, media_type TEXT NOT NULL CHECK(media_type IN ('IMAGE','VIDEO')),
  cta_type TEXT NOT NULL CHECK(cta_type IN ('LEARN_MORE','SHOP_NOW','INSTALL_APP','SIGN_UP','WATCH_MORE')),
  cta_url TEXT NOT NULL, target_audience_json TEXT NOT NULL DEFAULT '{}',
  budget_cents INTEGER NOT NULL CHECK(budget_cents > 0), spent_cents INTEGER NOT NULL DEFAULT 0,
  bid_cents INTEGER NOT NULL CHECK(bid_cents > 0), pricing TEXT NOT NULL CHECK(pricing IN ('CPM','CPC')),
  placement TEXT NOT NULL CHECK(placement IN ('FEED','REELS','STORY','EXPLORE')),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PENDING_REVIEW','ACTIVE','PAUSED','ENDED','REJECTED')),
  start_at TEXT, end_at TEXT, impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'ADVERTISER', advertiser_label TEXT, advertiser_avatar_key TEXT, media_key TEXT
);
CREATE INDEX IF NOT EXISTS idx_ads_delivery ON ads(status, placement, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_ads_owner ON ads(advertiser_id, created_at DESC);
CREATE TABLE IF NOT EXISTS ad_events (
  id TEXT PRIMARY KEY, ad_id TEXT NOT NULL, user_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('IMPRESSION','CLICK','HIDE','REPORT')),
  placement TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE,
  metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_events_ad ON ad_events(ad_id, event_type, created_at DESC);
CREATE TABLE IF NOT EXISTS ad_reports (
  id TEXT PRIMARY KEY, ad_id TEXT NOT NULL, user_id TEXT NOT NULL, reason TEXT NOT NULL,
  details TEXT, created_at TEXT NOT NULL, UNIQUE(ad_id,user_id)
);
CREATE TABLE IF NOT EXISTS ad_impressions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ad_unit_id TEXT NOT NULL, placement TEXT NOT NULL,
  type TEXT NOT NULL, reward_type TEXT, reward_amount INTEGER NOT NULL DEFAULT 0,
  clicked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_impressions_user ON ad_impressions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_impressions_placement ON ad_impressions(placement, created_at DESC);
CREATE TABLE IF NOT EXISTS user_coins (
  user_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, total_earned INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_ad_credits (
  user_id TEXT PRIMARY KEY, ai_credits INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ad_settings (
  user_id TEXT PRIMARY KEY, personalized_ads INTEGER NOT NULL DEFAULT 1,
  hide_ads INTEGER NOT NULL DEFAULT 0, muted_advertisers TEXT NOT NULL DEFAULT '[]',
  hidden_ads TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ad_rewards (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ad_unit_id TEXT NOT NULL, placement TEXT NOT NULL,
  reward_type TEXT NOT NULL, reward_amount INTEGER NOT NULL, day TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_rewards_user_day ON ad_rewards(user_id, day);

-- Rewarded AI ads: one verified AdMob transaction creates one user credit and
-- one matching Admin AI budget credit (50/50 allocation).
CREATE TABLE IF NOT EXISTS ad_reward_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  ad_unit_id TEXT NOT NULL,
  placement TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  transaction_id TEXT UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  rewarded_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ad_reward_sessions_user
  ON ad_reward_sessions(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ad_reward_sessions_one_pending
  ON ad_reward_sessions(user_id) WHERE status = 'pending';
CREATE TABLE IF NOT EXISTS admin_ai_credit_budget (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  ai_credits INTEGER NOT NULL DEFAULT 0,
  total_earned INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ad_reward_ledger (
  transaction_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  user_credits INTEGER NOT NULL,
  admin_credits INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admob_reports (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ad_unit_id TEXT NOT NULL, placement TEXT NOT NULL,
  reason TEXT NOT NULL, details TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS boost_campaigns (
  id TEXT PRIMARY KEY, ad_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, goal TEXT NOT NULL,
  daily_budget_cents INTEGER NOT NULL CHECK(daily_budget_cents > 0), status TEXT NOT NULL DEFAULT 'DRAFT',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS growth_audit (
  id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS translation_cache (
  cache_key TEXT PRIMARY KEY, source_language TEXT NOT NULL, target_language TEXT NOT NULL,
  translated_text TEXT NOT NULL, created_at TEXT NOT NULL
);


-- Stripe advertiser prepayments (campaign budgets are charged in EUR).
CREATE TABLE IF NOT EXISTS advertiser_payments (
  id TEXT PRIMARY KEY, ad_id TEXT NOT NULL, user_id TEXT NOT NULL,
  stripe_session_id TEXT NOT NULL UNIQUE, stripe_payment_intent TEXT,
  amount_cents INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'eur',
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_advertiser_payments_ad ON advertiser_payments(ad_id,status);


-- Boost campaign model (D1 equivalent of the Prisma Boost model).
CREATE TABLE IF NOT EXISTS boosts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK(target_type IN ('POST','REEL','LIVE','PROFILE')),
  target_id TEXT NOT NULL,
  goal TEXT NOT NULL CHECK(goal IN ('PROFILE_VISITS','WEBSITE_VISITS','MESSAGES','LIVE_VIEWERS')),
  audience_json TEXT NOT NULL DEFAULT '{"type":"AUTOMATIC"}',
  budget_cents INTEGER NOT NULL CHECK(budget_cents > 0),
  spent_cents INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL CHECK(duration_days BETWEEN 1 AND 90),
  estimated_reach_min INTEGER NOT NULL DEFAULT 0,
  estimated_reach_max INTEGER NOT NULL DEFAULT 0,
  actual_reach INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','ACTIVE','PAUSED','ENDED')),
  stripe_payment_id TEXT,
  ad_id TEXT UNIQUE,
  start_at TEXT,
  end_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_boosts_target_status ON boosts(target_id,status);
CREATE INDEX IF NOT EXISTS idx_boosts_owner_created ON boosts(user_id,created_at DESC);

-- GIPHY: cache of trending/search (ten minutes) and the per-account lists.
CREATE TABLE IF NOT EXISTS giphy_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_giphy_cache_expiry ON giphy_cache(expires_at);

-- PhotDev online filters: validated metadata and R2 download state.
CREATE TABLE IF NOT EXISTS photdev_filters (
  id TEXT PRIMARY KEY,
  film TEXT NOT NULL,
  maker TEXT NOT NULL,
  medium TEXT NOT NULL,
  preset_id TEXT NOT NULL,
  variants INTEGER NOT NULL DEFAULT 1,
  category TEXT NOT NULL,
  preview_url TEXT,
  lut_key TEXT,
  lut_url TEXT,
  lut_size INTEGER,
  lut_sha256 TEXT,
  licence TEXT NOT NULL,
  attribution TEXT NOT NULL,
  redistribution_status TEXT NOT NULL DEFAULT 'review_required',
  commercial_use TEXT NOT NULL,
  download_status TEXT NOT NULL DEFAULT 'not_downloaded',
  updated_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'photdev',
  source_url TEXT,
  source_file_url TEXT,
  source_zip_member TEXT,
  source_sha256 TEXT,
  licence_url TEXT,
  attribution_required INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_photdev_filters_category ON photdev_filters(category, film);
CREATE INDEX IF NOT EXISTS idx_photdev_filters_source ON photdev_filters(source, film);
CREATE TABLE IF NOT EXISTS photdev_cache (
  cache_key TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS online_filter_favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  filter_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, filter_id)
);
CREATE INDEX IF NOT EXISTS idx_online_filter_favorites_user ON online_filter_favorites(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS online_filter_recents (
  user_id TEXT NOT NULL,
  filter_id TEXT NOT NULL,
  used_at TEXT NOT NULL,
  PRIMARY KEY(user_id, filter_id)
);
CREATE INDEX IF NOT EXISTS idx_online_filter_recents_user ON online_filter_recents(user_id, used_at DESC);

CREATE TABLE IF NOT EXISTS giphy_favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  gif_id TEXT NOT NULL,
  gif_url TEXT NOT NULL,
  gif_mp4 TEXT,
  preview_url TEXT,
  title TEXT,
  is_sticker INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, gif_id)
);
CREATE INDEX IF NOT EXISTS idx_giphy_favorites_user ON giphy_favorites(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS giphy_recents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  gif_id TEXT NOT NULL,
  gif_url TEXT NOT NULL,
  gif_mp4 TEXT,
  preview_url TEXT,
  title TEXT,
  is_sticker INTEGER NOT NULL DEFAULT 0,
  used_at TEXT NOT NULL,
  UNIQUE(user_id, gif_id)
);
CREATE INDEX IF NOT EXISTS idx_giphy_recents_user ON giphy_recents(user_id, used_at DESC);

/* Filters — built-in presets, creator filters, favorites and recents */
CREATE TABLE IF NOT EXISTS filters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'CLASSIC',
  params_json TEXT NOT NULL DEFAULT '{}',
  preview_url TEXT,
  is_custom INTEGER NOT NULL DEFAULT 0,
  creator_id TEXT,
  uses_count INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_filters_category ON filters(category, is_custom);
CREATE INDEX IF NOT EXISTS idx_filters_creator ON filters(creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS filter_favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  filter_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, filter_id)
);
CREATE INDEX IF NOT EXISTS idx_filter_favorites_user ON filter_favorites(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS filter_recents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  filter_id TEXT NOT NULL,
  used_at TEXT NOT NULL,
  UNIQUE(user_id, filter_id)
);
CREATE INDEX IF NOT EXISTS idx_filter_recents_user ON filter_recents(user_id, used_at DESC);

CREATE TABLE IF NOT EXISTS story_filter_uses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  filter_id TEXT NOT NULL,
  surface TEXT NOT NULL DEFAULT 'story',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS live_activities (
  id TEXT PRIMARY KEY,
  live_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  prompt TEXT NOT NULL,
  options TEXT,
  correct INTEGER,
  answer TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_live_activities_session ON live_activities (live_id, kind, created_at);
CREATE TABLE IF NOT EXISTS live_trivia_votes (
  activity_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  choice INTEGER NOT NULL,
  PRIMARY KEY (activity_id, user_id)
);

-- AI Characters: separate from the authenticated users and home feed.
CREATE TABLE IF NOT EXISTS ai_character_google_drive_connections (
  user_id TEXT PRIMARY KEY, encrypted_refresh_token TEXT NOT NULL, google_email TEXT,
  connected_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_character_google_drive_oauth_states (
  state_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_character_drive_oauth_expiry ON ai_character_google_drive_oauth_states(expires_at);
CREATE TABLE IF NOT EXISTS ai_characters (
    id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, bio TEXT NOT NULL, avatar_key TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at TEXT NOT NULL,
    instagram_username TEXT, instagram_connected_at TEXT, instagram_checked_at TEXT, instagram_last_synced_at TEXT,
    instagram_last_error TEXT, instagram_auto_sync INTEGER NOT NULL DEFAULT 1, story_post_id TEXT,
    ai_auto_follow INTEGER NOT NULL DEFAULT 1, instagram_watermark TEXT, instagram_initial_count INTEGER, instagram_new_count INTEGER NOT NULL DEFAULT 0,
    instagram_sync_lock TEXT, instagram_sync_lock_until TEXT,
    instagram_highlights_checked_at TEXT, instagram_highlights_next_at TEXT, instagram_highlights_last_status TEXT,
    instagram_highlights_last_error TEXT, instagram_highlights_last_new INTEGER NOT NULL DEFAULT 0,
    instagram_highlights_fail_count INTEGER NOT NULL DEFAULT 0, instagram_highlights_removed_pre2026 INTEGER NOT NULL DEFAULT 0,
    instagram_highlights_lock TEXT, instagram_highlights_lock_until TEXT,
    instagram_stories_checked_at TEXT, instagram_stories_last_error TEXT
  );
CREATE TABLE IF NOT EXISTS ai_character_instagram_seen (
    character_id TEXT NOT NULL REFERENCES ai_characters(id) ON DELETE CASCADE, shortcode TEXT NOT NULL,
    status TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (character_id, shortcode)
  );
CREATE TABLE IF NOT EXISTS ai_highlight_blocklist (
    character_id TEXT NOT NULL, instagram_highlight_id TEXT NOT NULL,
    instagram_item_id TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
    PRIMARY KEY (character_id, instagram_highlight_id, instagram_item_id)
  );
CREATE TABLE IF NOT EXISTS ai_character_posts (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id),
    body TEXT NOT NULL, media_key TEXT, media_keys TEXT, media_type TEXT NOT NULL DEFAULT 'image', created_at TEXT NOT NULL,
    poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT, media_metadata TEXT,
    source TEXT, source_post_id TEXT, source_shortcode TEXT, source_url TEXT, source_position INTEGER, published_at TEXT
  );
CREATE INDEX IF NOT EXISTS idx_ai_character_posts_newest ON ai_character_posts(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ai_character_posts_owner_newest ON ai_character_posts(character_id, created_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS ai_character_scheduled_posts (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL REFERENCES ai_characters(id),
    body TEXT NOT NULL, media_key TEXT, media_keys TEXT, media_type TEXT NOT NULL DEFAULT 'image',
    scheduled_at TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    audio_track_id TEXT, audio_title TEXT, audio_artist TEXT,
    poster_key TEXT, thumb_key TEXT, preview_key TEXT, low_key TEXT, thumb_keys TEXT, preview_keys TEXT, media_metadata TEXT,
    source TEXT, source_post_id TEXT, source_shortcode TEXT, source_url TEXT, source_position INTEGER, source_published_at TEXT
  );
CREATE INDEX IF NOT EXISTS idx_ai_character_scheduled_due ON ai_character_scheduled_posts(status, scheduled_at, id);
CREATE INDEX IF NOT EXISTS idx_ai_character_scheduled_newest ON ai_character_scheduled_posts(status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ai_character_scheduled_owner_newest ON ai_character_scheduled_posts(character_id, status, created_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS ai_character_replies (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES ai_character_posts(id) ON DELETE CASCADE,
    character_id TEXT NOT NULL REFERENCES ai_characters(id), body TEXT NOT NULL, created_at TEXT NOT NULL
  );
CREATE INDEX IF NOT EXISTS idx_ai_character_replies_post ON ai_character_replies(post_id, created_at, id);
CREATE TABLE IF NOT EXISTS ai_character_import_jobs (
    id TEXT PRIMARY KEY, character_id TEXT NOT NULL, username TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'running',
    next_page_token TEXT, pending_json TEXT, profile_json TEXT, apify_key TEXT, page INTEGER NOT NULL DEFAULT 0,
    avatar_imported INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0, imported INTEGER NOT NULL DEFAULT 0,
    photos INTEGER NOT NULL DEFAULT 0, videos INTEGER NOT NULL DEFAULT 0, reels INTEGER NOT NULL DEFAULT 0,
    carousels INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
    unavailable_json TEXT, resolver_error TEXT, last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    max_pages INTEGER NOT NULL DEFAULT 100
  );
CREATE TABLE IF NOT EXISTS post_views (
    post_id TEXT NOT NULL, user_id TEXT NOT NULL, viewed_at TEXT NOT NULL,
    PRIMARY KEY (post_id, user_id)
  );
CREATE INDEX IF NOT EXISTS idx_post_views_post ON post_views(post_id, viewed_at DESC);
CREATE TABLE IF NOT EXISTS ai_character_auto_likes (
    post_id TEXT NOT NULL, user_id TEXT NOT NULL, scheduled_at TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (post_id, user_id)
  );
CREATE INDEX IF NOT EXISTS idx_ai_character_auto_likes_due ON ai_character_auto_likes(scheduled_at);

CREATE TABLE IF NOT EXISTS voice_messages (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, sender_id TEXT NOT NULL, media_key TEXT NOT NULL, duration_ms INTEGER NOT NULL DEFAULT 0, waveform_json TEXT, created_at TEXT NOT NULL, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS voice_transcription_limits (user_id TEXT PRIMARY KEY, day TEXT NOT NULL, requests INTEGER NOT NULL);


-- Stripe Premium subscription lifecycle, webhook idempotency and risk events.
CREATE TABLE IF NOT EXISTS billing_subscriptions (
  user_id TEXT PRIMARY KEY,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT UNIQUE,
  stripe_price_id TEXT,
  plan TEXT NOT NULL DEFAULT 'monthly',
  status TEXT NOT NULL DEFAULT 'incomplete',
  checkout_session_id TEXT,
  current_period_start TEXT,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  canceled_at TEXT,
  trial_end TEXT,
  latest_invoice_id TEXT,
  risk_status TEXT NOT NULL DEFAULT 'clear',
  risk_event_type TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_billing_subscriptions_customer ON billing_subscriptions(stripe_customer_id);
CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS billing_risk_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  stripe_customer_id TEXT,
  payment_intent_id TEXT,
  created_at TEXT NOT NULL
);

-- Automatic AI commenting state.
CREATE TABLE IF NOT EXISTS ai_comment_sentences (sentence TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS ai_comment_settings (
    character_id TEXT PRIMARY KEY, frequency TEXT NOT NULL DEFAULT 'medium', paused INTEGER NOT NULL DEFAULT 0
  );
CREATE TABLE IF NOT EXISTS ai_comment_activity (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL, character_id TEXT NOT NULL, created_at TEXT NOT NULL, sentences TEXT NOT NULL
  );
CREATE INDEX IF NOT EXISTS idx_ai_comment_activity_post ON ai_comment_activity(post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_comment_activity_actor ON ai_comment_activity(character_id, created_at);
CREATE TABLE IF NOT EXISTS ai_comment_replies (
    comment_id TEXT PRIMARY KEY, post_id TEXT NOT NULL, root_id TEXT NOT NULL, character_id TEXT NOT NULL, target_id TEXT,
    due_at TEXT NOT NULL, until_at TEXT NOT NULL
  );
CREATE INDEX IF NOT EXISTS idx_ai_comment_replies_due ON ai_comment_replies(due_at, until_at);
CREATE TABLE IF NOT EXISTS ai_comment_stops (post_id TEXT NOT NULL, root_id TEXT NOT NULL, PRIMARY KEY(post_id, root_id));
CREATE TABLE IF NOT EXISTS ai_comment_checks (post_id TEXT PRIMARY KEY, next_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS ai_admin_follow_owner (
  id INTEGER PRIMARY KEY CHECK(id=1), user_id TEXT NOT NULL
);

-- Private per-account ranking signals and learned interest topics.
CREATE TABLE IF NOT EXISTS ranking_signals (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, post_id TEXT, creator_id TEXT,
  signal TEXT NOT NULL, value REAL NOT NULL DEFAULT 1,
  topics_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ranking_signals_user ON ranking_signals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ranking_signals_post ON ranking_signals (post_id, created_at DESC);
-- AI understanding of each reel: topics, hashtags, visual/audio labels, summary.
-- Written once after publish and shared by every viewer's ranking (no user data).
CREATE TABLE IF NOT EXISTS reel_intelligence (
  post_id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'ready',
  topics_json TEXT NOT NULL DEFAULT '[]', hashtags_json TEXT NOT NULL DEFAULT '[]',
  visual_tags_json TEXT NOT NULL DEFAULT '[]', audio_tags_json TEXT NOT NULL DEFAULT '[]',
  mood TEXT, language TEXT, summary TEXT, transcript TEXT, model TEXT,
  analyzed_at TEXT, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reel_intelligence_status ON reel_intelligence (status, updated_at);
CREATE TABLE IF NOT EXISTS ranking_topics (
  user_id TEXT NOT NULL, topic TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, PRIMARY KEY (user_id, topic)
);
CREATE TABLE IF NOT EXISTS ranking_creators (
  user_id TEXT NOT NULL, creator_id TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, PRIMARY KEY (user_id, creator_id)
);
CREATE TABLE IF NOT EXISTS ranking_sounds (
  user_id TEXT NOT NULL, sound_id TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, PRIMARY KEY (user_id, sound_id)
);
CREATE TABLE IF NOT EXISTS ranking_hashtags (
  user_id TEXT NOT NULL, hashtag TEXT NOT NULL, score REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL, PRIMARY KEY (user_id, hashtag)
);
CREATE TABLE IF NOT EXISTS ranking_blocked_topics (
  user_id TEXT NOT NULL, topic TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, topic)
);
CREATE TABLE IF NOT EXISTS ranking_blocked_creators (
  user_id TEXT NOT NULL, creator_id TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, creator_id)
);
CREATE TABLE IF NOT EXISTS ranking_preferences (
  user_id TEXT PRIMARY KEY, reset_at TEXT, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ranking_onboarding (
  user_id TEXT PRIMARY KEY, interests_json TEXT NOT NULL DEFAULT '[]',
  country TEXT, city TEXT, language TEXT, skipped INTEGER NOT NULL DEFAULT 0,
  onboarding_done_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS content_rank_stats (
  post_id TEXT PRIMARY KEY, impressions INTEGER NOT NULL DEFAULT 0,
  completions INTEGER NOT NULL DEFAULT 0, quick_skips INTEGER NOT NULL DEFAULT 0,
  rewinds INTEGER NOT NULL DEFAULT 0, likes INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0, saves INTEGER NOT NULL DEFAULT 0,
  shares INTEGER NOT NULL DEFAULT 0, watch_seconds REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auto_music_cache (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    context_key TEXT NOT NULL, payload TEXT NOT NULL, expires_at INTEGER NOT NULL
  );
CREATE TABLE IF NOT EXISTS auto_music_dismissals (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL, artist TEXT NOT NULL, dismissed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, track_id)
  );
CREATE INDEX IF NOT EXISTS idx_audio_saves_user_date ON audio_saves(user_id, created_at DESC, audio_id);
CREATE INDEX IF NOT EXISTS idx_auto_music_cache_expiry ON auto_music_cache(expires_at);
CREATE INDEX IF NOT EXISTS idx_auto_music_dismissals_time ON auto_music_dismissals(dismissed_at);

-- Esogram AR Effects Library.
CREATE TABLE IF NOT EXISTS ar_effects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL, kind TEXT NOT NULL, style TEXT NOT NULL,
  palette TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]',
  is_new INTEGER NOT NULL DEFAULT 0, trending_rank INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1,
  engine TEXT NOT NULL DEFAULT 'jeeliz-facefilter', engine_version TEXT NOT NULL DEFAULT '3.4.3',
  thumbnail_key TEXT, asset_key TEXT, status TEXT NOT NULL DEFAULT 'approved',
  licence_name TEXT NOT NULL DEFAULT '', licence_url TEXT, commercial_use TEXT NOT NULL DEFAULT '',
  attribution TEXT NOT NULL DEFAULT '', attribution_required INTEGER NOT NULL DEFAULT 0,
  interactive INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ar_effects_category ON ar_effects(status, category, sort_order);
CREATE INDEX IF NOT EXISTS idx_ar_effects_trending ON ar_effects(status, trending_rank, sort_order);
CREATE TABLE IF NOT EXISTS ar_effect_favorites (
  user_id TEXT NOT NULL, effect_id TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, effect_id)
);
CREATE INDEX IF NOT EXISTS idx_ar_effect_favorites_user ON ar_effect_favorites(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS ar_effect_downloads (
  id TEXT PRIMARY KEY, user_id TEXT, effect_id TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ar_effect_downloads_user ON ar_effect_downloads(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ar_effect_downloads_effect ON ar_effect_downloads(effect_id, created_at DESC);

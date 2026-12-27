-- Instagram-style anti-hate and comment protection.
-- Reuses comments, platform_reports, moderation_audit, moderation_enforcements
-- and user_settings. Only adds moderation fields to comments and two focused
-- tables for comment violation history and temporary-restriction appeals.

ALTER TABLE comments ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'visible';
ALTER TABLE comments ADD COLUMN moderation_category TEXT;
ALTER TABLE comments ADD COLUMN moderation_severity TEXT;
ALTER TABLE comments ADD COLUMN moderation_confidence REAL;
ALTER TABLE comments ADD COLUMN moderation_provider TEXT;
ALTER TABLE comments ADD COLUMN moderation_reason TEXT;
ALTER TABLE comments ADD COLUMN moderation_updated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_comments_moderation_status ON comments (moderation_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_post_status ON comments (post_id, moderation_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_author_recent ON comments (user_id, created_at DESC);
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

import { OPEN_LUT_SOURCES } from './online-lut-sources.js';
import { createAdRewardSession, getAdRewardSession, cancelAdRewardSession, adMobRewardSsv, getAdminAiCreditBudget } from './ad-rewards.js';
import { MAX_VIDEO_UPLOAD_BYTES } from './mediaLimits.js';
import { AR_ENGINE_FILES, AR_EFFECTS, AR_EFFECT_CATEGORIES, arEffectManifest, arEffectThumbnailSvg } from '../../lib/arEffectCatalog.js';
import { d1AdminRoutes } from './d1-admin.js';
import { r2AdminRoutes } from './r2-admin.js';
import { AUTO_MUSIC_SCHEMA, pruneAutoMusic, readAutoMusicDismissal, recommendAutoMusic, saveAutoMusicDismissal } from './auto-music.js';
import { bindAiFollowAdmin } from './ai-admin-follow.js';
import { queueAiCommentReply } from './ai-comments.js';
import { COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue, characterCount, hashtagPattern, mentionsIn } from '../../lib/textLimits.js';
import { ensurePostAudio } from './post-audio.js';
import { AI_CHARACTER_SCHEMA, aiCharacterRoutes, ensureAiCharacterPhotoColumns, liveAiMediaKeys, publishDueAiCharacterPosts, runAiCharacterSocialActivity, syncConnectedAiCharacters, refreshAiCharacterStories } from './ai-characters.js';
import { purgePreCutoffAiHighlights, syncDueAiCharacterHighlights } from './ai-highlights.js';
import { createCoinCheckout, createAdvertiserCheckout, createSubscriptionCheckout, createSubscriptionPortal, getSubscriptionStatus, handleStripeWebhook, checkoutReturn, checkoutCancel, subscriptionReturn } from './stripe.js';
import { hasReusableEdits, parseReusableEditorTemplate } from '../../lib/media/reusableEditorTemplate.js';
import { createCreatorPayoutOnboarding, creatorPayoutStatus, creatorPayoutReturn } from './creator-payouts.js';
import { scanMediaWithSightengine, classifySightengineResult } from './ai-moderation.js';
import { screenCommentText, combineModerationDecisions, createCommentModerationPipeline, containsHiddenWord, sanitizeHiddenWords, moderationCategoryLabel } from './comment-moderation.js';
import { ensureRankingSchema, recordRankingSignal, getRankingProfile, resetRankingPreferences, removeRankingTopic, deleteRankingUserData, rankHomeRows, rankReels, rankExploreRows, rankSuggestedPeople, scoreCandidate, topicsFromPost, isCarouselPost, saveOnboarding, saveLocale, rankColdStartExplore, INTEREST_CATEGORIES, normalizeInterests, rowMatchesLocation, detectLanguage } from './ranking.js';
import { buildReelIntelligencePrompt, buildTasteVector, collaborativeCandidateIds, collaborativePostScores, fallbackReelIntelligence, parseReelIntelligenceResponse, rankTasteNeighbors } from './reel-intelligence.js';

/**
 * Esogram API — Cloudflare Worker over D1 (rows) and R2 (media).
 *
 * One fetch handler, no dependencies. Routes are listed in docs/api-contract.md
 * and implemented in the ROUTES table at the bottom.
 *
 * Bindings: env.DB (D1), env.FILES (R2).
 * Auth: Firebase Authentication only. The client sends the Firebase ID token
 * as `Authorization: Bearer <idToken>`; `verifyIdToken` checks its RS256
 * signature against Google's public keys before anything trusts the caller.
 * Needs `FIREBASE_PROJECT_ID` on the Worker. Passwords never reach this Worker.
 */

const JSON_CT = 'application/json; charset=utf-8';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,range,x-esogram-session,x-2fa-device,idempotency-key',
  'access-control-expose-headers': 'accept-ranges,content-length,content-range,etag',
  'access-control-max-age': '86400',
};

class HttpError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const now = () => new Date().toISOString();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': JSON_CT, 'cache-control': 'no-store', ...CORS },
  });
}

function error(res) {
  if (res instanceof HttpError) {
    return json({ error: { code: res.code, message: res.message, ...(res.details && typeof res.details === 'object' ? res.details : {}) } }, res.status);
  }
  // Log the real message and stack so a 500 can be traced to its cause.
  console.error('unhandled', String(res?.message ?? res), res?.stack ?? '');
  return json({ error: { code: 'internal', message: 'Something went wrong' } }, 500);
}

/* -------------------------------------------------------------------------- */
/* D1 helpers                                                                 */
/* -------------------------------------------------------------------------- */

async function one(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).first();
}

async function all(env, sql, ...args) {
  const result = await env.DB.prepare(sql).bind(...args).all();
  return result.results ?? [];
}

async function run(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).run();
}

/* -------------------------------------------------------------------------- */
/* Schema (idempotent bootstrap; also mirrored in worker/schema.sql)          */
/* -------------------------------------------------------------------------- */

const SCHEMA = [
  ...AI_CHARACTER_SCHEMA,
  `CREATE TABLE IF NOT EXISTS home_page_cache (viewer_id TEXT PRIMARY KEY, body TEXT NOT NULL, built_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ads (id TEXT PRIMARY KEY, advertiser_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT, media_url TEXT NOT NULL, media_type TEXT NOT NULL CHECK(media_type IN ('IMAGE','VIDEO')), cta_type TEXT NOT NULL CHECK(cta_type IN ('LEARN_MORE','SHOP_NOW','INSTALL_APP','SIGN_UP','WATCH_MORE')), cta_url TEXT NOT NULL, target_audience_json TEXT NOT NULL DEFAULT '{}', budget_cents INTEGER NOT NULL CHECK(budget_cents > 0), spent_cents INTEGER NOT NULL DEFAULT 0, bid_cents INTEGER NOT NULL CHECK(bid_cents > 0), pricing TEXT NOT NULL CHECK(pricing IN ('CPM','CPC')), placement TEXT NOT NULL CHECK(placement IN ('FEED','REELS','STORY','EXPLORE')), status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PENDING_REVIEW','ACTIVE','PAUSED','ENDED','REJECTED')), start_at TEXT, end_at TEXT, impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'ADVERTISER', advertiser_label TEXT, advertiser_avatar_key TEXT, media_key TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_ads_delivery ON ads(status, placement, start_at, end_at)`,
  `CREATE INDEX IF NOT EXISTS idx_ads_owner ON ads(advertiser_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ad_events (id TEXT PRIMARY KEY, ad_id TEXT NOT NULL, user_id TEXT NOT NULL, event_type TEXT NOT NULL CHECK(event_type IN ('IMPRESSION','CLICK','HIDE','REPORT')), placement TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ad_events_ad ON ad_events(ad_id, event_type, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ad_reports (id TEXT PRIMARY KEY, ad_id TEXT NOT NULL, user_id TEXT NOT NULL, reason TEXT NOT NULL, details TEXT, created_at TEXT NOT NULL, UNIQUE(ad_id,user_id))`,
  `CREATE TABLE IF NOT EXISTS ad_impressions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ad_unit_id TEXT NOT NULL, placement TEXT NOT NULL, type TEXT NOT NULL, reward_type TEXT, reward_amount INTEGER NOT NULL DEFAULT 0, clicked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ad_impressions_user ON ad_impressions(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ad_impressions_placement ON ad_impressions(placement, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS user_coins (user_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0, total_earned INTEGER NOT NULL DEFAULT 0, total_spent INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS user_ad_credits (user_id TEXT PRIMARY KEY, ai_credits INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ad_settings (user_id TEXT PRIMARY KEY, personalized_ads INTEGER NOT NULL DEFAULT 1, hide_ads INTEGER NOT NULL DEFAULT 0, muted_advertisers TEXT NOT NULL DEFAULT '[]', hidden_ads TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ad_rewards (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ad_unit_id TEXT NOT NULL, placement TEXT NOT NULL, reward_type TEXT NOT NULL, reward_amount INTEGER NOT NULL, day TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ad_rewards_user_day ON ad_rewards(user_id, day)`,
  `CREATE TABLE IF NOT EXISTS ad_reward_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ad_unit_id TEXT NOT NULL, placement TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', transaction_id TEXT UNIQUE, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, rewarded_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_ad_reward_sessions_user ON ad_reward_sessions(user_id, created_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_ad_reward_sessions_one_pending ON ad_reward_sessions(user_id) WHERE status = 'pending'`,
  `CREATE TABLE IF NOT EXISTS admin_ai_credit_budget (id INTEGER PRIMARY KEY CHECK(id = 1), ai_credits INTEGER NOT NULL DEFAULT 0, total_earned INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ad_reward_ledger (transaction_id TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, user_credits INTEGER NOT NULL, admin_credits INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admob_reports (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, ad_unit_id TEXT NOT NULL, placement TEXT NOT NULL, reason TEXT NOT NULL, details TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS giphy_cache (cache_key TEXT PRIMARY KEY, payload_json TEXT NOT NULL, expires_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_giphy_cache_expiry ON giphy_cache(expires_at)`,
  `CREATE TABLE IF NOT EXISTS photdev_filters (id TEXT PRIMARY KEY, film TEXT NOT NULL, maker TEXT NOT NULL, medium TEXT NOT NULL, preset_id TEXT NOT NULL, variants INTEGER NOT NULL DEFAULT 1, category TEXT NOT NULL, preview_url TEXT, lut_key TEXT, lut_url TEXT, lut_size INTEGER, lut_sha256 TEXT, licence TEXT NOT NULL, attribution TEXT NOT NULL, redistribution_status TEXT NOT NULL DEFAULT 'review_required', commercial_use TEXT NOT NULL, download_status TEXT NOT NULL DEFAULT 'not_downloaded', updated_at TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'photdev', source_url TEXT, source_file_url TEXT, source_zip_member TEXT, source_sha256 TEXT, licence_url TEXT, attribution_required INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_photdev_filters_category ON photdev_filters(category, film)`,
  `CREATE INDEX IF NOT EXISTS idx_photdev_filters_source ON photdev_filters(source, film)`,
  `CREATE TABLE IF NOT EXISTS photdev_cache (cache_key TEXT PRIMARY KEY, expires_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS online_filter_favorites (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, filter_id TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(user_id, filter_id))`,
  `CREATE INDEX IF NOT EXISTS idx_online_filter_favorites_user ON online_filter_favorites(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ar_effects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL, kind TEXT NOT NULL, style TEXT NOT NULL, palette TEXT NOT NULL DEFAULT '[]', tags TEXT NOT NULL DEFAULT '[]', is_new INTEGER NOT NULL DEFAULT 0, trending_rank INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1, engine TEXT NOT NULL DEFAULT 'jeeliz-facefilter', engine_version TEXT NOT NULL DEFAULT '3.4.3', thumbnail_key TEXT, asset_key TEXT, status TEXT NOT NULL DEFAULT 'approved', licence_name TEXT NOT NULL DEFAULT '', licence_url TEXT, commercial_use TEXT NOT NULL DEFAULT '', attribution TEXT NOT NULL DEFAULT '', attribution_required INTEGER NOT NULL DEFAULT 0, interactive INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ar_effects_category ON ar_effects(status, category, sort_order)`,
  `CREATE INDEX IF NOT EXISTS idx_ar_effects_trending ON ar_effects(status, trending_rank, sort_order)`,
  `CREATE TABLE IF NOT EXISTS ar_effect_favorites (user_id TEXT NOT NULL, effect_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user_id, effect_id))`,
  `CREATE INDEX IF NOT EXISTS idx_ar_effect_favorites_user ON ar_effect_favorites(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ar_effect_downloads (id TEXT PRIMARY KEY, user_id TEXT, effect_id TEXT NOT NULL, platform TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ar_effect_downloads_user ON ar_effect_downloads(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ar_effect_downloads_effect ON ar_effect_downloads(effect_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS online_filter_recents (user_id TEXT NOT NULL, filter_id TEXT NOT NULL, used_at TEXT NOT NULL, PRIMARY KEY(user_id, filter_id))`,
  `CREATE INDEX IF NOT EXISTS idx_online_filter_recents_user ON online_filter_recents(user_id, used_at DESC)`,
  `CREATE TABLE IF NOT EXISTS giphy_favorites (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, gif_id TEXT NOT NULL, gif_url TEXT NOT NULL, gif_mp4 TEXT, preview_url TEXT, title TEXT, is_sticker INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, UNIQUE(user_id, gif_id))`,
  `CREATE INDEX IF NOT EXISTS idx_giphy_favorites_user ON giphy_favorites(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS giphy_recents (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, gif_id TEXT NOT NULL, gif_url TEXT NOT NULL, gif_mp4 TEXT, preview_url TEXT, title TEXT, is_sticker INTEGER NOT NULL DEFAULT 0, used_at TEXT NOT NULL, UNIQUE(user_id, gif_id))`,
  `CREATE INDEX IF NOT EXISTS idx_giphy_recents_user ON giphy_recents(user_id, used_at DESC)`,
  `CREATE TABLE IF NOT EXISTS filters (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'CLASSIC', params_json TEXT NOT NULL DEFAULT '{}', preview_url TEXT, is_custom INTEGER NOT NULL DEFAULT 0, creator_id TEXT, uses_count INTEGER NOT NULL DEFAULT 0, is_public INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_filters_category ON filters(category, is_custom)`,
  `CREATE INDEX IF NOT EXISTS idx_filters_creator ON filters(creator_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS filter_favorites (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, filter_id TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(user_id, filter_id))`,
  `CREATE INDEX IF NOT EXISTS idx_filter_favorites_user ON filter_favorites(user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS filter_recents (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, filter_id TEXT NOT NULL, used_at TEXT NOT NULL, UNIQUE(user_id, filter_id))`,
  `CREATE INDEX IF NOT EXISTS idx_filter_recents_user ON filter_recents(user_id, used_at DESC)`,
  `CREATE TABLE IF NOT EXISTS story_filter_uses (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, filter_id TEXT NOT NULL, surface TEXT NOT NULL DEFAULT 'story', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS boost_campaigns (id TEXT PRIMARY KEY, ad_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, goal TEXT NOT NULL, daily_budget_cents INTEGER NOT NULL CHECK(daily_budget_cents > 0), status TEXT NOT NULL DEFAULT 'DRAFT', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS boosts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, target_type TEXT NOT NULL CHECK(target_type IN ('POST','REEL','LIVE','PROFILE')), target_id TEXT NOT NULL, goal TEXT NOT NULL CHECK(goal IN ('PROFILE_VISITS','WEBSITE_VISITS','MESSAGES','LIVE_VIEWERS')), audience_json TEXT NOT NULL DEFAULT '{\"type\":\"AUTOMATIC\"}', budget_cents INTEGER NOT NULL CHECK(budget_cents > 0), spent_cents INTEGER NOT NULL DEFAULT 0, duration_days INTEGER NOT NULL CHECK(duration_days BETWEEN 1 AND 90), estimated_reach_min INTEGER NOT NULL DEFAULT 0, estimated_reach_max INTEGER NOT NULL DEFAULT 0, actual_reach INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','ACTIVE','PAUSED','ENDED')), stripe_payment_id TEXT, ad_id TEXT UNIQUE, start_at TEXT, end_at TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_boosts_target_status ON boosts(target_id,status)`,
  `CREATE INDEX IF NOT EXISTS idx_boosts_owner_created ON boosts(user_id,created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS growth_audit (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS translation_cache (cache_key TEXT PRIMARY KEY, source_language TEXT NOT NULL, target_language TEXT NOT NULL, translated_text TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS advertiser_payments (id TEXT PRIMARY KEY, ad_id TEXT NOT NULL, user_id TEXT NOT NULL, stripe_session_id TEXT NOT NULL UNIQUE, stripe_payment_intent TEXT, amount_cents INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'eur', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, paid_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_advertiser_payments_ad ON advertiser_payments(ad_id,status)`,
  `CREATE TABLE IF NOT EXISTS billing_subscriptions (user_id TEXT PRIMARY KEY, stripe_customer_id TEXT, stripe_subscription_id TEXT UNIQUE, stripe_price_id TEXT, plan TEXT NOT NULL DEFAULT 'monthly', status TEXT NOT NULL DEFAULT 'incomplete', checkout_session_id TEXT, current_period_start TEXT, current_period_end TEXT, cancel_at_period_end INTEGER NOT NULL DEFAULT 0, canceled_at TEXT, trial_end TEXT, latest_invoice_id TEXT, risk_status TEXT NOT NULL DEFAULT 'clear', risk_event_type TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS stripe_events (event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, received_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS billing_risk_events (event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, stripe_customer_id TEXT, payment_intent_id TEXT, created_at TEXT NOT NULL)`,

  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, firebase_uid TEXT, username TEXT UNIQUE NOT NULL, email TEXT, display_name TEXT, bio TEXT, website TEXT, location TEXT, avatar_key TEXT, is_private INTEGER NOT NULL DEFAULT 0, followers_count INTEGER NOT NULL DEFAULT 0, following_count INTEGER NOT NULL DEFAULT 0, posts_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS profile_counter_backfill (id INTEGER PRIMARY KEY CHECK (id = 1), completed_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS follows (follower_id TEXT NOT NULL, following_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (follower_id, following_id))`,
  `CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, image_key TEXT NOT NULL, poster_key TEXT, media_type TEXT NOT NULL DEFAULT 'image', caption TEXT, tags TEXT, audio_track_id TEXT, audio_title TEXT, audio_artist TEXT, audio_artwork_url TEXT, video_volume REAL NOT NULL DEFAULT 1, music_volume REAL NOT NULL DEFAULT 1, created_at TEXT NOT NULL, deleted_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS playlists (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT, is_private INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_playlists_user ON playlists (user_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS playlist_items (playlist_id TEXT NOT NULL, post_id TEXT NOT NULL, user_id TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY (playlist_id, post_id))`,
  `CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist ON playlist_items (playlist_id, added_at DESC)`,
  `CREATE TABLE IF NOT EXISTS audios (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL, artist TEXT NOT NULL, artwork_url TEXT, is_original INTEGER NOT NULL DEFAULT 0, source_post_id TEXT, source_key TEXT, duration REAL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_audios_owner ON audios (owner_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS audio_saves (audio_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (audio_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS likes (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS reposts (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS idx_reposts_user ON reposts (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_reposts_post ON reposts (post_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS saves (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, parent_id TEXT, created_at TEXT NOT NULL, deleted_at TEXT, moderation_status TEXT NOT NULL DEFAULT 'visible', moderation_category TEXT, moderation_severity TEXT, moderation_confidence REAL, moderation_provider TEXT, moderation_reason TEXT, moderation_updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS notification_migration_markers (name TEXT PRIMARY KEY, completed_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS comment_likes (comment_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (comment_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS idx_comment_likes_comment ON comment_likes (comment_id)`,
  `CREATE TABLE IF NOT EXISTS comment_pins (post_id TEXT PRIMARY KEY, comment_id TEXT NOT NULL, pinned_by TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS comment_thread_backfill (id INTEGER PRIMARY KEY CHECK (id = 1), completed_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, media_key TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, shared_story_id TEXT, allow_reshare INTEGER NOT NULL DEFAULT 0, source TEXT, source_story_id TEXT)`,
  `CREATE TABLE IF NOT EXISTS story_archive (story_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, media_key TEXT NOT NULL, created_at TEXT NOT NULL, archived_at TEXT NOT NULL, is_archived INTEGER NOT NULL DEFAULT 1)`,
  `CREATE INDEX IF NOT EXISTS idx_story_archive_owner ON story_archive (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS story_mentions (story_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (story_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS story_views (story_id TEXT NOT NULL, viewer_id TEXT NOT NULL, seen_at TEXT NOT NULL, PRIMARY KEY (story_id, viewer_id))`,
  `CREATE TABLE IF NOT EXISTS story_reactions (id TEXT PRIMARY KEY, story_id TEXT NOT NULL, user_id TEXT NOT NULL, emoji TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_story_reactions_one ON story_reactions (story_id, user_id, emoji)`,
  `CREATE TABLE IF NOT EXISTS story_reply_ai (message_id TEXT PRIMARY KEY, story_id TEXT NOT NULL, character_id TEXT NOT NULL, reply_message_id TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, completed_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS story_poll_votes (story_id TEXT NOT NULL, user_id TEXT NOT NULL, option_index INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (story_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS story_question_answers (id TEXT PRIMARY KEY, story_id TEXT NOT NULL, user_id TEXT NOT NULL, answer TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS story_highlights (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, cover_key TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS story_highlight_items (highlight_id TEXT NOT NULL, story_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (highlight_id, story_id))`,
  `CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, actor_id TEXT NOT NULL, type TEXT NOT NULL, post_id TEXT, comment_id TEXT, moderation_reason TEXT, moderation_content_type TEXT, created_at TEXT NOT NULL, read_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS thread_members (thread_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (thread_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, sender_id TEXT NOT NULL, body TEXT, media_key TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS message_deletions (message_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (message_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS thread_deletions (thread_id TEXT NOT NULL, user_id TEXT NOT NULL, deleted_at TEXT NOT NULL, PRIMARY KEY (thread_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS message_reads (message_id TEXT NOT NULL, user_id TEXT NOT NULL, read_at TEXT NOT NULL, PRIMARY KEY (message_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS private_message_reads (message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (message_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS push_tokens (user_id TEXT NOT NULL, token TEXT NOT NULL, platform TEXT, created_at TEXT NOT NULL, PRIMARY KEY (user_id, token))`,
  `CREATE TABLE IF NOT EXISTS user_settings (user_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, key))`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, device_name TEXT NOT NULL, platform TEXT NOT NULL, client TEXT NOT NULL, system TEXT NOT NULL, ip TEXT, city TEXT, region TEXT, country TEXT, created_at TEXT NOT NULL, last_active_at TEXT NOT NULL, revoked_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_active ON auth_sessions (user_id, revoked_at, last_active_at DESC)`,
  `CREATE TABLE IF NOT EXISTS login_activity_audit (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT, action TEXT NOT NULL, ip TEXT, city TEXT, region TEXT, country TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_login_activity_audit_created ON login_activity_audit (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS user_two_factor (user_id TEXT PRIMARY KEY, method TEXT NOT NULL DEFAULT 'authenticator', secret TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, backup_codes TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS two_factor_devices (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS account_data_requests (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, email TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_account_data_requests_user ON account_data_requests (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS support_reports (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, topic TEXT NOT NULL, message TEXT NOT NULL, has_screenshot INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_support_reports_status ON support_reports (status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS support_email_notifications (report_id TEXT PRIMARY KEY, support_status TEXT NOT NULL DEFAULT 'pending', support_email_id TEXT, requester_status TEXT NOT NULL DEFAULT 'pending', requester_email_id TEXT, last_error TEXT, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_support_email_ids ON support_email_notifications (support_email_id, requester_email_id)`,
  `CREATE TABLE IF NOT EXISTS resend_webhook_events (event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, email_id TEXT, recipient TEXT, payload_json TEXT NOT NULL, received_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_resend_webhook_email ON resend_webhook_events (email_id, received_at DESC)`,
  `CREATE TABLE IF NOT EXISTS follow_requests (requester_id TEXT NOT NULL, target_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (requester_id, target_id))`,
  `CREATE INDEX IF NOT EXISTS idx_follow_requests_target ON follow_requests (target_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_drafts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, input_text TEXT, input_media_url TEXT, outputs TEXT NOT NULL DEFAULT '[]', selected_output TEXT, status TEXT NOT NULL DEFAULT 'DRAFT', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_drafts_user ON ai_drafts (user_id, type, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_jobs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'QUEUED', progress INTEGER NOT NULL DEFAULT 0, input_text TEXT, input_media_url TEXT, result_text TEXT, result_url TEXT, error TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_jobs_user ON ai_jobs (user_id, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_hosts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, avatar_url TEXT, voice_id TEXT, personality TEXT NOT NULL, knowledge TEXT, is_active INTEGER NOT NULL DEFAULT 0, total_lives INTEGER NOT NULL DEFAULT 0, total_chats INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS live_translations (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, original_text TEXT NOT NULL, translated_text TEXT NOT NULL, source_lang TEXT NOT NULL, target_lang TEXT NOT NULL, type TEXT NOT NULL, comment_id TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_live_translations_live ON live_translations (live_id, target_lang)`,
  `CREATE INDEX IF NOT EXISTS idx_live_translations_comment ON live_translations (comment_id)`,
  `CREATE TABLE IF NOT EXISTS user_translation_settings (user_id TEXT PRIMARY KEY, translate_comments INTEGER NOT NULL DEFAULT 1, translate_captions INTEGER NOT NULL DEFAULT 1, target_lang TEXT NOT NULL DEFAULT 'en', show_original INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_live_translations_one ON live_translations (live_id, comment_id, target_lang) WHERE comment_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS live_sessions (id TEXT PRIMARY KEY, stream_uid TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, title TEXT NOT NULL, playback_hls TEXT, playback_whep TEXT, status TEXT NOT NULL DEFAULT 'created', created_at TEXT NOT NULL, ended_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS live_comments (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_live_comments_live ON live_comments (live_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS live_viewers (live_id TEXT NOT NULL, user_id TEXT NOT NULL, joined_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, PRIMARY KEY (live_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS live_activities (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, prompt TEXT NOT NULL, options TEXT, correct INTEGER, answer TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_live_activities_session ON live_activities (live_id, kind, created_at)`,
  `CREATE TABLE IF NOT EXISTS live_trivia_votes (activity_id TEXT NOT NULL, user_id TEXT NOT NULL, choice INTEGER NOT NULL, PRIMARY KEY (activity_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS live_stats (live_id TEXT PRIMARY KEY, peak_viewers INTEGER NOT NULL DEFAULT 0, total_viewers INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_live_viewers_seen ON live_viewers (live_id, last_seen_at)`,
  `CREATE TABLE IF NOT EXISTS live_hearts (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_live_hearts_live ON live_hearts (live_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS live_moderators (live_id TEXT NOT NULL, user_id TEXT NOT NULL, added_by TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (live_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS live_blocks (live_id TEXT NOT NULL, user_id TEXT NOT NULL, moderator_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (live_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS live_mutes (live_id TEXT NOT NULL, user_id TEXT NOT NULL, moderator_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (live_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS live_pins (live_id TEXT PRIMARY KEY, comment_id TEXT NOT NULL, moderator_id TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS live_moderation_log (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, moderator_id TEXT NOT NULL, target_user_id TEXT, action TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS live_guest_invites (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, host_id TEXT NOT NULL, guest_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_live_invites_guest ON live_guest_invites (guest_id, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS live_reports (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, reporter_id TEXT NOT NULL, reason TEXT NOT NULL, details TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS live_wallets (user_id TEXT PRIMARY KEY, coin_balance INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS live_settings (owner_id TEXT PRIMARY KEY, allow_gifts INTEGER NOT NULL DEFAULT 1, allow_hearts INTEGER NOT NULL DEFAULT 1, allow_comments INTEGER NOT NULL DEFAULT 1, allow_guests INTEGER NOT NULL DEFAULT 1, guest_approval_required INTEGER NOT NULL DEFAULT 1, save_replay_by_default INTEGER NOT NULL DEFAULT 1, show_gift_banner INTEGER NOT NULL DEFAULT 1, heart_sound INTEGER NOT NULL DEFAULT 0, auto_delete_replay_days INTEGER NOT NULL DEFAULT 7, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS live_gifts (id TEXT PRIMARY KEY, live_id TEXT NOT NULL, sender_id TEXT NOT NULL, gift_id TEXT NOT NULL, gift_name TEXT NOT NULL, gift_emoji TEXT NOT NULL, coins INTEGER NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_live_gifts_live ON live_gifts (live_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS gift_sends (id TEXT PRIMARY KEY, sender_id TEXT NOT NULL, receiver_id TEXT, receiver_username TEXT, gift_id TEXT NOT NULL, gift_name TEXT NOT NULL, gift_emoji TEXT NOT NULL, coins INTEGER NOT NULL, thread_id TEXT, live_id TEXT, post_id TEXT, message TEXT, status TEXT NOT NULL DEFAULT 'accepted', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_gift_sends_sender ON gift_sends (sender_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_gift_sends_receiver ON gift_sends (receiver_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_gift_sends_live ON gift_sends (live_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS live_replays (id TEXT PRIMARY KEY, live_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, title TEXT NOT NULL, video_url TEXT NOT NULL, thumbnail_url TEXT, duration_seconds INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, expires_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS live_replay_comments (id TEXT PRIMARY KEY, replay_id TEXT NOT NULL, username TEXT NOT NULL, avatar_key TEXT, body TEXT NOT NULL, timestamp_seconds REAL NOT NULL, created_at TEXT NOT NULL, is_pinned INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_live_replay_comments_time ON live_replay_comments (replay_id, timestamp_seconds)`,
  `CREATE TABLE IF NOT EXISTS live_history (id TEXT PRIMARY KEY, live_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, title TEXT NOT NULL, duration_seconds INTEGER NOT NULL DEFAULT 0, viewers_count INTEGER NOT NULL DEFAULT 0, peak_viewers INTEGER NOT NULL DEFAULT 0, comments_count INTEGER NOT NULL DEFAULT 0, gifts_count INTEGER NOT NULL DEFAULT 0, gifts_coins INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, replay_url TEXT)`,
  `CREATE TABLE IF NOT EXISTS creator_payout_accounts (user_id TEXT PRIMARY KEY, stripe_account_id TEXT NOT NULL UNIQUE, country TEXT NOT NULL, details_submitted INTEGER NOT NULL DEFAULT 0, charges_enabled INTEGER NOT NULL DEFAULT 0, payouts_enabled INTEGER NOT NULL DEFAULT 0, requirements_due_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_creator_payout_accounts_stripe ON creator_payout_accounts (stripe_account_id)`,
  `CREATE TABLE IF NOT EXISTS coin_purchases (id TEXT PRIMARY KEY, stripe_session_id TEXT NOT NULL UNIQUE, stripe_payment_intent TEXT, user_id TEXT NOT NULL, package_id TEXT NOT NULL, coins INTEGER NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, paid_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS platform_reports (id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL, target_user_id TEXT, content_type TEXT NOT NULL, content_id TEXT, reason TEXT NOT NULL, details TEXT, status TEXT NOT NULL DEFAULT 'open', priority TEXT NOT NULL DEFAULT 'normal', assigned_to TEXT, resolution TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_platform_reports_status ON platform_reports (status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS moderation_audit (id TEXT PRIMARY KEY, moderator_id TEXT NOT NULL, target_user_id TEXT, report_id TEXT, action TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_moderation_audit_created ON moderation_audit (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_platform_reports_content ON platform_reports (content_type, content_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_platform_reports_reporter_recent ON platform_reports (reporter_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_comments_author_recent ON comments (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS comment_moderation_events (id TEXT PRIMARY KEY, comment_id TEXT, user_id TEXT NOT NULL, post_id TEXT, action TEXT NOT NULL, category TEXT, severity TEXT, confidence REAL, provider TEXT, detected INTEGER NOT NULL DEFAULT 0, confirmed INTEGER NOT NULL DEFAULT 0, explanation TEXT, signals_json TEXT NOT NULL DEFAULT '[]', reviewer_id TEXT, review_note TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_comment_mod_events_user ON comment_moderation_events (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_comment_mod_events_comment ON comment_moderation_events (comment_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_comment_mod_events_action ON comment_moderation_events (action, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS comment_restriction_appeals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, enforcement_id TEXT NOT NULL UNIQUE, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, reviewed_by TEXT, reviewed_at TEXT, review_note TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_comment_restriction_appeals_status ON comment_restriction_appeals (status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_comment_restriction_appeals_user ON comment_restriction_appeals (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS moderation_enforcements (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, moderator_id TEXT NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL, expires_at TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS account_appeals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, enforcement_id TEXT NOT NULL UNIQUE, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', front_key TEXT NOT NULL, back_key TEXT NOT NULL, evidence_key TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, reviewed_by TEXT, reviewed_at TEXT, review_note TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_account_appeals_status ON account_appeals (status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS platform_moderators (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, user_id TEXT, added_by TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_platform_moderators_user ON platform_moderators (user_id)`,
  `CREATE TABLE IF NOT EXISTS ai_moderation_items (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, content_type TEXT NOT NULL, content_id TEXT NOT NULL, media_key TEXT NOT NULL, preview_key TEXT, media_type TEXT NOT NULL, status TEXT NOT NULL, category TEXT NOT NULL, score REAL NOT NULL DEFAULT 0, provider TEXT NOT NULL, provider_request_id TEXT, evidence_json TEXT, created_at TEXT NOT NULL, reviewed_by TEXT, reviewed_at TEXT, review_note TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_moderation_status ON ai_moderation_items (status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_moderation_user ON ai_moderation_items (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_moderation_appeals (id TEXT PRIMARY KEY, item_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL, reviewed_by TEXT, reviewed_at TEXT, review_note TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_moderation_appeals_status ON ai_moderation_appeals (status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ai_live_moderation_jobs (id TEXT PRIMARY KEY, live_id TEXT NOT NULL UNIQUE, owner_id TEXT NOT NULL, provider_media_id TEXT, callback_token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_event_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_ai_live_moderation_status ON ai_live_moderation_jobs (status, updated_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_moderation_provider_event ON ai_moderation_items (provider_request_id) WHERE provider_request_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_coin_purchases_user ON coin_purchases (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS coin_ledger (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, reference_id TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_coin_ledger_user ON coin_ledger (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_live_sessions_created ON live_sessions (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_posts_user ON posts (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_posts_user_created_id ON posts (user_id, created_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_comments_post ON comments (post_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_stories_user ON stories (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages (thread_id, created_at)`,
  // Photo tags: a point on the photo, as a share of its width and height.
  `CREATE TABLE IF NOT EXISTS post_tags (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, tagged_by TEXT NOT NULL, x REAL NOT NULL DEFAULT 0.5, y REAL NOT NULL DEFAULT 0.5, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, UNIQUE(post_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS idx_post_tags_post ON post_tags (post_id)`,
  `CREATE INDEX IF NOT EXISTS idx_post_tags_user ON post_tags (user_id, created_at DESC)`,
  // Blocks and mutes, one row per pair.
  `CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, reason TEXT, block_and_unfollow INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, PRIMARY KEY (blocker_id, blocked_id))`,
  `CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks (blocked_id)`,
  `CREATE TABLE IF NOT EXISTS user_mutes (muter_id TEXT NOT NULL, muted_id TEXT NOT NULL, mute_story INTEGER NOT NULL DEFAULT 0, mute_posts INTEGER NOT NULL DEFAULT 0, mute_notes INTEGER NOT NULL DEFAULT 0, mute_messages INTEGER NOT NULL DEFAULT 0, mute_broadcast INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (muter_id, muted_id))`,
  `CREATE INDEX IF NOT EXISTS idx_user_mutes_muted ON user_mutes (muted_id)`,
  // Verified badge: one open request and one subscription per account.
  `CREATE TABLE IF NOT EXISTS verified_requests (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, full_name TEXT NOT NULL, known_as TEXT, category TEXT, audience TEXT, links TEXT, status TEXT NOT NULL DEFAULT 'pending', note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_verified_requests_user ON verified_requests (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS verified_subscriptions (user_id TEXT PRIMARY KEY, plan TEXT NOT NULL, payment_method TEXT, last4 TEXT, status TEXT NOT NULL DEFAULT 'active', started_at TEXT NOT NULL, cancelled_at TEXT)`,
  // Discover People: who hid a suggestion.
  `CREATE TABLE IF NOT EXISTS suggested_dismissals (user_id TEXT NOT NULL, dismissed_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user_id, dismissed_id))`,
  // Following feed impressions: one row per viewer and post they have seen.
  `CREATE TABLE IF NOT EXISTS user_seen_posts (user_id TEXT NOT NULL, post_id TEXT NOT NULL, first_seen_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, PRIMARY KEY (user_id, post_id))`,
  `CREATE INDEX IF NOT EXISTS idx_user_seen_posts_user_last ON user_seen_posts (user_id, last_seen_at)`,
  // Calls: one row per call. The history reads the same row.
  `CREATE TABLE IF NOT EXISTS calls (id TEXT PRIMARY KEY, thread_id TEXT, user_id TEXT NOT NULL, recipient_id TEXT, peer_username TEXT, peer_avatar TEXT, type TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT, ended_at TEXT, duration INTEGER NOT NULL DEFAULT 0, direction TEXT NOT NULL, participants TEXT, created_by_me INTEGER NOT NULL DEFAULT 1, thumbnail TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS call_signals (id TEXT PRIMARY KEY, call_id TEXT NOT NULL, sender_id TEXT NOT NULL, recipient_id TEXT NOT NULL, signal_type TEXT NOT NULL, payload_json TEXT NOT NULL, created_at TEXT NOT NULL, consumed_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_call_signals_recipient ON call_signals (recipient_id, call_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_calls_user ON calls (user_id, created_at DESC)`,
  // Places: a post may point at one row here.
  `CREATE TABLE IF NOT EXISTS locations (id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT, city TEXT, country TEXT, lat REAL, lng REAL, created_by TEXT, custom INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_locations_name ON locations (name)`,
  // Notes and their replies.
  `CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, text TEXT NOT NULL, music_json TEXT, video_url TEXT, created_at TEXT NOT NULL, expires_at TEXT, deleted_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS note_replies (id TEXT PRIMARY KEY, note_id TEXT NOT NULL, user_id TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL)`,
  // Creator subscriptions.
  `CREATE TABLE IF NOT EXISTS subscriptions (id TEXT PRIMARY KEY, subscriber_id TEXT NOT NULL, creator_id TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(subscriber_id, creator_id))`,
  // Per-person view of one chat: organise, theme, wallpaper and quick emoji.
  `CREATE TABLE IF NOT EXISTS thread_prefs (thread_id TEXT NOT NULL, user_id TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, archived_at TEXT, pinned INTEGER NOT NULL DEFAULT 0, pinned_at TEXT, muted INTEGER NOT NULL DEFAULT 0, muted_until TEXT, theme_id TEXT, wallpaper_id TEXT, quick_emoji TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (thread_id, user_id))`,
  // Favourite accounts: the Favourites view in the home feed reads this.
  `CREATE TABLE IF NOT EXISTS favorite_accounts (user_id TEXT NOT NULL, favorite_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user_id, favorite_id))`,
  // A message from someone you do not follow waits here.
  `CREATE TABLE IF NOT EXISTS message_requests (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, from_id TEXT NOT NULL, to_id TEXT NOT NULL, text TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, decided_at TEXT, UNIQUE(thread_id, to_id))`,
  // Polls inside a chat, with one vote row per person and option.
  `CREATE TABLE IF NOT EXISTS chat_polls (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, sender_id TEXT NOT NULL, question TEXT NOT NULL, options_json TEXT NOT NULL, allow_multiple INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, expires_at TEXT, closed_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS chat_poll_votes (poll_id TEXT NOT NULL, user_id TEXT NOT NULL, option_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (poll_id, user_id, option_id))`,
  // Sticker packs: the app ships glyphs, so a row needs no art file.
  `CREATE TABLE IF NOT EXISTS sticker_packs (id TEXT PRIMARY KEY, name TEXT NOT NULL, creator TEXT, cover TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sticker_items (id TEXT PRIMARY KEY, pack_id TEXT NOT NULL, name TEXT NOT NULL, glyph TEXT NOT NULL, category TEXT, keywords TEXT)`,
  `CREATE TABLE IF NOT EXISTS sticker_installs (user_id TEXT NOT NULL, pack_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user_id, pack_id))`,
  // Voice messages.
  `CREATE TABLE IF NOT EXISTS voice_transcription_limits (user_id TEXT PRIMARY KEY, day TEXT NOT NULL, requests INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS voice_messages (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, sender_id TEXT NOT NULL, media_key TEXT NOT NULL, duration_ms INTEGER NOT NULL DEFAULT 0, waveform_json TEXT, created_at TEXT NOT NULL, deleted_at TEXT)`,
  // Extra photos and videos of one post: a carousel (album) keeps them here in
  // order, so a multi-photo upload stays one post and not many.
  `CREATE TABLE IF NOT EXISTS post_media (id TEXT PRIMARY KEY, post_id TEXT NOT NULL, position INTEGER NOT NULL, image_key TEXT NOT NULL, media_type TEXT NOT NULL DEFAULT 'image', poster_key TEXT, thumb_key TEXT, preview_key TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_post_media_post ON post_media (post_id, position)`,
];

let schemaReady = false;
// The setup state is plain data, never a promise. A promise made by one request
// cannot be awaited by another: when the first request ends, Cloudflare rejects
// it for every request still waiting on it. So the first request runs the setup,
// and the others check back on this flag with their own short timers.
let schemaSetup = { running: false, startedAt: 0 };
const SCHEMA_SETUP_STALE_MS = 15000;

async function ensureSchema(env) {
  while (!schemaReady) {
    const stale = !schemaSetup.running || Date.now() - schemaSetup.startedAt > SCHEMA_SETUP_STALE_MS;
    if (stale) {
      schemaSetup = { running: true, startedAt: Date.now() };
      try {
        await initializeSchema(env);
        schemaReady = true;
      } catch (error) {
        schemaSetup = { running: false, startedAt: 0 };
        throw error;
      }
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function initializeSchema(env) {
  await env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)));
  // A mature database already has most columns. Read their names in one D1
  // round trip, avoiding dozens of failed ALTER requests on every cold start.
  // If introspection fails, run the original migration statements instead.
  const tables = ['ads', 'users', 'calls', 'posts', 'messages', 'notifications', 'stories', 'push_tokens', 'post_audio_migration',
    'comments', 'post_tags', 'ai_characters', 'ai_character_posts', 'ai_character_scheduled_posts', 'ai_character_import_jobs',
    'story_highlights', 'story_highlight_items', 'photdev_filters'];
  const knownColumns = new Map();
  try {
    const results = await env.DB.batch(tables.map((table) => env.DB.prepare(`PRAGMA table_info(${table})`)));
    results.forEach((result, index) => {
      if (Array.isArray(result.results) && result.results.length) {
        knownColumns.set(tables[index], new Set(result.results.map((column) => column.name)));
      }
    });
  } catch { /* Run every ALTER below if the schema cannot be inspected. */ }
  const addColumn = async (sql) => {
    const match = /^ALTER TABLE ([a-z0-9_]+) ADD COLUMN ([a-z0-9_]+)/i.exec(sql);
    const columns = match ? knownColumns.get(match[1].toLowerCase()) : null;
    if (columns?.has(match[2])) return;
    await env.DB.prepare(sql).run().then(() => {
      if (columns) columns.add(match[2]);
    }).catch(() => {});
  };
  // Existing AI character tables may predate optional photo support.
  await ensureAiCharacterPhotoColumns(env, knownColumns);
  // One threaded comment table for people and AI characters. Older rows have
  // no parent; the backfill below fills old AI reply chains once per database.
  await addColumn('ALTER TABLE comments ADD COLUMN parent_id TEXT');
  await addColumn("ALTER TABLE comments ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'visible'");
  await addColumn('ALTER TABLE comments ADD COLUMN moderation_category TEXT');
  await addColumn('ALTER TABLE comments ADD COLUMN moderation_severity TEXT');
  await addColumn('ALTER TABLE comments ADD COLUMN moderation_confidence REAL');
  await addColumn('ALTER TABLE comments ADD COLUMN moderation_provider TEXT');
  await addColumn('ALTER TABLE comments ADD COLUMN moderation_reason TEXT');
  await addColumn('ALTER TABLE comments ADD COLUMN moderation_updated_at TEXT');
  for (const sql of [
    'CREATE INDEX IF NOT EXISTS idx_comments_moderation_status ON comments (moderation_status, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_comments_post_status ON comments (post_id, moderation_status, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_comments_author_recent ON comments (user_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_platform_reports_content ON platform_reports (content_type, content_id, status)',
    'CREATE INDEX IF NOT EXISTS idx_platform_reports_reporter_recent ON platform_reports (reporter_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS idx_moderation_enforcements_active ON moderation_enforcements (user_id, action, status, expires_at)',
  ]) await env.DB.prepare(sql).run().catch(() => {});
  await addColumn("ALTER TABLE photdev_filters ADD COLUMN source TEXT NOT NULL DEFAULT 'photdev'");
  await addColumn('ALTER TABLE photdev_filters ADD COLUMN source_url TEXT');
  await addColumn('ALTER TABLE photdev_filters ADD COLUMN source_file_url TEXT');
  await addColumn('ALTER TABLE photdev_filters ADD COLUMN source_zip_member TEXT');
  await addColumn('ALTER TABLE photdev_filters ADD COLUMN source_sha256 TEXT');
  await addColumn('ALTER TABLE photdev_filters ADD COLUMN licence_url TEXT');
  await addColumn('ALTER TABLE photdev_filters ADD COLUMN attribution_required INTEGER NOT NULL DEFAULT 0');
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_id, created_at)').run().catch(() => {});
  await addColumn("ALTER TABLE ads ADD COLUMN source TEXT NOT NULL DEFAULT 'ADVERTISER'");
  await addColumn('ALTER TABLE ads ADD COLUMN advertiser_label TEXT');
  await addColumn('ALTER TABLE ads ADD COLUMN advertiser_avatar_key TEXT');
  await addColumn('ALTER TABLE ads ADD COLUMN media_key TEXT');
  // Databases created before accounts had an email address need the column
  // added; SQLite has no ADD COLUMN IF NOT EXISTS, so the second run throws and
  // is ignored. The index needs the column, so it runs after the ALTER.
  await addColumn('ALTER TABLE users ADD COLUMN email TEXT');
  // Optional user-declared city/region/country. Never populate this from GPS without consent.
  await addColumn('ALTER TABLE users ADD COLUMN location TEXT');
  await addColumn('ALTER TABLE users ADD COLUMN followers_count INTEGER NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE users ADD COLUMN following_count INTEGER NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE users ADD COLUMN posts_count INTEGER NOT NULL DEFAULT 0');
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (lower(email))')
    .run()
    .catch(() => {});
  // Staff accounts (the administrator and every platform moderator) carry the
  // badge: this flag gives it to them and is revoked when access is removed.
  await addColumn('ALTER TABLE users ADD COLUMN is_verified INTEGER NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE calls ADD COLUMN recipient_id TEXT');
  // A post can name one place; chat rows can say what kind of message they are.
  await addColumn('ALTER TABLE posts ADD COLUMN location_id TEXT');
  // Who can see a post: EVERYONE, FOLLOWERS_ONLY or CLOSE_FRIENDS. A reel can
  // also stay out of the home feed while it lives on the Reels tab.
  await addColumn("ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE'");
  await addColumn('ALTER TABLE posts ADD COLUMN hide_from_feed INTEGER NOT NULL DEFAULT 0');
  // Profile grid pin: newest pinned_at first; NULL means not pinned.
  await addColumn('ALTER TABLE posts ADD COLUMN pinned_at TEXT');
  // Reels default to downloadable; the author can turn the Download button off.
  await addColumn('ALTER TABLE posts ADD COLUMN allow_downloads INTEGER NOT NULL DEFAULT 1');
  // Post privacy: comments, reuse, content disclosure, AI label and subscriber preview.
  await addColumn('ALTER TABLE posts ADD COLUMN allow_comments INTEGER NOT NULL DEFAULT 1');
  await addColumn('ALTER TABLE posts ADD COLUMN title TEXT');
  await addColumn('ALTER TABLE posts ADD COLUMN link_url TEXT');
  // One internal Esogram video linked inside the post; tap opens that video.
  await addColumn('ALTER TABLE posts ADD COLUMN linked_post_id TEXT');
  await addColumn('ALTER TABLE posts ADD COLUMN allow_reuse INTEGER NOT NULL DEFAULT 0');
  await addColumn("ALTER TABLE posts ADD COLUMN content_disclosure TEXT NOT NULL DEFAULT 'none'");
  await addColumn('ALTER TABLE posts ADD COLUMN ai_generated INTEGER NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE posts ADD COLUMN subscriber_preview_seconds REAL NOT NULL DEFAULT 0');
  // Reel tags can show at a set time and move with the person in the video.
  await addColumn('ALTER TABLE post_tags ADD COLUMN tag_time REAL NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE post_tags ADD COLUMN tag_track TEXT');
  await addColumn("ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'");
  await addColumn('ALTER TABLE messages ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE messages ADD COLUMN story_id TEXT');
  await addColumn('ALTER TABLE messages ADD COLUMN story_action TEXT');
  await addColumn('ALTER TABLE messages ADD COLUMN story_highlight_id TEXT');
  await addColumn('ALTER TABLE messages ADD COLUMN story_thumb_key TEXT');
  await addColumn('ALTER TABLE notifications ADD COLUMN story_id TEXT');
  await addColumn('ALTER TABLE notifications ADD COLUMN thread_id TEXT');
  await addColumn('ALTER TABLE notifications ADD COLUMN comment_id TEXT');
  await addColumn('ALTER TABLE notifications ADD COLUMN moderation_reason TEXT');
  await addColumn('ALTER TABLE notifications ADD COLUMN moderation_content_type TEXT');
  // Rigid notification whitelist: remove every stored notification type that
  // is not a direct action on this user's content, comment or follower list.
  // DM and call activity keeps its rows unchanged. Run once per database so a
  // cold Worker isolate never repeats a full-table cleanup before a profile
  // request can be answered.
  const notificationMigration = await one(
    env,
    "SELECT 1 AS done FROM notification_migration_markers WHERE name = 'notification_whitelist_v1'"
  ).catch(() => null);
  if (!notificationMigration?.done) {
    try {
      await run(env, `DELETE FROM notifications WHERE lower(type) NOT IN
        ('like','like_reel','reel_like','comment','comment_reply','comment_like','follow',
         'message','message_request_accepted','story_like','story_reply','moderation_removed')`);
      // Existing comment rows get their comment id back by the nearest comment
      // from the same actor on the same post. New rows store it directly.
      await run(env, `UPDATE notifications SET comment_id = (
          SELECT c.id FROM comments c
           WHERE c.post_id = notifications.post_id AND c.user_id = notifications.actor_id
             AND c.deleted_at IS NULL
           ORDER BY ABS(strftime('%s', c.created_at) - strftime('%s', notifications.created_at)), c.id
           LIMIT 1)
        WHERE type IN ('comment','comment_reply','comment_like') AND comment_id IS NULL`);
      await run(env, 'CREATE INDEX IF NOT EXISTS idx_notifications_comment ON notifications (comment_id)');
      await run(env, "INSERT OR REPLACE INTO notification_migration_markers (name, completed_at) VALUES ('notification_whitelist_v1', ?)", now());
    } catch { /* Retry the cleanup on the next isolate if D1 is briefly busy. */ }
  }
  // The old classifier marked fully clothed photos sensitive when the pose
  // score (very_suggestive) was high. That score no longer decides sensitivity,
  // so clear only those unreviewed post flags once. Explicit-content flags stay.
  const suggestiveMigration = await one(
    env,
    "SELECT 1 AS done FROM notification_migration_markers WHERE name = 'sensitive_suggestive_cleanup_v1'"
  ).catch(() => null);
  if (!suggestiveMigration?.done) {
    try {
      await run(env, `UPDATE posts SET moderation_status='approved'
        WHERE moderation_status='sensitive' AND EXISTS (
          SELECT 1 FROM ai_moderation_items i
          WHERE i.content_type='post' AND i.content_id=posts.id
            AND i.status='review' AND i.category='very_suggestive'
        )`);
      await run(env, "INSERT OR REPLACE INTO notification_migration_markers (name, completed_at) VALUES ('sensitive_suggestive_cleanup_v1', ?)", now());
    } catch { /* Retry the cleanup on the next isolate if D1 is briefly busy. */ }
  }
  await addColumn('ALTER TABLE push_tokens ADD COLUMN session_id TEXT');
  await run(env, 'CREATE INDEX IF NOT EXISTS idx_push_tokens_token ON push_tokens (token)');
  await run(env, 'CREATE INDEX IF NOT EXISTS idx_push_tokens_session ON push_tokens (session_id)');
  await addColumn('ALTER TABLE stories ADD COLUMN shared_story_id TEXT');
  await addColumn('ALTER TABLE stories ADD COLUMN allow_reshare INTEGER NOT NULL DEFAULT 0');
  // Usernames are case-insensitive: Alice, alice and ALICE are one handle.
  // Video posts store a poster frame next to the video; older rows have none.
  await addColumn('ALTER TABLE posts ADD COLUMN poster_key TEXT');
  // Optional Audius soundtrack metadata; old posts remain unchanged.
  await addColumn('ALTER TABLE posts ADD COLUMN audio_track_id TEXT');
  await addColumn('ALTER TABLE posts ADD COLUMN audio_title TEXT');
  await addColumn('ALTER TABLE posts ADD COLUMN audio_artist TEXT');
  await addColumn('ALTER TABLE posts ADD COLUMN audio_artwork_url TEXT');
  // Photo music: where the selected clip starts and how long it plays (15 s at most).
  await addColumn('ALTER TABLE posts ADD COLUMN audio_start_at REAL NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE posts ADD COLUMN audio_duration REAL');
  if (!knownColumns.has('post_audio_migration')) await ensurePostAudio(env);
  // Editor mix: how loud the clip's own sound and the added music play.
  await addColumn('ALTER TABLE posts ADD COLUMN video_volume REAL NOT NULL DEFAULT 1');
  await addColumn('ALTER TABLE posts ADD COLUMN music_volume REAL NOT NULL DEFAULT 1');
  // Sound button off: the post keeps its music label and slider level but plays no added music.
  await addColumn('ALTER TABLE posts ADD COLUMN music_muted INTEGER NOT NULL DEFAULT 0');
  // Phase 2 editor data saved with the post: drawing, filter, cover text and later edits.
  await addColumn('ALTER TABLE posts ADD COLUMN editor_data TEXT');
  // Server-side profile classification: 'photo' (photos and mixed carousels)
  // or 'reel' (videos and anything posted as a Reel). Grid and Reels never mix.
  await addColumn("ALTER TABLE posts ADD COLUMN post_kind TEXT NOT NULL DEFAULT ''");
  await run(env, `UPDATE posts SET post_kind = CASE
    WHEN media_type = 'video' AND NOT EXISTS (SELECT 1 FROM post_media m WHERE m.post_id = posts.id AND m.media_type = 'image') THEN 'reel'
    ELSE 'photo' END
    WHERE COALESCE(post_kind, '') = ''`).catch(() => {});
  await addColumn("ALTER TABLE posts ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'approved'");
  await addColumn("ALTER TABLE stories ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'approved'");
  // Smart Media Engine: the extra copies the app uploads beside the main file
  // (a 320 px thumbnail and a 1080 px feed preview), plus the sizes, dimensions,
  // duration, frame rate and format measured on the device. Old rows keep NULL
  // and the feed falls back to image_key, so nothing breaks.
  await addColumn("ALTER TABLE posts ADD COLUMN upload_status TEXT NOT NULL DEFAULT 'ready'");
  for (const sql of [
    'ALTER TABLE posts ADD COLUMN thumb_key TEXT',
    'ALTER TABLE posts ADD COLUMN preview_key TEXT',
    'ALTER TABLE posts ADD COLUMN original_key TEXT',
    'ALTER TABLE posts ADD COLUMN mime_type TEXT',
    'ALTER TABLE posts ADD COLUMN original_bytes INTEGER',
    'ALTER TABLE posts ADD COLUMN optimized_bytes INTEGER',
    'ALTER TABLE posts ADD COLUMN original_width INTEGER',
    'ALTER TABLE posts ADD COLUMN original_height INTEGER',
    'ALTER TABLE posts ADD COLUMN optimized_width INTEGER',
    'ALTER TABLE posts ADD COLUMN optimized_height INTEGER',
    'ALTER TABLE posts ADD COLUMN duration_ms INTEGER',
    'ALTER TABLE posts ADD COLUMN frame_rate REAL',
    'ALTER TABLE posts ADD COLUMN compression_format TEXT',
    'ALTER TABLE posts ADD COLUMN quality TEXT',
    'ALTER TABLE posts ADD COLUMN scheduled_at TEXT',
    "ALTER TABLE posts ADD COLUMN schedule_status TEXT NOT NULL DEFAULT 'published'",
    'ALTER TABLE posts ADD COLUMN scheduled_moderation_status TEXT',
  ]) {
    await addColumn(sql);
  }
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_posts_schedule_due ON posts (schedule_status, scheduled_at)').run().catch(() => {});
  // Full story canvas: media type, filters, music, stickers, text and audience.
  for (const sql of [
    "ALTER TABLE stories ADD COLUMN media_type TEXT NOT NULL DEFAULT 'IMAGE'",
    'ALTER TABLE stories ADD COLUMN poster_key TEXT',
    'ALTER TABLE stories ADD COLUMN duration INTEGER NOT NULL DEFAULT 5',
    'ALTER TABLE stories ADD COLUMN filter_id TEXT',
    'ALTER TABLE stories ADD COLUMN filter_intensity REAL NOT NULL DEFAULT 1',
    'ALTER TABLE stories ADD COLUMN photo_scale REAL',
    'ALTER TABLE stories ADD COLUMN photo_x REAL',
    'ALTER TABLE stories ADD COLUMN photo_y REAL',
    'ALTER TABLE stories ADD COLUMN video_volume REAL NOT NULL DEFAULT 1',
    'ALTER TABLE stories ADD COLUMN music_volume REAL NOT NULL DEFAULT 1',
    'ALTER TABLE stories ADD COLUMN music_muted INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE stories ADD COLUMN music_from_database INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE stories ADD COLUMN music_track_id TEXT',
    'ALTER TABLE stories ADD COLUMN music_start_at INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE stories ADD COLUMN music_duration REAL',
    'ALTER TABLE stories ADD COLUMN music_title TEXT',
    'ALTER TABLE stories ADD COLUMN music_artist TEXT',
    'ALTER TABLE stories ADD COLUMN music_cover_url TEXT',
    "ALTER TABLE stories ADD COLUMN background_color TEXT NOT NULL DEFAULT '#000000'",
    "ALTER TABLE stories ADD COLUMN audience TEXT NOT NULL DEFAULT 'EVERYONE'",
    "ALTER TABLE stories ADD COLUMN stickers TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE stories ADD COLUMN text_layers TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE stories ADD COLUMN drawings TEXT NOT NULL DEFAULT '[]'",
    'ALTER TABLE stories ADD COLUMN link_url TEXT',
    'ALTER TABLE stories ADD COLUMN caption TEXT',
    'ALTER TABLE stories ADD COLUMN save_to_archive INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE stories ADD COLUMN is_highlighted INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE stories ADD COLUMN highlight_id TEXT',
  ]) {
    await addColumn(sql);
  }
  await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_story_highlights_instagram
    ON story_highlights(user_id, instagram_highlight_id) WHERE instagram_highlight_id IS NOT NULL`).run().catch(() => {});
  await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_story_highlight_items_instagram
    ON story_highlight_items(highlight_id, instagram_item_id) WHERE instagram_item_id IS NOT NULL`).run().catch(() => {});
  // Do not swallow this migration error; it must be visible if legacy data
  // already contains case-only duplicates rather than silently weakening it.
  // One account per username, whatever the letter case. A database that already
  // holds two equal handles cannot build the index; the code check still runs.
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci ON users (lower(username))')
    .run()
    .catch((error) => console.error('username index not created', error));
  // Accounts made before Firebase keep their id and get a `firebase_uid` when
  // they are linked, so their posts, follows and messages stay attached.
  await addColumn('ALTER TABLE users ADD COLUMN firebase_uid TEXT');
  // Older accounts predate the privacy flag; migrate them as public without data loss.
  await addColumn('ALTER TABLE users ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0');
  // Optional contact details from Settings → Personal details.
  await addColumn('ALTER TABLE users ADD COLUMN phone TEXT');
  await addColumn('ALTER TABLE users ADD COLUMN birthday TEXT');
  // Profile details from the Edit profile screen. The app used to keep these on
  // the device only, so a reinstall or a second phone lost them.
  await addColumn('ALTER TABLE users ADD COLUMN gender TEXT');
  await addColumn('ALTER TABLE users ADD COLUMN pronouns TEXT');
  // Set only after the user enters the code we sent by SMS.
  await addColumn('ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0');
  await addColumn('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
  // A contact address the user proved they own. Kept apart from `email`, which
  // is the Firebase sign-in address the token is checked against.
  await addColumn('ALTER TABLE users ADD COLUMN verified_email TEXT');
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS verification_codes (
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
    )`
  ).run().catch(() => {});
  // Replaced by verification_codes; the table only held unconfirmed codes.
  await env.DB.prepare('DROP TABLE IF EXISTS phone_codes').run().catch(() => {});
  // Self-service deactivation and the 30-day deletion window live on the row.
  await addColumn('ALTER TABLE users ADD COLUMN deactivated_at TEXT');
  await addColumn('ALTER TABLE users ADD COLUMN deletion_requested_at TEXT');
  await addColumn('ALTER TABLE users ADD COLUMN deletion_reason TEXT');
  await env.DB.prepare(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase ON users (firebase_uid)'
  )
    .run()
    .catch(() => {});
  // /media/<key> looks up the owning row by each stored key on every request,
  // including every byte-range request of a video. These columns are added by
  // the migrations above, so their indexes must be created after them.
  for (const sql of [
    'CREATE INDEX IF NOT EXISTS idx_posts_image_key ON posts (image_key)',
    'CREATE INDEX IF NOT EXISTS idx_posts_poster_key ON posts (poster_key)',
    'CREATE INDEX IF NOT EXISTS idx_posts_thumb_key ON posts (thumb_key)',
    'CREATE INDEX IF NOT EXISTS idx_posts_low_key ON posts (low_key)',
    'CREATE INDEX IF NOT EXISTS idx_post_media_image_key ON post_media (image_key)',
    'CREATE INDEX IF NOT EXISTS idx_post_media_poster_key ON post_media (poster_key)',
    'CREATE INDEX IF NOT EXISTS idx_post_media_thumb_key ON post_media (thumb_key)',
    'CREATE INDEX IF NOT EXISTS idx_post_media_preview_key ON post_media (preview_key)',
    'CREATE INDEX IF NOT EXISTS idx_stories_media_key ON stories (media_key)',
  ]) {
    await env.DB.prepare(sql).run().catch(() => {});
  }
  // The D1 password sign-in is gone. Try to drop its column: where D1 refuses
  // (older SQLite), the column stays and `insertUser` fills it with ''.
  if (!knownColumns.has('users') || knownColumns.get('users').has('password_hash')) {
    await env.DB.prepare('ALTER TABLE users DROP COLUMN password_hash').run().catch(() => {});
  }
  await env.DB.batch([
    env.DB.prepare('DROP TABLE IF EXISTS password_resets'),
    env.DB.prepare('DROP TABLE IF EXISTS sessions'),
    env.DB.prepare('DROP TABLE IF EXISTS link_attempts'),
  ]).catch(() => {});
  await ensureProfileCounters(env);
  await ensureRankingSchema(env);
  await env.DB.batch(AUTO_MUSIC_SCHEMA.map((sql) => env.DB.prepare(sql)));
  await ensureCommentUnification(env).catch((error) => console.error('comment thread backfill skipped', error));
  // Older comment rows predate moderation_status; keep them public.
  await env.DB.prepare("UPDATE comments SET moderation_status = 'visible' WHERE moderation_status IS NULL").run().catch(() => {});
}

/** Join stored AI labels onto raw posts for ranking; never returned as API fields. */
async function attachReelIntelligence(env, rows) {
  if (!rows.length) return rows;
  let analyses = [];
  try {
    analyses = await all(env,
      `SELECT post_id, topics_json, hashtags_json, visual_tags_json, audio_tags_json, summary, mood, language
         FROM reel_intelligence WHERE post_id IN (SELECT value FROM json_each(?))`,
      JSON.stringify(rows.map((row) => row.id)));
  } catch { analyses = []; }
  const byPost = new Map(analyses.map((row) => [row.post_id, row]));
  return rows.map((row) => {
    const ai = byPost.get(row.id);
    if (!ai) return row;
    return {
      ...row,
      ai_topics: ai.topics_json,
      ai_hashtags: ai.hashtags_json,
      ai_visual_tags: ai.visual_tags_json,
      ai_audio_tags: ai.audio_tags_json,
      ai_summary: ai.summary,
      ai_mood: ai.mood,
      ai_language: ai.language,
    };
  });
}

/** Add personal ranking fields to raw post rows without changing API shape. */
async function addRankingSignals(env, viewerId, rows) {
  if (!rows.length) return rows;
  const ids = rows.map((row) => row.id);
  const marks = 'SELECT value FROM json_each(?)';
  const idList = JSON.stringify(ids);
  const [statsRows, slideRows, followRows, seenRows, withAi] = await Promise.all([
    all(env, `SELECT * FROM content_rank_stats WHERE post_id IN (${marks})`, idList),
    all(env, `SELECT post_id, COUNT(*) AS total FROM post_media WHERE post_id IN (${marks}) GROUP BY post_id`, idList),
    viewerId ? all(env, 'SELECT following_id AS id FROM follows WHERE follower_id = ?', viewerId) : [],
    viewerId ? all(env, `SELECT post_id FROM post_views WHERE user_id = ? AND post_id IN (${marks})`, viewerId, idList) : [],
    attachReelIntelligence(env, rows),
  ]);
  const stats = new Map(statsRows.map((row) => [row.post_id, row]));
  const slides = new Map(slideRows.map((row) => [row.post_id, Number(row.total ?? 0)]));
  const following = new Set(followRows.map((row) => row.id));
  const seen = new Set(seenRows.map((row) => row.post_id));
  const followedBack = viewerId ? new Set((await all(env, 'SELECT follower_id AS id FROM follows WHERE following_id = ?', viewerId).catch(() => [])).map((row) => row.id)) : new Set();
  return withAi.map((row) => ({
    ...row,
    topics: topicsFromPost(row),
    stats: stats.get(row.id) ?? {},
    slide_count: slides.get(row.id) ?? 0,
    seen: seen.has(row.id),
    is_following: row.user_id === viewerId || following.has(row.user_id),
    is_mutual: following.has(row.user_id) && followedBack.has(row.user_id),
    is_own: row.user_id === viewerId,
  }));
}

/** Viewers with a close positive topic vector, excluding blocks and mutes. */
async function getTasteNeighbors(env, viewerId, profile) {
  const vector = buildTasteVector(profile);
  if (!vector.size) return [];
  const topics = [...vector.keys()];
  const rows = await all(env,
    `SELECT rt.user_id, rt.topic, rt.score
       FROM ranking_topics rt JOIN users u ON u.id = rt.user_id
      WHERE rt.user_id <> ? AND rt.score > 0.05
        AND rt.topic IN (SELECT value FROM json_each(?))
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = rt.user_id) OR (b.blocker_id = rt.user_id AND b.blocked_id = ?))
        AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.muter_id = ? AND m.muted_id = rt.user_id)
      LIMIT 3000`,
    viewerId, JSON.stringify(topics), viewerId, viewerId, viewerId).catch(() => []);
  return rankTasteNeighbors(viewerId, vector, rows);
}

/** Collaborative score per candidate post from similar viewers' positive signals. */
async function similarUsersForPosts(env, neighbors, postIds, nowIso) {
  if (!neighbors.length || !postIds.length) return {};
  const nowMs = Date.parse(nowIso);
  const cutoff = new Date(nowMs - 30 * 86400000).toISOString();
  const rows = await all(env,
    `SELECT post_id, user_id, signal, value, created_at FROM ranking_signals
      WHERE user_id IN (SELECT value FROM json_each(?))
        AND post_id IN (SELECT value FROM json_each(?))
        AND created_at >= ? LIMIT 3000`,
    JSON.stringify(neighbors.map((item) => item.userId)), JSON.stringify(postIds), cutoff).catch(() => []);
  return collaborativePostScores(rows, neighbors, nowMs);
}

// Score the full eligible inventory in bounded D1 reads. A chronological
// key is only a scan cursor: it never sets the order of the response.
/** Deterministic shuffle for one Home session, driven by the cursor seed. */
function seededShuffle(list, seed) {
  const copy = [...list];
  let state = (Number(seed) >>> 0) || 1;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function rankedSurfaceRows(env, viewer, surface, offset, limit, options = {}) {
  // Newest candidates scored per ranked page request, so one request has bounded work.
  const RANKED_CANDIDATE_LIMIT = 1000;
  const id = viewer.id;
  const [profile, followRows, followerRows] = await Promise.all([
    getRankingProfile(env, id),
    all(env, 'SELECT following_id AS id FROM follows WHERE follower_id = ?', id),
    all(env, 'SELECT follower_id AS id FROM follows WHERE following_id = ?', id),
  ]);
  const tasteNeighbors = await getTasteNeighbors(env, id, profile);
  const follows = new Set(followRows.map((row) => row.id));
  const followers = new Set(followerRows.map((row) => row.id));
  const home = surface === 'home';
  const visibility = ` AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.user_id) OR (b.blocked_id = ? AND b.blocker_id = p.user_id))
    AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.muter_id = ? AND m.muted_id = p.user_id AND m.mute_posts = 1)
    ${home ? 'AND (p.user_id = ? OR COALESCE(p.hide_from_feed, 0) = 0)' : "AND p.media_type = 'video'"}`;
  const params = [id, id, id, ...(home ? [id] : [])];
  const batchSize = 250;
  const CANDIDATE_EXTRA_LIMIT = 200;
  let scanned = 0;
  const now = new Date().toISOString();
  const nowMs = Date.parse(now);
  let after;
  const rankedRows = [];
  const consideredIds = new Set();
  const candidateColumns = `SELECT p.id, p.user_id, p.created_at, p.caption, p.tags, p.media_type, p.duration_ms,
      p.audio_track_id, p.audio_title, p.audio_artist, (SELECT name FROM locations WHERE id = p.location_id) AS location_name,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id) AS view_count,
      (SELECT json_object('impressions', r.impressions, 'watch_seconds', r.watch_seconds,
        'completions', r.completions, 'quick_skips', r.quick_skips, 'rewinds', r.rewinds,
        'saves', r.saves, 'shares', r.shares, 'comments', r.comments)
        FROM content_rank_stats r WHERE r.post_id = p.id) AS stats_json,
      EXISTS(SELECT 1 FROM post_views v WHERE v.post_id = p.id AND v.user_id = ?) AS seen,
      (SELECT topics_json FROM reel_intelligence ri WHERE ri.post_id = p.id) AS ai_topics_json,
      (SELECT hashtags_json FROM reel_intelligence ri WHERE ri.post_id = p.id) AS ai_hashtags_json,
      (SELECT visual_tags_json FROM reel_intelligence ri WHERE ri.post_id = p.id) AS ai_visual_tags_json,
      (SELECT audio_tags_json FROM reel_intelligence ri WHERE ri.post_id = p.id) AS ai_audio_tags_json,
      (SELECT summary FROM reel_intelligence ri WHERE ri.post_id = p.id) AS ai_summary,
      (SELECT mood FROM reel_intelligence ri WHERE ri.post_id = p.id) AS ai_mood,
      (SELECT language FROM reel_intelligence ri WHERE ri.post_id = p.id) AS ai_language`;
  const candidateWhere = `${VISIBLE_POSTS}${visibility}`;
  const candidateBinds = () => [id, ...visiblePostParams(id), ...params];
  const scorePool = async (pool) => {
    if (!pool.length) return;
    for (const row of pool) consideredIds.add(row.id);
    const enriched = pool.map(({ stats_json, ai_topics_json, ai_hashtags_json, ai_visual_tags_json, ai_audio_tags_json, ...row }) => ({
      ...row,
      ...(ai_topics_json ? { ai_topics: ai_topics_json } : {}),
      ...(ai_hashtags_json ? { ai_hashtags: ai_hashtags_json } : {}),
      ...(ai_visual_tags_json ? { ai_visual_tags: ai_visual_tags_json } : {}),
      ...(ai_audio_tags_json ? { ai_audio_tags: ai_audio_tags_json } : {}),
      stats: stats_json ? JSON.parse(stats_json) : {}, is_own: row.user_id === id,
      is_following: row.user_id === id || follows.has(row.user_id),
      is_mutual: follows.has(row.user_id) && followers.has(row.user_id),
    }));
    const similarUserScores = await similarUsersForPosts(env, tasteNeighbors, pool.map((row) => row.id), now);
    const options = { limit: batchSize, now, scoreOrder: true, diversify: false, similarUserScores };
    const scored = home ? rankHomeRows(enriched, profile, options) : rankReels(enriched, profile, options);
    for (const row of scored.rows) {
      rankedRows.push({
        id: row.id, seen: Boolean(row.seen), created_at: row.created_at, user_id: row.user_id,
        audio_track_id: row.audio_track_id ?? null, audio_title: row.audio_title ?? '', audio_artist: row.audio_artist ?? '',
        score: Number(row.ranking?.score ?? 0), feed_source: row.feed_source,
      });
    }
  };
  for (;;) {
    const pool = await all(env, `${candidateColumns}${candidateWhere}
      ${after ? 'AND (p.created_at, p.id) < (?, ?)' : ''}
      ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      ...candidateBinds(), ...(after ? [after.created_at, after.id] : []), batchSize);
    if (!pool.length) break;
    await scorePool(pool);
    scanned += pool.length;
    if (pool.length < batchSize || scanned >= RANKED_CANDIDATE_LIMIT) break;
    after = pool[pool.length - 1];
  }
  // Multi-source candidates: recent scan plus followed creators, trending
  // reels and reels liked by viewers with similar taste (bounded extra reads).
  const extraIds = [];
  const addExtra = (value) => {
    if (value && !consideredIds.has(value) && !extraIds.includes(value) && extraIds.length < CANDIDATE_EXTRA_LIMIT) extraIds.push(value);
  };
  const [followedCandidates, trendingCandidates, similarSignalRows] = await Promise.all([
    all(env, `SELECT p.id FROM posts p JOIN follows f ON f.following_id = p.user_id
      WHERE f.follower_id = ? AND p.deleted_at IS NULL
      ORDER BY p.created_at DESC LIMIT 60`, id).catch(() => []),
    all(env, `SELECT r.post_id AS id FROM content_rank_stats r
      WHERE r.updated_at >= ?
      ORDER BY (r.shares * 5.0 + r.saves * 4.0 + r.comments * 3.0 + r.likes * 1.5 + r.completions * 1.5 + r.rewinds * 0.8 - r.quick_skips * 0.8) DESC
      LIMIT 60`, new Date(nowMs - 14 * 86400000).toISOString()).catch(() => []),
    tasteNeighbors.length
      ? all(env, `SELECT post_id, user_id, signal, value, created_at FROM ranking_signals
          WHERE user_id IN (SELECT value FROM json_each(?)) AND created_at >= ?
          ORDER BY created_at DESC LIMIT 1500`,
          JSON.stringify(tasteNeighbors.map((item) => item.userId)), new Date(nowMs - 30 * 86400000).toISOString()).catch(() => [])
      : [],
  ]);
  for (const row of followedCandidates) addExtra(row.id);
  for (const row of trendingCandidates) addExtra(row.id);
  for (const postId of collaborativeCandidateIds(similarSignalRows, tasteNeighbors, { limit: 80, nowMs })) addExtra(postId);
  if (extraIds.length) {
    const extraPool = await all(env, `${candidateColumns}${candidateWhere}
      AND p.id IN (SELECT value FROM json_each(?))
      ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      ...candidateBinds(), JSON.stringify(extraIds), CANDIDATE_EXTRA_LIMIT);
    await scorePool(extraPool);
  }
  rankedRows.sort((a, b) => (home ? Number(a.seen) - Number(b.seen) : 0) || b.score - a.score ||
    (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  // Diversity pass: keep score order but avoid back-to-back repeats from one
  // creator or sound. Reels also cap one creator at 2 per 6 rows.
  const soundOf = (row) => String(row.audio_track_id ?? '').trim();
  const diversify = (list, creatorCap = 0, after = null) => {
    const remaining = [...list];
    const result = [];
    while (remaining.length) {
      const last = result.length ? result[result.length - 1] : after;
      const lastCreator = last?.user_id ?? '';
      const lastSound = last ? soundOf(last) : '';
      let chosen = 0;
      for (let i = 0; i < remaining.length; i += 1) {
        const candidate = remaining[i];
        const creator = candidate.user_id ?? '';
        const sound = soundOf(candidate);
        if (lastCreator && creator === lastCreator) continue;
        if (lastSound && sound && sound === lastSound) continue;
        if (creatorCap && creator) {
          let count = 0;
          for (let j = Math.max(0, result.length - 5); j < result.length; j += 1) {
            if ((result[j].user_id ?? '') === creator) count += 1;
          }
          if (count >= creatorCap) continue;
        }
        chosen = i;
        break;
      }
      result.push(remaining.splice(chosen, 1)[0]);
    }
    return result;
  };
  let ordered;
  if (home) {
    const unseenOrdered = diversify(rankedRows.filter((row) => !row.seen), 2);
    const seenRows = rankedRows.filter((row) => row.seen);
    // Seen posts are mixed with a new seed for each Home open, so the same
    // post does not sit at the top every time after the user has seen it.
    const seenPool = Number.isInteger(options.seenSeed) ? seededShuffle(seenRows, options.seenSeed) : seenRows;
    const seenOrdered = diversify(seenPool, 2, unseenOrdered.at(-1) ?? null);
    ordered = [...unseenOrdered, ...seenOrdered];
  } else {
    ordered = diversify(rankedRows, 2);
  }
  const page = ordered.slice(offset, offset + limit);
  if (!page.length) return { rows: [], more: false };
  // Recheck access before hydrating the full rows to handle changes during the scan.
  const rows = await all(env, `${home ? POST_SELECT : REEL_SELECT}${visibility}
    AND p.id IN (SELECT value FROM json_each(?))`,
    ...postSelectParams(id), ...params, JSON.stringify(page.map((row) => row.id)));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    rows: page.flatMap((ranked) => {
      const row = byId.get(ranked.id);
      return row ? [{ ...row, feed_source: ranked.feed_source }] : [];
    }),
    more: ordered.length > offset + limit,
  };
}

async function rankedHomeRows(env, viewer, cursorValue, limit) {
  let offset = 0;
  let seenSeed;
  let seedFromCursor = false;
  if (cursorValue) {
    try {
      const parsed = JSON.parse(atob(cursorValue));
      if (parsed?.v === 2 && Number.isSafeInteger(parsed.offset) && parsed.offset >= 0) {
        offset = parsed.offset;
        if (Number.isSafeInteger(parsed.seed)) { seenSeed = parsed.seed; seedFromCursor = true; }
      }
    } catch { /* treat as first page */ }
  }
  // A new Home open gets a new seen-post order. A cursor keeps that order for
  // later pages; an old cursor with no seed stays deterministic.
  if (!cursorValue) seenSeed = Math.floor(Math.random() * 0x7fffffff);
  const result = await rankedSurfaceRows(env, viewer, 'home', offset, limit, { seenSeed });
  return {
    rows: result.rows,
    next: result.more ? btoa(JSON.stringify({ v: 2, offset: offset + limit, ...(Number.isSafeInteger(seenSeed) && (seedFromCursor || !cursorValue) ? { seed: seenSeed } : {}) })) : null,
  };
}

async function saveEngagement(env, userId, postId, signal) {
  await recordRankingSignal(env, userId, { postId, signal }).catch((error) => {
    console.error('Could not save ranking engagement', error?.message);
  });
}

async function rankingSignal(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  // Older apps also emit these from UI taps; only the mutation route knows
  // whether the action actually happened (including retry/no-op handling).
  // Never learn from or return topics of a post this account cannot view.
  if (body?.postId) await assertCanViewPost(env, String(body.postId), user.id);
  if (['like', 'unlike', 'save', 'unsave', 'comment', 'send'].includes(body?.signal)) return json({ ok: true });
  if (body?.signal === 'share') {
    // Native share sheets report here; Direct shares are recorded by sendMessage.
    await recordRankingSignal(env, user.id, { postId: body.postId, signal: 'share' });
    return json({ ok: true, signal: 'share' });
  }
  try {
    const result = await recordRankingSignal(env, user.id, body);
    return json({ ok: true, signal: result.signal, delta: result.delta, immediate: result.immediate });
  } catch (error) {
    if (error?.message === 'invalid_signal') throw new HttpError(400, 'invalid_signal', 'Unknown ranking signal');
    if (error?.message === 'missing_post') throw new HttpError(400, 'missing_post', 'Choose a post for this signal');
    if (error?.message === 'missing_query') throw new HttpError(400, 'missing_query', 'Write a search term first');
    throw error;
  }
}

async function rankingInterests(request, env) {
  const user = await requireUser(request, env);
  const profile = await getRankingProfile(env, user.id);
  return json({
    topics: profile.topics,
    blockedTopics: profile.blockedTopics,
    blockedCreatorCount: profile.blockedCreators.length,
    resetAt: profile.resetAt,
  });
}

async function rankingReset(request, env) {
  const user = await requireUser(request, env);
  return json(await resetRankingPreferences(env, user.id));
}

async function rankingRemoveTopic(request, env, params) {
  const user = await requireUser(request, env);
  return json(await removeRankingTopic(env, user.id, params.topic));
}

async function rankingExplain(request, env, params) {
  const user = await requireUser(request, env);
  const profile = await getRankingProfile(env, user.id);
  const row = await one(env, `${POST_SELECT} AND p.id = ?`, ...postSelectParams(user.id), params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such post');
  const [enriched] = await addRankingSignals(env, user.id, [row]);
  return json({ postId: row.id, ranking: scoreCandidate(enriched, profile, { surface: 'home' }) });
}

/** Country/city only, never exact GPS. Cloudflare gives the coarse region. */
function onboardingLocale(request, profile, url) {
  const cf = request.cf ?? {};
  const headerLanguage = String(request.headers.get('accept-language') ?? '').split(',')[0]?.split('-')[0]?.toLowerCase() ?? '';
  const country = String(url.searchParams.get('country') ?? profile.onboarding?.country ?? cf.country ?? '').trim().toUpperCase().slice(0, 56);
  const city = String(url.searchParams.get('city') ?? profile.onboarding?.city ?? cf.city ?? '').replace(/[<>]/g, '').trim().slice(0, 60);
  const language = String(url.searchParams.get('language') ?? profile.onboarding?.language ?? profile.language ?? headerLanguage ?? '').trim().toLowerCase().slice(0, 12);
  return { country, city, language };
}

async function onboardingState(request, env) {
  const user = await requireUser(request, env);
  const url = new URL(request.url);
  const profile = await getRankingProfile(env, user.id);
  const previewInterests = url.searchParams.get('interests');
  const selected = previewInterests !== null ? normalizeInterests(previewInterests.split(',')) : (profile.onboarding?.interests ?? []);
  const locale = onboardingLocale(request, profile, url);
  if (!locale.city || !locale.country) {
    // Coarse profile location only (city/country text), never exact GPS.
    const me = await one(env, 'SELECT location FROM users WHERE id = ?', user.id).catch(() => null);
    const profileLocation = String(me?.location ?? '').replace(/[<>]/g, '').trim().slice(0, 60);
    if (profileLocation) {
      if (!locale.city) locale.city = profileLocation;
      if (!locale.country) locale.country = profileLocation; // matching checks names/codes against post location
    }
  }
  const rows = await all(env,
    `SELECT u.id, u.username, u.display_name, u.bio, u.avatar_key, u.is_private, u.is_verified,
            (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS follower_count,
            EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.following_id = ?) AS follows_you
       FROM users u
      WHERE u.id <> ? AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.following_id = ?)
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        AND NOT EXISTS (SELECT 1 FROM suggested_dismissals d WHERE d.user_id = ? AND d.dismissed_id = u.id)
      ORDER BY follows_you DESC, follower_count DESC, u.created_at DESC LIMIT 60`,
    user.id, user.id, user.id, user.id, user.id, user.id, user.id);
  const ids = rows.map((row) => row.id);
  let postRows = [];
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    postRows = await all(env,
      `SELECT p.user_id, p.caption, p.tags, (SELECT name FROM locations WHERE id = p.location_id) AS location_name,
              (SELECT country FROM locations WHERE id = p.location_id) AS country
         FROM posts p WHERE p.user_id IN (${marks}) AND p.deleted_at IS NULL AND COALESCE(p.moderation_status,'approved')='approved'
         ORDER BY p.created_at DESC LIMIT 600`, ...ids).catch(() => []);
  }
  const byUser = new Map();
  for (const post of postRows) {
    const entry = byUser.get(post.user_id) ?? { topics: new Set(), text: '', locations: [] };
    for (const topic of topicsFromPost(post)) entry.topics.add(topic);
    entry.text = `${entry.text} ${post.caption ?? ''}`.slice(0, 600);
    if (post.location_name) entry.locations.push({ location_name: post.location_name, country: post.country ?? '' });
    byUser.set(post.user_id, entry);
  }
  const picks = new Set(selected);
  const creators = rows.map((row) => {
    const entry = byUser.get(row.id) ?? { topics: new Set(), text: '', locations: [] };
    const topicList = [...entry.topics];
    const text = `${entry.text} ${topicList.join(' ')}`.toLowerCase();
    const interestHits = [...picks].filter((pick) => topicList.includes(pick) || text.includes(pick));
    const localHit = entry.locations.some((loc) => rowMatchesLocation(loc, { onboarding: locale })) || (locale.language && detectLanguage(entry.text) === locale.language);
    const score = interestHits.length * 2 + (localHit ? 1.4 : 0) + (Number(row.follows_you) ? 1 : 0) + Math.min(1.2, Math.log1p(Number(row.follower_count ?? 0)) / 6);
    const reason = interestHits.length ? `Matches ${interestHits.map((item) => `#${item}`).join(', ')}` : localHit ? 'Popular in your area and language' : 'Popular on Esogram';
    return { row, score, reason, interestHits, localHit };
  }).sort((a, b) => b.score - a.score || Number(b.row.follows_you) - Number(a.row.follows_you) || Number(b.row.follower_count) - Number(a.row.follower_count));
  return json({
    categories: INTEREST_CATEGORIES,
    selected,
    locale,
    profile: profile.onboarding,
    creators: creators.slice(0, 18).map((item) => ({ ...suggestedRow(request, item.row), reason: item.interestHits.length ? 'interests' : item.localHit ? 'local' : 'popular', reasonOverride: item.reason })),
  });
}

async function saveOnboardingState(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const profile = await getRankingProfile(env, user.id);
  const locale = onboardingLocale(request, profile, new URL(request.url));
  if (!locale.city || !locale.country) {
    const me = await one(env, 'SELECT location FROM users WHERE id = ?', user.id).catch(() => null);
    const profileLocation = String(me?.location ?? '').replace(/[<>]/g, '').trim().slice(0, 60);
    if (profileLocation) {
      if (!locale.city) locale.city = profileLocation;
      if (!locale.country) locale.country = profileLocation;
    }
  }
  try {
    const saved = await saveOnboarding(env, user.id, {
      interests: body.interests,
      skipped: Boolean(body.skipped),
      country: body.country ?? locale.country,
      city: body.city ?? locale.city,
      language: body.language ?? locale.language,
    });
    return json({ ...saved, categories: INTEREST_CATEGORIES });
  } catch (error) {
    if (error?.message === 'min_interests') throw new HttpError(400, 'min_interests', 'Pick at least 3 interests, or choose Skip');
    throw error;
  }
}

async function rankingLocale(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const saved = await saveLocale(env, user.id, { language: body.language, country: body.country, city: body.city });
  return json(saved);
}

/**
 * One-time backfill that makes the comments table the only thread storage.
 *
 * Old AI-post replies may exist only in ai_character_replies; they are copied
 * into comments. Old AI argument chains have no parent_id; a reply that names
 * the previous AI author is attached to that thread's top-level comment. The
 * marker row stops the scan from running on every cold start.
 */
function commentMentionsHandle(body, handle) {
  const text = String(body ?? '').toLowerCase();
  const needle = `@${String(handle ?? '').toLowerCase()}`;
  if (!handle || needle === '@') return false;
  let index = text.indexOf(needle);
  while (index >= 0) {
    const next = text[index + needle.length] ?? '';
    if (!next || !/[a-z0-9._]/.test(next)) return true;
    index = text.indexOf(needle, index + 1);
  }
  return false;
}

async function ensureCommentUnification(env) {
  const done = await one(env, 'SELECT 1 AS done FROM comment_thread_backfill WHERE id = 1');
  if (done) return;
  // Characters are ordinary users in the comments join; restore missing rows.
  await run(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
    SELECT id, handle, name, bio, avatar_key, 1, 'user', created_at FROM ai_characters WHERE active=1`).catch(() => {});
  await run(env, `UPDATE users SET
      display_name = COALESCE(NULLIF(display_name, ''), (SELECT name FROM ai_characters WHERE id = users.id)),
      avatar_key = COALESCE(avatar_key, (SELECT avatar_key FROM ai_characters WHERE id = users.id)),
      is_ai = 1
    WHERE id IN (SELECT id FROM ai_characters)`).catch(() => {});
  // Replies created before comments mirroring existed still belong to posts.
  await run(env, `INSERT OR IGNORE INTO comments (id, post_id, user_id, body, created_at)
    SELECT r.id, r.post_id, r.character_id, r.body, r.created_at FROM ai_character_replies r`).catch(() => {});
  let rows = [];
  try {
    rows = await all(env, `SELECT c.id, c.post_id, c.user_id, c.body, c.created_at, u.username
      FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.deleted_at IS NULL AND COALESCE(u.is_ai, 0) = 1
      ORDER BY c.post_id ASC, c.created_at ASC, c.id ASC`);
  } catch { rows = []; }
  const byPost = new Map();
  for (const row of rows) {
    const list = byPost.get(row.post_id) ?? [];
    list.push(row);
    byPost.set(row.post_id, list);
  }
  for (const list of byPost.values()) {
    let rootId = null;
    let previous = null;
    for (const row of list) {
      if (previous) {
        if (commentMentionsHandle(row.body, previous.username)) {
          const parentId = rootId ?? previous.id;
          if (parentId !== row.id) {
            await run(env, 'UPDATE comments SET parent_id = ? WHERE id = ? AND parent_id IS NULL', parentId, row.id).catch(() => {});
          }
          rootId = parentId;
        } else {
          rootId = row.id;
        }
      } else {
        rootId = row.id;
      }
      previous = row;
    }
  }
  await run(env, 'INSERT OR IGNORE INTO comment_thread_backfill (id, completed_at) VALUES (1, ?)', now()).catch(() => {});
}

/**
 * Stored profile counters. The profile header reads these columns instead of
 * running COUNT(*) on every open. Triggers keep them in sync with follows and
 * visible posts; one marker row guards the one-time backfill.
 */
async function ensureProfileCounters(env) {
  const triggers = [
    `CREATE TRIGGER IF NOT EXISTS trg_follows_count_insert AFTER INSERT ON follows BEGIN
       UPDATE users SET followers_count = followers_count + 1 WHERE id = NEW.following_id;
       UPDATE users SET following_count = following_count + 1 WHERE id = NEW.follower_id;
     END`,
    `CREATE TRIGGER IF NOT EXISTS trg_follows_count_delete AFTER DELETE ON follows BEGIN
       UPDATE users SET followers_count = followers_count - 1 WHERE id = OLD.following_id AND followers_count > 0;
       UPDATE users SET following_count = following_count - 1 WHERE id = OLD.follower_id AND following_count > 0;
     END`,
    `CREATE TRIGGER IF NOT EXISTS trg_posts_count_insert AFTER INSERT ON posts
     WHEN NEW.deleted_at IS NULL AND COALESCE(NEW.moderation_status, 'approved') IN ('approved', 'sensitive') BEGIN
       UPDATE users SET posts_count = posts_count + 1 WHERE id = NEW.user_id;
     END`,
    `CREATE TRIGGER IF NOT EXISTS trg_posts_count_delete AFTER DELETE ON posts
     WHEN OLD.deleted_at IS NULL AND COALESCE(OLD.moderation_status, 'approved') IN ('approved', 'sensitive') BEGIN
       UPDATE users SET posts_count = posts_count - 1 WHERE id = OLD.user_id AND posts_count > 0;
     END`,
    `CREATE TRIGGER IF NOT EXISTS trg_posts_count_update AFTER UPDATE ON posts BEGIN
       UPDATE users SET posts_count = posts_count - 1
       WHERE id = OLD.user_id AND OLD.deleted_at IS NULL
         AND COALESCE(OLD.moderation_status, 'approved') IN ('approved', 'sensitive') AND posts_count > 0;
       UPDATE users SET posts_count = posts_count + 1
       WHERE id = NEW.user_id AND NEW.deleted_at IS NULL
         AND COALESCE(NEW.moderation_status, 'approved') IN ('approved', 'sensitive');
     END`,
    `CREATE TRIGGER IF NOT EXISTS trg_users_count_insert AFTER INSERT ON users BEGIN
       UPDATE users SET
         followers_count = (SELECT COUNT(*) FROM follows WHERE following_id = NEW.id),
         following_count = (SELECT COUNT(*) FROM follows WHERE follower_id = NEW.id),
         posts_count = (SELECT COUNT(*) FROM posts WHERE user_id = NEW.id AND deleted_at IS NULL
           AND COALESCE(moderation_status, 'approved') IN ('approved', 'sensitive'))
       WHERE id = NEW.id;
     END`,
  ];
  // Triggers are created after the counter columns exist on older databases.
  for (const sql of triggers) {
    await env.DB.prepare(sql).run().catch(() => {});
  }
  const marker = await one(env, 'SELECT id FROM profile_counter_backfill WHERE id = 1').catch(() => null);
  if (!marker) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE users SET
        followers_count = (SELECT COUNT(*) FROM follows f WHERE f.following_id = users.id),
        following_count = (SELECT COUNT(*) FROM follows f WHERE f.follower_id = users.id),
        posts_count = (SELECT COUNT(*) FROM posts p WHERE p.user_id = users.id AND p.deleted_at IS NULL
          AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive'))`),
      env.DB.prepare('INSERT OR REPLACE INTO profile_counter_backfill (id, completed_at) VALUES (1, ?)').bind(now()),
    ]);
  }
  await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_posts_user_created_id ON posts (user_id, created_at DESC, id DESC)').run().catch(() => {});
}

/* -------------------------------------------------------------------------- */
/* Auth                                                                       */
/* -------------------------------------------------------------------------- */

const encoder = new TextEncoder();

/* ---- Firebase ID token verification -------------------------------------- */

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let jwksCache = { keys: [], expires: 0 };

/** Google's public keys for Firebase ID tokens, cached for one hour. */
async function firebaseSigningKeys(forceRefresh = false) {
  if (!forceRefresh && jwksCache.keys.length > 0 && jwksCache.expires > Date.now()) {
    return jwksCache.keys;
  }
  const response = await fetch(FIREBASE_JWKS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new HttpError(503, 'auth_unavailable', 'Cannot verify sign-in right now');
  const body = await response.json().catch(() => ({}));
  const keys = Array.isArray(body.keys) ? body.keys : [];
  if (keys.length === 0) {
    throw new HttpError(503, 'auth_unavailable', 'Firebase signing keys are temporarily unavailable');
  }
  // Respect Google's published key lifetime, with safe bounds for edge cases.
  const cacheControl = response.headers.get('cache-control') ?? '';
  const maxAge = Number(cacheControl.match(/max-age=(\d+)/i)?.[1] ?? 3600);
  const ttl = Math.min(Math.max(maxAge, 300), 21_600) * 1000;
  jwksCache = { keys, expires: Date.now() + ttl };
  return keys;
}

const b64urlBytes = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));

function b64urlJson(text) {
  try {
    return JSON.parse(new TextDecoder().decode(b64urlBytes(text)));
  } catch {
    return null;
  }
}

/**
 * Checks a Firebase ID token: the RS256 signature against Google's keys, plus
 * issuer, audience and expiry. `claims.sub` is the Firebase user id.
 * Needs `FIREBASE_PROJECT_ID` on the Worker.
 */
async function verifyIdToken(token, env) {
  const projectId = env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new HttpError(503, 'auth_not_configured', 'Firebase sign-in is not configured');
  }
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new HttpError(401, 'invalid_token', 'Bad sign-in token');
  const [header, payload, signature] = parts;
  const head = b64urlJson(header);
  const claims = b64urlJson(payload);
  if (!head || !claims) throw new HttpError(401, 'invalid_token', 'Bad sign-in token');
  if (head.alg !== 'RS256' || !head.kid) {
    throw new HttpError(401, 'invalid_token', 'Unsupported signing algorithm');
  }

  let keys = await firebaseSigningKeys();
  let jwk = keys.find((key) => key.kid === head.kid);
  // Google can rotate signing keys before this isolate's cache expires. Refresh
  // once on an unknown kid so a valid new Firebase token is not rejected.
  if (!jwk) {
    keys = await firebaseSigningKeys(true);
    jwk = keys.find((key) => key.kid === head.kid);
  }
  if (!jwk) throw new HttpError(401, 'invalid_token', 'Unknown signing key');

  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    b64urlBytes(signature),
    encoder.encode(`${header}.${payload}`)
  );
  if (!valid) throw new HttpError(401, 'invalid_token', 'Bad signature');

  const nowSec = Math.floor(Date.now() / 1000);
  if (!(Number(claims.exp) > nowSec)) throw new HttpError(401, 'invalid_token', 'Token expired');
  if (!Number.isFinite(Number(claims.iat))) {
    throw new HttpError(401, 'invalid_token', 'No issue time');
  }
  if (Number(claims.iat) > nowSec + 60) {
    throw new HttpError(401, 'invalid_token', 'Token not valid yet');
  }
  if (claims.aud !== projectId) throw new HttpError(401, 'invalid_token', 'Wrong audience');
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new HttpError(401, 'invalid_token', 'Wrong issuer');
  }
  if (!claims.sub) throw new HttpError(401, 'invalid_token', 'No subject');
  return claims;
}

/** Firebase claims for a write that needs a good token; 401 when it is missing or bad. */
async function requireClaims(request, env) {
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) throw new HttpError(401, 'unauthorized', 'Sign in first');
  return verifyIdToken(header.slice(7).trim(), env);
}

/** Firebase claims for this request, or null when no usable token was sent. */
async function requestClaims(request, env) {
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    return await verifyIdToken(token, env);
  } catch (err) {
    if (err instanceof HttpError && err.status === 503) throw err;
    return null;
  }
}

/** Resolve the caller's D1 profile. A verified Firebase email may safely
 * reclaim its matching legacy Esogram row when that row has not been linked yet.
 * This repairs accounts created before Firebase Auth without allowing an
 * unverified or differently-owned identity to claim an existing profile.
 */
async function userForClaims(claims, env) {
  let user = await one(
    env,
    'SELECT * FROM users WHERE firebase_uid = ? OR id = ?',
    claims.sub,
    claims.sub
  );
  if (user) {
    // Never let a valid Firebase UID silently resolve to a D1 profile whose
    // email belongs to a different identity. This prevents cross-account
    // profile switching when stale or mismatched credentials are presented.
    const tokenEmail = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
    const profileEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (tokenEmail && claims.email_verified === true && (tokenEmail !== profileEmail || Number(user.email_verified ?? 0) !== 1)) {
      // The sign-in email is verified, either from signup or after the new
      // address was confirmed. Keep the private account email in step with it.
      await run(env, 'UPDATE users SET email = ?, email_verified = 1, verified_email = ? WHERE id = ?', tokenEmail, tokenEmail, user.id);
      user = { ...user, email: tokenEmail, email_verified: 1, verified_email: tokenEmail };
    } else if (tokenEmail && profileEmail && tokenEmail !== profileEmail) {
      throw new HttpError(403, 'identity_mismatch', 'The signed-in email does not match this Esogram profile. Sign out and choose the correct account.');
    }
    return applyStaffVerification(env, user);
  }

  const email = typeof claims.email === 'string' ? claims.email.trim() : '';
  if (!email || claims.email_verified !== true) return null;

  const legacy = await one(
    env,
    "SELECT * FROM users WHERE lower(email) = lower(?) AND (firebase_uid IS NULL OR firebase_uid = '') LIMIT 1",
    email
  );
  if (!legacy) return null;

  await run(
    env,
    "UPDATE users SET firebase_uid = ? WHERE id = ? AND (firebase_uid IS NULL OR firebase_uid = '')",
    claims.sub,
    legacy.id
  );
  user = await one(
    env,
    'SELECT * FROM users WHERE id = ? AND firebase_uid = ?',
    legacy.id,
    claims.sub
  );
  return user ?? null;
}

/** The D1 profile row for the caller's Firebase account, or null. */
async function currentUser(request, env) {
  const claims = await requestClaims(request, env);
  if (!claims) return null;
  const user = await userForClaims(claims, env);
  return applyStaffVerification(env, user);
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'unauthorized', 'Sign in first');
  return user;
}

/**
 * Like `requireUser`, but says plainly when the token is good and the account
 * simply has no profile row yet: 404 `profile_missing`. The client signs out
 * only on that answer, so a network or server fault never drops the session.
 */
async function requireProfileUser(request, env) {
  const claims = await requestClaims(request, env);
  if (!claims) throw new HttpError(401, 'unauthorized', 'Sign in first');
  const user = await userForClaims(claims, env);
  if (!user) throw new HttpError(404, 'profile_missing', 'This account has no profile yet');
  return user;
}

/* -------------------------------------------------------------------------- */
/* Row mapping                                                                */
/* -------------------------------------------------------------------------- */

const originOf = (request) => new URL(request.url).origin;
// Optional CDN origin in front of the Worker (env.MEDIA_CDN_URL). Media paths
// keep the `/media/<key>` shape, so the same R2 object is served either way.
const mediaOrigin = (request, env) => String(env?.MEDIA_CDN_URL ?? '').trim().replace(/\/+$/, '') || originOf(request);
const mediaUrl = (request, key, env) => (key ? `${mediaOrigin(request, env)}/media/${key}` : null);

/**
 * Where a provider picture may come from.
 *
 * The app sends the `photoURL` that Firebase already holds for a Google or a
 * Facebook account. The Worker downloads it once and stores it as the avatar,
 * so every screen (feed, comments, stories, profile, search) shows the same
 * picture without any client change. Only these hosts are fetched: anything
 * else is refused, which keeps the Worker from being used as a proxy.
 */
const PROVIDER_PHOTO_HOSTS = [
  /\.googleusercontent\.com$/i,
  /(^|\.)google\.com$/i,
  /\.ggpht\.com$/i,
  /\.fbsbx\.com$/i,
  /\.fbcdn\.net$/i,
];
const PROVIDER_PHOTO_MAX_BYTES = 4 * 1024 * 1024;

async function saveProviderPhoto(env, user, photoUrl) {
  if (!user?.id || !photoUrl) return null;
  // A picture the account already chose is never replaced by the provider's.
  if (user.avatar_key) return null;
  let url;
  try {
    url = new URL(String(photoUrl));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (!PROVIDER_PHOTO_HOSTS.some((pattern) => pattern.test(url.hostname))) return null;
  try {
    const response = await fetch(url.toString(), { headers: { Accept: 'image/*' } });
    if (!response.ok) return null;
    const type = String(response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return null;
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > PROVIDER_PHOTO_MAX_BYTES) return null;
    const bytes = await response.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > PROVIDER_PHOTO_MAX_BYTES) return null;
    const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    // A unique key, so two accounts can never write over one photo.
    const key = `avatar/${user.id}/${crypto.randomUUID()}.${extension}`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
    await run(env, 'UPDATE users SET avatar_key = ? WHERE id = ?', key, user.id);
    return key;
  } catch (error) {
    console.error('provider photo not saved', String(error?.message ?? error));
    return null;
  }
}

function mapUser(request, row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name ?? row.username,
    bio: row.bio ?? '',
    website: row.website ?? null,
    gender: row.gender ?? null,
    pronouns: row.pronouns ?? null,
    verified_email: row.verified_email ?? null,
    email_verified: Number(row.email_verified ?? 0),
    avatar_key: row.avatar_key ?? null,
    avatar_url: mediaUrl(request, row.avatar_key),
    is_private: Number(row.is_private ?? 0),
    is_verified: Number(row.is_verified ?? 0),
    is_ai: Number(row.is_ai ?? 0),
    role: row.role ?? 'user',
    created_at: row.created_at,
  };
}

/** The administrator and every platform moderator hold staff access. */
async function isStaffAccount(env, email) {
  const address = normalizedEmail(email);
  if (!address) return false;
  if (address === ADMIN_EMAIL) return true;
  return Boolean(await one(env, 'SELECT id FROM platform_moderators WHERE email = ? LIMIT 1', address));
}

/**
 * Gives staff the blue tick the first time their token is seen, so a new
 * moderator never has to ask for verification. A plain account is untouched.
 */
async function applyStaffVerification(env, user) {
  if (!user || Number(user.is_verified ?? 0) === 1) return user;
  if (!(await isStaffAccount(env, user.email))) return user;
  await run(env, 'UPDATE users SET is_verified = 1 WHERE id = ?', user.id);
  return { ...user, is_verified: 1 };
}

const PROFILE_METADATA_COLUMNS = `u.id, u.username, u.display_name, u.avatar_key, u.bio, u.is_verified, u.is_private,
  COALESCE(u.followers_count, 0) AS followers_count, COALESCE(u.following_count, 0) AS following_count, COALESCE(u.posts_count, 0) AS posts_count`;

/** Slim profile header: precomputed counts, no COUNT(*) and no joins beyond the viewer follow check. */
async function profileMetadataPayload(request, env, userId, viewerId) {
  const row = await one(
    env,
    `SELECT ${PROFILE_METADATA_COLUMNS},
       EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) AS is_following
     FROM users u WHERE u.id = ?`,
    viewerId ?? '',
    userId
  );
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    avatarUrl: mediaUrl(request, row.avatar_key, env) ?? '',
    bio: row.bio ?? '',
    isVerified: Boolean(row.is_verified),
    isPrivate: Boolean(row.is_private),
    isFollowing: Boolean(row.is_following),
    followersCount: Number(row.followers_count ?? 0),
    followingCount: Number(row.following_count ?? 0),
    postsCount: Number(row.posts_count ?? 0),
  };
}

async function profilePayload(request, env, userId, viewerId) {
  const row = await one(
    env,
    `SELECT u.*,
       (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS follower_count,
       (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count,
       EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) AS is_following,
       EXISTS(SELECT 1 FROM follow_requests r WHERE r.requester_id = ? AND r.target_id = u.id) AS has_requested
     FROM users u WHERE u.id = ?`,
    viewerId ?? '',
    viewerId ?? '',
    userId
  );
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  // The count matches the grid: a post this viewer may not see is not counted.
  const posts = await one(env, `SELECT COUNT(*) AS total ${VISIBLE_POSTS} AND p.user_id = ?`, ...visiblePostParams(viewerId), userId);
  return {
    ...mapUser(request, row),
    post_count: Number(posts?.total ?? 0),
    follower_count: Number(row.follower_count ?? 0),
    following_count: Number(row.following_count ?? 0),
    is_following: Boolean(row.is_following),
    has_requested: Boolean(row.has_requested),
    is_me: viewerId === row.id,
  };
}

// A post is shown when it is approved, or when the AI scan found it sensitive:
// a sensitive post stays in the feed behind a "tap to view" cover.
const POST_COLUMNS = `p.id, p.user_id, u.username, u.avatar_key, u.is_verified, u.is_ai, u.is_private, p.image_key, p.poster_key, p.media_type,
         p.thumb_key, p.preview_key, p.mime_type, p.original_bytes, p.optimized_bytes,
         p.original_width, p.original_height, p.optimized_width, p.optimized_height,
         p.duration_ms, p.frame_rate, p.compression_format, p.quality, p.upload_status,
         p.caption, p.title, p.link_url, p.linked_post_id, p.tags, p.audience, p.hide_from_feed, p.allow_downloads, p.allow_comments, p.allow_reuse, p.content_disclosure, p.ai_generated, p.subscriber_preview_seconds, p.location_id, (SELECT name FROM locations WHERE id=p.location_id) AS location_name, p.audio_track_id, p.audio_title, p.audio_artist, p.audio_artwork_url, (SELECT a.source_key FROM audios a WHERE a.id = p.audio_track_id AND a.is_original = 1) AS audio_source_key, p.audio_start_at, p.audio_duration, p.video_volume, p.music_volume, p.music_muted, p.editor_data, p.created_at,
         COALESCE(p.moderation_status, 'approved') AS moderation_status,
         (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
         (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id) AS view_count,
         EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
         EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) AS saved_by_me`;
// Each post carries its own audience. The author always sees their own post;
// EVERYONE is public, FRIENDS (legacy FOLLOWERS_ONLY) needs a mutual follow,
// SUBSCRIBERS needs a subscription row, and CLOSE_FRIENDS reads the author's
// saved list. Five ? binds, all the viewer id.
const POST_AUDIENCE_VISIBILITY = `(
  p.user_id = ? OR COALESCE(p.audience, 'EVERYONE') = 'EVERYONE'
  OR (p.audience IN ('FRIENDS', 'FOLLOWERS_ONLY') AND EXISTS (
    SELECT 1 FROM follows pf
    WHERE pf.follower_id = ? AND pf.following_id = p.user_id
      AND EXISTS (SELECT 1 FROM follows pfb WHERE pfb.follower_id = p.user_id AND pfb.following_id = ?)
  ))
  OR (p.audience = 'SUBSCRIBERS' AND EXISTS (
    SELECT 1 FROM subscriptions sub WHERE sub.subscriber_id = ? AND sub.creator_id = p.user_id
  ))
  OR (p.audience = 'CLOSE_FRIENDS' AND EXISTS (
    SELECT 1 FROM user_settings pref,
      json_each(CASE WHEN json_valid(pref.value) THEN pref.value ELSE '[]' END) member
    WHERE pref.user_id = p.user_id AND pref.key = 'closeFriends'
      AND lower(CAST(member.value AS TEXT)) = lower(COALESCE((SELECT username FROM users WHERE id = ?), ''))
  ))
)`;
const VISIBLE_POSTS = `
    FROM posts p JOIN users u ON u.id = p.user_id
   WHERE p.deleted_at IS NULL
     AND COALESCE(p.schedule_status, 'published') != 'scheduled'
     AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
     AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
       OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
     AND ${POST_AUDIENCE_VISIBILITY}`;
const POST_SELECT = `SELECT ${POST_COLUMNS} ${VISIBLE_POSTS}`;
/**
 * Binds for POST_SELECT, in order: liked_by_me, saved_by_me, then the seven
 * VISIBLE_POSTS needs (two for a private account, five for the audience).
 * Every bind is the viewer id, so a list cannot come back short by mistake.
 */
function audienceParams(viewerId) {
  return Array(5).fill(viewerId ?? '');
}
function visiblePostParams(viewerId) {
  const id = viewerId ?? '';
  return [id, id, ...audienceParams(id)];
}
function postSelectParams(viewerId) {
  const id = viewerId ?? '';
  return [id, id, ...visiblePostParams(id)];
}

async function canViewPrivateAccount(env, ownerId, viewerId) {
  if (!ownerId) return false;
  const owner = await one(env, 'SELECT is_private FROM users WHERE id = ?', ownerId);
  if (!owner) return false;
  if (!Number(owner.is_private ?? 0) || ownerId === viewerId) return true;
  if (!viewerId) return false;
  return Boolean(await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', viewerId, ownerId));
}

// s and u are the story and owner aliases. Close Friends membership is the
// owner's persisted settings list, never a list supplied by the viewer.
const STORY_AUDIENCE_VISIBILITY = `(
  s.user_id = ? OR (
    (COALESCE(u.is_private, 0) = 0 OR EXISTS
      (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = s.user_id))
    AND (COALESCE(s.audience, 'EVERYONE') = 'EVERYONE' OR (
      s.audience = 'CLOSE_FRIENDS' AND ? != '' AND EXISTS (
        SELECT 1 FROM user_settings pref,
          json_each(CASE WHEN json_valid(pref.value) THEN pref.value ELSE '[]' END) member
        WHERE pref.user_id = s.user_id AND pref.key = 'closeFriends'
          AND lower(CAST(member.value AS TEXT)) = lower(?)
      )
    ))
    AND NOT EXISTS (SELECT 1 FROM user_blocks b
      WHERE (b.blocker_id = s.user_id AND b.blocked_id = ?)
         OR (b.blocker_id = ? AND b.blocked_id = s.user_id))
    AND NOT EXISTS (
      SELECT 1 FROM user_settings pref,
        json_each(CASE WHEN json_valid(pref.value) THEN pref.value ELSE '[]' END) hidden
      WHERE pref.user_id = s.user_id AND pref.key = 'hideStoryFrom'
        AND lower(CAST(hidden.value AS TEXT)) = lower(?)
    )
  )
)`;

// A reshare is visible only while its original story is visible to this viewer.
const ORIGINAL_STORY_VISIBILITY = STORY_AUDIENCE_VISIBILITY.replace(/\bs\./g, 'original.').replace(/\bu\./g, 'original_owner.');
const STORY_VISIBILITY = `(${STORY_AUDIENCE_VISIBILITY} AND (s.shared_story_id IS NULL OR EXISTS (
  SELECT 1 FROM stories original JOIN users original_owner ON original_owner.id=original.user_id
  WHERE original.id=s.shared_story_id AND original.expires_at>? AND COALESCE(original.moderation_status,'approved')='approved'
    AND original_owner.deactivated_at IS NULL AND original_owner.deletion_requested_at IS NULL AND ${ORIGINAL_STORY_VISIBILITY}
)))`;

function storyVisibilityParams(viewer) {
  const id = viewer?.id ?? '';
  const username = viewer?.username ?? '';
  return [id, id, username, username, id, id, username, now(), id, id, username, username, id, id, username];
}

// Who may reply or react to a story: everyone, people the owner follows, or nobody.
const STORY_REPLY_PRIVACY_SQL = `COALESCE((SELECT CASE WHEN json_valid(pref.value) THEN json_extract(pref.value, '$') ELSE pref.value END FROM user_settings pref WHERE pref.user_id = s.user_id AND pref.key = 'storyReplies' LIMIT 1), 'everyone')`;

function storyReplyPrivacy(value) {
  return value === 'followers' || value === 'off' ? value : 'everyone';
}

async function storyReplyAccess(env, story, viewer) {
  if (!viewer || story.user_id === viewer.id) return { privacy: 'everyone', allowed: true };
  const row = await one(env, "SELECT value FROM user_settings WHERE user_id = ? AND key = 'storyReplies'", story.user_id);
  let value = 'everyone';
  try { if (row) value = JSON.parse(row.value); } catch { value = row?.value ?? 'everyone'; }
  const privacy = storyReplyPrivacy(value);
  if (privacy === 'off') return { privacy, allowed: false };
  if (privacy === 'followers') {
    const follows = await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', story.user_id, viewer.id);
    return { privacy, allowed: Boolean(follows) };
  }
  return { privacy, allowed: true };
}

function storyReplyDenied(access) {
  return new HttpError(
    403,
    access.privacy === 'off' ? 'story_replies_off' : 'story_replies_followers_only',
    access.privacy === 'off' ? 'This account does not accept story replies' : 'Only people this account follows can reply'
  );
}

async function assertCanViewStory(env, storyId, viewer) {
  const story = await one(env,
    `SELECT s.id, s.user_id FROM stories s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ?
       AND COALESCE(s.moderation_status, 'approved') = 'approved'
       AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
       AND ${STORY_VISIBILITY}`,
    storyId, now(), ...storyVisibilityParams(viewer)
  );
  if (!story) throw new HttpError(404, 'not_found', 'No such story');
  return story;
}

/** Atomically add or remove one person without overwriting another device's edit. */
async function setStoryAudienceMember(request, env, params, included) {
  const user = await requireUser(request, env);
  const key = params.list === 'close-friends' ? 'closeFriends' : params.list === 'hidden' ? 'hideStoryFrom' : null;
  if (!key) throw new HttpError(404, 'not_found', 'No such story privacy list');
  const target = await userByUsername(env, params.username);
  if (!target || target.id === user.id) throw new HttpError(400, 'invalid_user', 'Choose another account');
  if (key === 'closeFriends' && included) {
    const following = await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', user.id, target.id);
    const blocked = await one(env, 'SELECT 1 AS ok FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', user.id, target.id, target.id, user.id);
    if (!following || blocked) throw new HttpError(403, 'not_following', 'Follow this account before adding it');
  }
  const timestamp = now();
  await run(env, `INSERT INTO user_settings (user_id, key, value, updated_at)
    VALUES (?, ?, CASE WHEN ? THEN json_array(?) ELSE '[]' END, ?)
    ON CONFLICT(user_id, key) DO UPDATE SET
      value = (SELECT json_group_array(value) FROM (
        SELECT value FROM json_each(CASE WHEN json_valid(user_settings.value) AND json_type(user_settings.value) = 'array' THEN user_settings.value ELSE '[]' END)
          WHERE lower(CAST(value AS TEXT)) != lower(?)
        UNION ALL SELECT ? WHERE ?
      )), updated_at = ?`,
    user.id, key, included ? 1 : 0, target.username, timestamp,
    target.username, target.username, included ? 1 : 0, timestamp);
  const row = await one(env, 'SELECT value FROM user_settings WHERE user_id = ? AND key = ?', user.id, key);
  return json({ users: parseStoryList(row?.value) });
}

async function assertCanViewPost(env, postId, viewerId) {
  // Liking, saving or commenting follows the same rule as the feed.
  const post = await one(env, `SELECT p.user_id, p.allow_comments, p.allow_reuse ${VISIBLE_POSTS} AND p.id = ?`, ...visiblePostParams(viewerId), postId);
  if (!post) throw new HttpError(404, 'post_unavailable', 'This post is private or unavailable');
  return post;
}

/* -------------------------------------------------------------------------- */
/* Comment protection: screening, hidden words, restrictions and history      */
/* -------------------------------------------------------------------------- */

const COMMENT_MOD_MAX_PER_5_MIN = 15;
const COMMENT_REPORT_MAX_PER_DAY = 30;
const COMMENT_VIOLATION_WINDOW_MS = 30 * 86_400_000;
const COMMENT_CACHE = new WeakMap();

function commentCacheMap(env) {
  if (!env || typeof env !== 'object') return new Map();
  let map = COMMENT_CACHE.get(env);
  if (!map) {
    map = new Map();
    COMMENT_CACHE.set(env, map);
  }
  return map;
}

function commentCacheGet(env, key) {
  const hit = commentCacheMap(env).get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    commentCacheMap(env).delete(key);
    return undefined;
  }
  return hit.value;
}

function commentCacheSet(env, key, value, ttlMs = 30_000) {
  const map = commentCacheMap(env);
  if (map.size > 600) map.clear();
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

function invalidateCommentCache(env, userId) {
  const map = commentCacheMap(env);
  if (!userId) {
    map.clear();
    return;
  }
  for (const key of [...map.keys()]) {
    if (key.startsWith(`user:${userId}:`) || key.startsWith(`post:${userId}:`)) map.delete(key);
  }
}

function parseSettingValue(value, fallback) {
  if (value === undefined || value === null) return fallback;
  try { return JSON.parse(value); } catch { return value; }
}

/** Cached account-level comment settings (hidden words, offensive filter, audience). */
async function commentUserSettings(env, userId) {
  const cacheKey = `user:${userId}:comment-settings`;
  const cached = commentCacheGet(env, cacheKey);
  if (cached) return cached;
  const rows = await all(env,
    "SELECT key, value FROM user_settings WHERE user_id = ? AND key IN ('commentKeywords','hideOffensiveComments','commentsFrom')",
    userId).catch(() => []);
  const map = new Map(rows.map((row) => [row.key, parseSettingValue(row.value, null)]));
  const rawKeywords = map.get('commentKeywords');
  const keywords = sanitizeHiddenWords(Array.isArray(rawKeywords) ? rawKeywords : []);
  const hideOffensiveValue = map.get('hideOffensiveComments');
  const hideOffensive = hideOffensiveValue === undefined || hideOffensiveValue === null ? true : hideOffensiveValue !== false && hideOffensiveValue !== 'false';
  const commentsFromRaw = String(map.get('commentsFrom') ?? 'everyone').toLowerCase();
  const commentsFrom = ['everyone', 'followers', 'off'].includes(commentsFromRaw) ? commentsFromRaw : 'everyone';
  return commentCacheSet(env, cacheKey, { keywords, hideOffensive, commentsFrom });
}

/** Creator-controlled per-post filters. Defaults keep the offensive filter on. */
async function postCommentFilter(env, ownerId, postId) {
  const cacheKey = `post:${ownerId}:${postId}`;
  const cached = commentCacheGet(env, cacheKey);
  if (cached) return cached;
  const row = await one(env, 'SELECT value FROM user_settings WHERE user_id = ? AND key = ?', ownerId, `commentFilter:${postId}`).catch(() => null);
  const parsed = parseSettingValue(row?.value, {}) || {};
  const allowFromRaw = String(parsed.allowFrom ?? 'everyone').toLowerCase();
  const filter = {
    hideOffensive: parsed.hideOffensive !== false && parsed.hideOffensive !== 'false',
    filterReported: parsed.filterReported !== false && parsed.filterReported !== 'false',
    allowFrom: ['everyone', 'followers', 'nobody'].includes(allowFromRaw) ? allowFromRaw : 'everyone',
  };
  return commentCacheSet(env, cacheKey, filter);
}

async function filterCommentRowsForViewer(env, viewerId, rows) {
  if (!viewerId || !rows.length) return rows;
  const { keywords } = await commentUserSettings(env, viewerId);
  if (!keywords.length) return rows;
  return rows.filter((row) => row.user_id === viewerId || !containsHiddenWord(row.body, keywords));
}

/**
 * Run the fast local screen and, only when needed, the provider-independent
 * contextual AI pipeline. On AI outage the fast decision is kept fail-safe.
 */
async function moderateCommentForWorker(env, input) {
  const hasProvider = Boolean(env.OPENAI_API_KEY || env.AI);
  if (!hasProvider) {
    const fast = screenCommentText(input.text);
    const decision = combineModerationDecisions(fast, null, { aiAvailable: false, providerName: 'local-failsafe' });
    return { ...decision, provider: 'local-failsafe', aiAvailable: false };
  }
  const pipeline = createCommentModerationPipeline({
    providerName: env.OPENAI_API_KEY ? 'openai-gpt-4o+workers-ai-fallback' : 'cloudflare-workers-ai',
    complete: (system, prompt) => openaiText(env, system, prompt, 450),
  });
  const decision = await pipeline.moderate(input);
  if (!decision.aiAvailable) {
    return {
      ...decision,
      provider: 'local-failsafe-ai-outage',
      failSafe: decision.recommendedAction !== 'allow',
    };
  }
  return decision;
}

async function recordCommentEvent(env, event) {
  const id = event.id ?? crypto.randomUUID();
  const createdAt = event.createdAt ?? now();
  await run(env,
    `INSERT INTO comment_moderation_events
      (id, comment_id, user_id, post_id, action, category, severity, confidence, provider,
       detected, confirmed, explanation, signals_json, reviewer_id, review_note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    event.commentId ?? null,
    event.userId,
    event.postId ?? null,
    event.action,
    event.category ?? null,
    event.severity ?? null,
    Number.isFinite(Number(event.confidence)) ? Number(event.confidence) : null,
    event.provider ?? null,
    event.detected ? 1 : 0,
    event.confirmed ? 1 : 0,
    String(event.explanation ?? '').slice(0, 600),
    JSON.stringify(Array.isArray(event.signals) ? event.signals.slice(0, 16) : []),
    event.reviewerId ?? null,
    event.reviewNote ? String(event.reviewNote).slice(0, 1000) : null,
    createdAt
  );
  return id;
}

async function countRecentCommentViolations(env, userId, sinceIso = new Date(Date.now() - COMMENT_VIOLATION_WINDOW_MS).toISOString()) {
  const row = await one(env,
    "SELECT COUNT(*) AS count FROM comment_moderation_events WHERE user_id = ? AND created_at >= ? AND action IN ('warned','held','blocked')",
    userId, sinceIso);
  return Number(row?.count ?? 0);
}

async function countRecentSeriousViolations(env, userId, sinceIso = new Date(Date.now() - COMMENT_VIOLATION_WINDOW_MS).toISOString()) {
  const row = await one(env,
    "SELECT COUNT(*) AS count FROM comment_moderation_events WHERE user_id = ? AND created_at >= ? AND action = 'blocked' AND severity IN ('high','critical')",
    userId, sinceIso);
  return Number(row?.count ?? 0);
}

async function activeCommentRestriction(env, userId) {
  const rows = await all(env,
    "SELECT id, action, reason, expires_at, status, created_at FROM moderation_enforcements WHERE user_id = ? AND action = 'restrict' AND status = 'active' ORDER BY created_at DESC LIMIT 10",
    userId);
  const current = Date.now();
  return rows.find((row) => !row.expires_at || Date.parse(row.expires_at) > current) ?? null;
}

async function createCommentRestriction(env, userId, { hours, reason, category = 'hate_speech', severity = 'high', commentId = null, postId = null, actorId = 'automated' }) {
  const existing = await activeCommentRestriction(env, userId);
  if (existing) return existing;
  const id = crypto.randomUUID();
  const createdAt = now();
  const expiresAt = new Date(Date.now() + Math.max(1, hours) * 3_600_000).toISOString();
  const storedReason = String(reason ?? 'Automated comment protection').slice(0, 500);
  await run(env,
    'INSERT INTO moderation_enforcements (id, user_id, moderator_id, action, reason, expires_at, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
    id, userId, actorId, 'restrict', storedReason, expiresAt, 'active', createdAt);
  await recordCommentEvent(env, {
    commentId, userId, postId, action: 'restricted', category, severity, confidence: 1,
    provider: 'automated', detected: true, confirmed: true, explanation: storedReason, createdAt,
  });
  return { id, action: 'restrict', reason: storedReason, expires_at: expiresAt, status: 'active', created_at: createdAt };
}

function commentRestrictedError(restriction) {
  return new HttpError(403, 'comment_restricted',
    'Your account is temporarily restricted from commenting. You can appeal this restriction in Settings.',
    { moderation: { action: 'restricted', expires_at: restriction?.expires_at ?? null, appeal_available: true } });
}

function commentWarningError() {
  return new HttpError(422, 'comment_warning',
    'Your comment may break our community rules. Edit it before posting.',
    { moderation: { action: 'warn', editable: true } });
}

function commentBlockedError(restricted = false) {
  return new HttpError(422, 'comment_blocked',
    'This comment cannot be posted because it may violate our community rules.',
    { moderation: { action: 'block', appeal_available: Boolean(restricted) } });
}

async function insertCommentRecord(env, { id, postId, userId, body, parentId, createdAt, status, decision, reason }) {
  await run(env,
    `INSERT INTO comments
      (id, post_id, user_id, body, parent_id, created_at, moderation_status, moderation_category,
       moderation_severity, moderation_confidence, moderation_provider, moderation_reason, moderation_updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, postId, userId, body, parentId, createdAt, status,
    decision.category === 'none' ? null : decision.category,
    decision.severity === 'none' ? null : decision.severity,
    Number.isFinite(Number(decision.confidence)) ? Number(decision.confidence) : null,
    String(decision.provider ?? 'local').slice(0, 80),
    String(reason ?? decision.explanation ?? '').slice(0, 600),
    createdAt
  );
}

function commentPostRow(request, env, user, { id, postId, text, parentId, createdAt, moderationStatus = 'visible' }) {
  return {
    id,
    post_id: postId,
    user_id: user.id,
    author_id: user.id,
    username: user.username,
    display_name: user.display_name ?? user.username,
    avatar_url: user.avatar_key ? (mediaUrl(request, user.avatar_key, env) ?? '') : '',
    is_verified: Number(user.is_verified ?? 0),
    is_ai: Number(user.is_ai ?? 0),
    body: text,
    text,
    parent_id: parentId,
    created_at: createdAt,
    like_count: 0,
    liked_by_me: false,
    pinned: false,
    moderation_status: moderationStatus,
    ...(moderationStatus === 'hidden' ? { hidden: true } : null),
    ...(moderationStatus === 'pending' ? { held: true } : null),
  };
}

async function commentOwnerCanReceive(env, ownerId, commenterId, postFilter, ownerSettings) {
  if (ownerId === commenterId) return { ok: true };
  const ownerAudience = String(ownerSettings?.commentsFrom ?? 'everyone');
  const postAudience = String(postFilter?.allowFrom ?? 'everyone');
  if (ownerAudience === 'off' || postAudience === 'nobody') {
    return { ok: false, code: 'comments_disabled', message: 'Comments are turned off for this post' };
  }
  const needsFollower = ownerAudience === 'followers' || postAudience === 'followers';
  if (!needsFollower) return { ok: true };
  const follows = await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', commenterId, ownerId);
  if (!follows) return { ok: false, code: 'commenting_limited', message: 'The author has limited who can comment.' };
  return { ok: true };
}

async function savePostCommentFilters(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const post = await one(env, 'SELECT id, user_id FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!post) throw new HttpError(404, 'post_unavailable', 'This post is private or unavailable');
  if (post.user_id !== user.id) throw new HttpError(403, 'forbidden', 'Only the post owner can change comment filters');
  const current = await postCommentFilter(env, user.id, post.id);
  const hideOffensive = body.hideOffensive !== undefined ? body.hideOffensive : body.hide_offensive;
  const filterReported = body.filterReported !== undefined ? body.filterReported : body.filter_reported;
  const allowFrom = String(body.allowFrom ?? body.allow_from ?? current.allowFrom);
  if (!['everyone', 'followers', 'nobody'].includes(allowFrom)) {
    throw new HttpError(400, 'invalid_comment_filter', 'Invalid comment audience');
  }
  const next = {
    hideOffensive: typeof hideOffensive === 'boolean' ? hideOffensive : current.hideOffensive,
    filterReported: typeof filterReported === 'boolean' ? filterReported : current.filterReported,
    allowFrom,
  };
  await run(env,
    `INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    user.id, `commentFilter:${post.id}`, JSON.stringify(next), now());
  invalidateCommentCache(env, user.id);
  return json({ saved: true, filter: next });
}

async function setPostCommentsOff(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const post = await one(env, 'SELECT id, user_id FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!post) throw new HttpError(404, 'post_unavailable', 'This post is private or unavailable');
  if (post.user_id !== user.id) throw new HttpError(403, 'forbidden', 'Only the post owner can change commenting');
  const off = body.off === true || body.off === 1 || body.off === 'true';
  await run(env, 'UPDATE posts SET allow_comments = ? WHERE id = ?', off ? 0 : 1, post.id);
  return json({ saved: true, off, allow_comments: off ? 0 : 1 });
}

function hiddenReasonLabel(row, staff = false) {
  const status = String(row.moderation_status ?? '');
  if (status === 'hidden') {
    return row.moderation_category === 'hidden_word' || row.moderation_category === 'hidden_words'
      ? 'Hidden by comment filters'
      : 'Hidden by the offensive-word filter';
  }
  if (status === 'pending') return 'Held for moderation review';
  if (status === 'blocked') return 'Blocked pending moderator review';
  return staff ? String(row.moderation_category ?? 'Reviewed') : 'Hidden';
}

async function listHiddenComments(request, env, params) {
  const user = await requireUser(request, env);
  const post = await one(env, 'SELECT id, user_id, allow_comments FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!post) throw new HttpError(404, 'post_unavailable', 'This post is private or unavailable');
  const staff = await isStaffAccount(env, user.email);
  const owner = post.user_id === user.id;
  if (!staff && !owner) throw new HttpError(403, 'forbidden', 'Only the post owner or a moderator can see hidden comments');
  const statuses = staff ? ['hidden', 'pending', 'blocked'] : ['hidden'];
  const placeholders = statuses.map(() => '?').join(',');
  const rows = await all(env,
    `SELECT c.id, c.post_id, c.user_id, c.body, c.parent_id, c.created_at,
            c.moderation_status, c.moderation_category,
            COALESCE(u.username, 'unknown') AS username, u.display_name, u.avatar_key
       FROM comments c LEFT JOIN users u ON u.id = c.user_id
      WHERE c.post_id = ? AND c.deleted_at IS NULL AND c.moderation_status IN (${placeholders})
      ORDER BY c.created_at DESC, c.id DESC LIMIT 200`,
    post.id, ...statuses);
  return json({
    comments: rows.map((row) => ({
      id: row.id,
      post_id: row.post_id,
      user_id: row.user_id,
      username: row.username,
      display_name: row.display_name ?? row.username,
      avatar_url: row.avatar_key ? (mediaUrl(request, row.avatar_key, env) ?? '') : '',
      body: row.body,
      text: row.body,
      parent_id: row.parent_id ?? null,
      created_at: row.created_at,
      status: row.moderation_status,
      reason: hiddenReasonLabel(row, staff),
      can_restore: row.moderation_status === 'hidden' || staff,
    })),
  });
}

async function restoreComment(request, env, params) {
  const user = await requireUser(request, env);
  const comment = await one(env,
    `SELECT c.id, c.post_id, c.user_id, c.moderation_status, c.moderation_category, c.deleted_at, p.user_id AS post_owner
       FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?`, params.id);
  if (!comment || comment.deleted_at) throw new HttpError(404, 'not_found', 'No such comment');
  const staff = await isStaffAccount(env, user.email);
  const owner = comment.post_owner === user.id;
  if (!staff && !(owner && comment.moderation_status === 'hidden')) {
    throw new HttpError(403, 'forbidden', 'You cannot restore this comment');
  }
  const ts = now();
  const result = await run(env,
    "UPDATE comments SET moderation_status = 'visible', moderation_updated_at = ? WHERE id = ? AND deleted_at IS NULL AND moderation_status = ?",
    ts, comment.id, comment.moderation_status);
  if (!Number(result?.meta?.changes ?? 0)) throw new HttpError(409, 'already_moderated', 'This comment was already reviewed');
  await recordCommentEvent(env, {
    commentId: comment.id, userId: comment.user_id, postId: comment.post_id, action: 'restored',
    category: comment.moderation_category, explanation: staff ? 'Restored by moderator' : 'Restored by post owner',
    reviewerId: user.id, reviewNote: null, createdAt: ts,
  });
  if (staff) {
    await run(env,
      'INSERT INTO moderation_audit (id, moderator_id, target_user_id, action, reason, created_at) VALUES (?,?,?,?,?,?)',
      crypto.randomUUID(), user.id, comment.user_id, 'comment_restored',
      `Restored comment ${comment.id} on post ${comment.post_id}`, ts);
  }
  return json({ restored: true, id: comment.id });
}

// A character can have a comment before its mirrored user row is restored.
const COMMENT_AUTHORS = `LEFT JOIN users cu ON cu.id = c.user_id
  LEFT JOIN ai_characters ac ON ac.id = c.user_id`;
const VISIBLE_COMMENT = `c.deleted_at IS NULL AND COALESCE(c.moderation_status, 'visible') = 'visible' AND (
  (ac.id IS NOT NULL AND ac.active = 1) OR (ac.id IS NULL AND cu.id IS NOT NULL)
)`;
// Likes, the viewer's own like and the one pinned comment travel with every row.
const COMMENT_SELECT = `SELECT c.id, c.post_id, c.user_id, COALESCE(ac.handle, cu.username) AS username,
            COALESCE(ac.name, cu.display_name) AS display_name, COALESCE(ac.avatar_key, cu.avatar_key) AS avatar_key,
            cu.is_verified, (ac.id IS NOT NULL) AS is_ai, c.body, c.parent_id, c.created_at,
            (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS like_count,
            EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked_by_me,
            EXISTS(SELECT 1 FROM comment_pins cp WHERE cp.post_id = c.post_id AND cp.comment_id = c.id) AS pinned
       FROM comments c ${COMMENT_AUTHORS}`;

/**
 * The one read path for every comment view: feed preview, post/reel detail and
 * the Comments sheet. AI characters and people are both ordinary users in this
 * table, and replies point at their top-level parent through parent_id.
 */
async function commentRowsForPostIds(env, postIds, viewerId = null) {
  if (!postIds.length) return [];
  const placeholders = postIds.map(() => '?').join(',');
  return all(
    env,
    `${COMMENT_SELECT}
      WHERE ${VISIBLE_COMMENT} AND c.post_id IN (${placeholders})
      ORDER BY c.created_at ASC, c.id ASC`,
    viewerId ?? '',
    ...postIds
  );
}

/** One page of comments, oldest first, with the pinned comment always on top. */
async function commentPageRows(env, postId, viewerId, { limit, cursor }) {
  const pin = await one(env, 'SELECT comment_id FROM comment_pins WHERE post_id = ?', postId);
  const pinnedId = pin?.comment_id ?? '';
  const params = [viewerId ?? '', postId, pinnedId];
  let where = `${VISIBLE_COMMENT} AND c.post_id = ? AND c.id != ?`;
  if (cursor) {
    where += ' AND (c.created_at > ? OR (c.created_at = ? AND c.id > ?))';
    params.push(cursor.created_at, cursor.created_at, cursor.id);
  }
  let rows = await all(
    env,
    `${COMMENT_SELECT} WHERE ${where} ORDER BY c.created_at ASC, c.id ASC LIMIT ?`,
    ...params,
    limit + 1
  );
  const hasMore = rows.length > limit;
  if (hasMore) rows = rows.slice(0, limit);
  let pinnedRow = null;
  if (pinnedId) {
    const pinnedRows = await all(
      env,
      `${COMMENT_SELECT} WHERE ${VISIBLE_COMMENT} AND c.post_id = ? AND c.id = ? LIMIT 1`,
      viewerId ?? '',
      postId,
      pinnedId
    );
    pinnedRow = pinnedRows[0] ?? null;
  }
  return {
    rows: pinnedRow ? [pinnedRow, ...rows.filter((row) => row.id !== pinnedRow.id)] : rows,
    hasMore,
    last: rows.at(-1) ?? null,
  };
}

function commentAvatarUrl(request, env, row) {
  if (!row.avatar_key) return '';
  // Character avatars live behind the character media route.
  if (Number(row.is_ai) === 1) {
    return `${originOf(request)}/api/ai/character-media/avatar/${encodeURIComponent(row.user_id)}`;
  }
  return mediaUrl(request, row.avatar_key, env) ?? '';
}

function mapCommentRow(request, env, row) {
  return {
    id: row.id,
    post_id: row.post_id,
    user_id: row.user_id,
    author_id: row.user_id,
    username: row.username,
    display_name: row.display_name ?? row.username,
    avatar_url: commentAvatarUrl(request, env, row),
    is_verified: Number(row.is_verified ?? 0),
    is_ai: Number(row.is_ai ?? 0),
    body: row.body,
    text: row.body,
    parent_id: row.parent_id ?? null,
    created_at: row.created_at,
    like_count: Number(row.like_count ?? 0),
    liked_by_me: Boolean(Number(row.liked_by_me ?? 0)),
    pinned: Boolean(Number(row.pinned ?? 0)),
  };
}

async function commentsFor(env, postIds, request, viewerId) {
  const grouped = new Map();
  if (!postIds.length) return grouped;
  let resolvedViewer = viewerId;
  if (resolvedViewer === undefined) {
    resolvedViewer = request ? await currentUser(request, env).then((user) => user?.id ?? null).catch(() => null) : null;
  }
  const rows = await filterCommentRowsForViewer(env, resolvedViewer ?? null, await commentRowsForPostIds(env, postIds, resolvedViewer ?? null));
  for (const row of rows) {
    const list = grouped.get(row.post_id) ?? [];
    list.push(request ? mapCommentRow(request, env, row) : {
      id: row.id,
      post_id: row.post_id,
      user_id: row.user_id,
      author_id: row.user_id,
      username: row.username,
      display_name: row.display_name ?? row.username,
      avatar_url: '',
      is_verified: Number(row.is_verified ?? 0),
      is_ai: Number(row.is_ai ?? 0),
      body: row.body,
      text: row.body,
      parent_id: row.parent_id ?? null,
      created_at: row.created_at,
      like_count: Number(row.like_count ?? 0),
      liked_by_me: Boolean(Number(row.liked_by_me ?? 0)),
      pinned: Boolean(Number(row.pinned ?? 0)),
    });
    grouped.set(row.post_id, list);
  }
  return grouped;
}

// Editor data is a JSON object of at most 64 KB, stored as text on the post row.
const EDITOR_DATA_LIMIT = 64 * 1024;

function serializeEditorData(value) {
  if (value === undefined || value === null || value === '') return null;
  let object = value;
  if (typeof value === 'string') {
    try { object = JSON.parse(value); } catch { throw new HttpError(400, 'invalid_editor_data', 'Editor data must be valid JSON'); }
  }
  if (!object || typeof object !== 'object' || Array.isArray(object)) {
    throw new HttpError(400, 'invalid_editor_data', 'Editor data must be an object');
  }
  const json = JSON.stringify(object);
  if (json.length > EDITOR_DATA_LIMIT) throw new HttpError(400, 'editor_data_too_large', 'Editor data is too large');
  return json;
}

function parseEditorData(raw) {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function mapPosts(request, env, rows, viewerId) {
  const aiIds = rows.filter((row) => Number(row.is_ai) === 1).map((row) => row.id);
  const aiCharacterRows = aiIds.length
    ? await all(env, `SELECT * FROM ai_character_posts WHERE id IN (${aiIds.map(() => '?').join(',')})`, ...aiIds)
    : [];
  const aiKeysById = new Map();
  for (const post of aiCharacterRows) {
    let keys = [];
    try {
      const parsed = JSON.parse(post.media_keys || '[]');
      if (Array.isArray(parsed) && parsed.length && parsed.every((key) => typeof key === 'string')) keys = parsed;
    } catch { /* Legacy single-photo rows use media_key. */ }
    if (!keys.length && post.media_key) keys = [post.media_key];
    aiKeysById.set(post.id, keys);
  }
  // Remove missing slides before mapping. A carousel with a missing cover then
  // starts at its first photo that still exists instead of a 404 slide.
  const aiLiveKeysById = new Map();
  if (typeof env?.FILES?.head === 'function') {
    for (const [id, keys] of aiKeysById) {
      aiLiveKeysById.set(id, (await liveAiMediaKeys(env, keys)).map((item) => item.key));
    }
  }
  // AI character posts whose stored image or video was removed would draw a
  // broken card and log a 404 on Home. Drop them when R2 can answer a head.
  if (Number.isFinite(rows.length) && typeof env?.FILES?.head === 'function') {
    const alive = [];
    for (const row of rows) {
      if (Number(row.is_ai) !== 1) { alive.push(row); continue; }
      if (aiKeysById.has(row.id)) {
        const live = aiLiveKeysById.get(row.id) ?? aiKeysById.get(row.id);
        let posterExists = false;
        if (row.poster_key) {
          try { posterExists = Boolean(await env.FILES.head(row.poster_key)); } catch { posterExists = true; }
        }
        if (live.length || posterExists) alive.push(row);
        continue;
      }
      const key = row.image_key || row.poster_key || row.thumb_key;
      if (!key) { alive.push(row); continue; }
      let exists = true;
      try { exists = Boolean(await env.FILES.head(key)); } catch { exists = true; }
      if (exists) alive.push(row);
    }
    rows = alive;
  }
  const ids = rows.map((row) => row.id);
  const comments = await commentsFor(env, ids, request, viewerId ?? null);
  // The extra slides of a carousel, in the order they were picked.
  const slideRows = ids.length
    ? await all(
        env,
        `SELECT post_id, image_key, media_type, poster_key, thumb_key, preview_key
           FROM post_media WHERE post_id IN (${ids.map(() => '?').join(',')})
          ORDER BY position ASC`,
        ...ids
      )
    : [];
  const tagRows = ids.length
    ? await all(
        env,
        `SELECT t.post_id, t.x, t.y, t.tag_time, t.tag_track,
                u.id AS user_id, u.username, u.display_name, u.avatar_key, u.is_verified, u.is_private
           FROM post_tags t JOIN users u ON u.id = t.user_id
          WHERE t.post_id IN (${ids.map(() => '?').join(',')})`,
        ...ids
      )
    : [];
  const repostRows = ids.length
    ? await all(
        env,
        `SELECT r.post_id, r.user_id, r.created_at, u.username, u.avatar_key
           FROM reposts r JOIN users u ON u.id = r.user_id
          WHERE r.post_id IN (${ids.map(() => '?').join(',')})
          ORDER BY r.created_at DESC`,
        ...ids
      )
    : [];
  const repostsByPost = new Map();
  for (const repost of repostRows) {
    const list = repostsByPost.get(repost.post_id) ?? [];
    list.push({
      user_id: repost.user_id,
      username: repost.username,
      avatar_url: mediaUrl(request, repost.avatar_key, env) ?? '',
      created_at: repost.created_at,
    });
    repostsByPost.set(repost.post_id, list);
  }
  const tagsByPost = new Map();
  for (const tag of tagRows) {
    let track = [];
    try { track = JSON.parse(tag.tag_track || '[]'); } catch { track = []; }
    const list = tagsByPost.get(tag.post_id) ?? [];
    list.push({
      user_id: tag.user_id,
      username: tag.username,
      display_name: tag.display_name ?? tag.username,
      avatar_url: mediaUrl(request, tag.avatar_key) ?? '',
      is_verified: Boolean(tag.is_verified),
      is_private: Boolean(tag.is_private),
      x: Number(tag.x ?? 0.5),
      y: Number(tag.y ?? 0.5),
      time: Number(tag.tag_time ?? 0),
      track: Array.isArray(track) ? track : [],
    });
    tagsByPost.set(tag.post_id, list);
  }
  const slidesByPost = new Map();
  for (const slide of slideRows) {
    const list = slidesByPost.get(slide.post_id) ?? [];
    list.push({
      image_key: slide.image_key,
      image_url: mediaUrl(request, slide.image_key, env),
      media_type: slide.media_type ?? 'image',
      poster_key: slide.poster_key ?? null,
      poster_url: mediaUrl(request, slide.poster_key, env),
      thumb_key: slide.thumb_key ?? null,
      thumb_url: mediaUrl(request, slide.thumb_key, env),
      preview_key: slide.preview_key ?? null,
      preview_url: mediaUrl(request, slide.preview_key, env),
    });
    slidesByPost.set(slide.post_id, list);
  }
  // Character posts mirrored into the regular profile table keep their extra
  // photos in ai_character_posts, not post_media. Preserve their ordered
  // character-media URLs in every regular post response as well.
  const characterIds = rows.filter((row) => Number(row.is_ai) === 1 && !slidesByPost.has(row.id)).map((row) => row.id);
  for (const id of characterIds) {
    const keys = aiLiveKeysById.get(id) ?? aiKeysById.get(id) ?? [];
    if (keys.length > 1) {
      slidesByPost.set(id, keys.slice(1).map((_, index) => ({
        image_key: null,
        image_url: `${originOf(request)}/api/ai/character-media/post/${encodeURIComponent(id)}/${index + 1}`,
        media_type: 'image', poster_key: null, poster_url: null,
        thumb_key: null, thumb_url: null, preview_key: null, preview_url: null,
      })));
    }
  }
  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    username: row.username,
    avatar_key: row.avatar_key ?? null,
    avatar_url: mediaUrl(request, row.avatar_key, env),
    is_verified: Number(row.is_verified ?? 0),
    is_ai: Number(row.is_ai ?? 0),
    image_key: row.image_key,
    // AI character posts serve slide 1 through the same public character-media
    // route as the extra carousel slides. The raw /media/ key URL made web
    // clients take the auth-header fetch path for slide 1 only, leaving the
    // first slide blank while the other slides loaded normally.
    image_url: Number(row.is_ai) === 1
      ? `${originOf(request)}/api/ai/character-media/post/${encodeURIComponent(row.id)}/0`
      : mediaUrl(request, row.image_key, env),
    poster_key: row.poster_key ?? null,
    poster_url: mediaUrl(request, row.poster_key, env),
    // The 320 px and 1080 px copies. Null on rows made before the engine, so
    // the app keeps using image_url for those.
    thumb_key: row.thumb_key ?? null,
    // Keep the first-slide placeholder on the same public character-media
    // route too, so web clients never use the auth-header image fetch there.
    thumb_url: Number(row.is_ai) === 1
      ? `${originOf(request)}/api/ai/character-media/post/${encodeURIComponent(row.id)}/0`
      : mediaUrl(request, row.thumb_key, env),
    preview_key: row.preview_key ?? null,
    preview_url: mediaUrl(request, row.preview_key, env),
    // The smaller H.264 video copy (Data Saver), when one was stored.
    low_key: row.low_key ?? null,
    low_url: mediaUrl(request, row.low_key, env),
    media_type: row.media_type ?? 'image',
    // What the device measured and what it did to the file.
    media: {
      mime_type: row.mime_type ?? null,
      original_bytes: row.original_bytes === null || row.original_bytes === undefined ? null : Number(row.original_bytes),
      optimized_bytes: row.optimized_bytes === null || row.optimized_bytes === undefined ? null : Number(row.optimized_bytes),
      original_width: row.original_width ?? null,
      original_height: row.original_height ?? null,
      optimized_width: row.optimized_width ?? null,
      optimized_height: row.optimized_height ?? null,
      duration_ms: row.duration_ms ?? null,
      frame_rate: row.frame_rate === null || row.frame_rate === undefined ? null : Number(row.frame_rate),
      compression_format: row.compression_format ?? null,
      quality: row.quality ?? null,
      upload_status: row.upload_status ?? 'ready',
    },
    caption: row.caption ?? '',
    title: row.title ?? null,
    link_url: row.link_url ?? null,
    linked_post_id: row.linked_post_id ?? null,
    location_id: row.location_id ?? null,
    location_name: row.location_name ?? null,
    tags: row.tags ?? '',
    audio: (() => {
      const audioId = row.audio_track_id ?? (row.media_type === 'video' ? `audio-original-${row.username}` : null);
      if (!audioId) return null;
      const original = !row.audio_track_id || /^orig_|^audio-original-/.test(String(row.audio_track_id));
      return {
        id: audioId,
        name: original ? 'Original audio' : (row.audio_title ?? ''),
        artist: row.audio_artist ?? row.username,
        artwork_url: row.audio_artwork_url ?? null,
        preview_url: row.audio_source_key ? mediaUrl(request, row.audio_source_key, env) : null,
        start_at: Number(row.audio_start_at ?? 0) || 0,
        duration: row.audio_duration === null || row.audio_duration === undefined ? null : Number(row.audio_duration),
        video_volume: row.video_volume === null || row.video_volume === undefined ? 1 : Number(row.video_volume),
        music_volume: row.music_volume === null || row.music_volume === undefined ? 1 : Number(row.music_volume),
        music_muted: Number(row.music_muted ?? 0) === 1,
      };
    })(),
    editor_data: parseEditorData(row.editor_data),
    has_editor_template: hasPublicEditorTemplate(row),
    created_at: row.created_at,
    // The app covers this post until the viewer taps it.
    sensitive: (row.moderation_status ?? 'approved') === 'sensitive',
    allow_downloads: row.allow_downloads === null || row.allow_downloads === undefined ? 1 : Number(row.allow_downloads),
    audience: row.audience ?? 'EVERYONE',
    allow_comments: row.allow_comments === null || row.allow_comments === undefined ? 1 : Number(row.allow_comments),
    allow_reuse: row.allow_reuse === null || row.allow_reuse === undefined ? 0 : Number(row.allow_reuse),
    content_disclosure: row.content_disclosure === 'own_brand' || row.content_disclosure === 'third_party' ? row.content_disclosure : 'none',
    ai_generated: Number(row.ai_generated ?? 0) === 1 ? 1 : 0,
    subscriber_preview_seconds: Math.max(0, Number(row.subscriber_preview_seconds ?? 0) || 0),
    like_count: Number(row.like_count ?? 0),
    view_count: Number(row.view_count ?? 0),
    liked_by_me: Boolean(row.liked_by_me),
    saved_by_me: Boolean(row.saved_by_me),
    repost_count: (repostsByPost.get(row.id) ?? []).length,
    reposted_by_me: row.reposter_id
      ? String(row.reposter_id) === String(viewerId ?? '')
      : (repostsByPost.get(row.id) ?? []).some((repost) => String(repost.user_id) === String(viewerId ?? '')),
    reposted_by: row.reposter_id
      ? {
          id: row.reposter_id,
          username: row.reposter_username,
          avatar_url: mediaUrl(request, row.reposter_avatar_key, env) ?? '',
          reposted_at: row.reposted_at,
        }
      : null,
    comments: Number(row.allow_comments ?? 1) === 0 ? [] : (comments.get(row.id) ?? []),
    // Empty for a single photo; one row per extra slide for a carousel.
    carousel: slidesByPost.get(row.id) ?? [],
    // Position, show time and movement keyframes for each tagged account.
    tagged_users: tagsByPost.get(row.id) ?? [],
  }));
}

async function postPayload(request, env, postId, viewerId) {
  const row = await one(env, `${POST_SELECT} AND p.id = ?`, ...postSelectParams(viewerId), postId);
  if (!row) throw new HttpError(404, 'post_unavailable', 'This post is private or unavailable');
  return (await mapPosts(request, env, [row], viewerId))[0];
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const [createdAt, id] = atob(cursor).split('|');
    return { createdAt, id };
  } catch {
    return null;
  }
}

function encodeCursor(createdAt, id) {
  return btoa(`${createdAt}|${id}`);
}

/** Profile grid cursor: pinned rows sort by pinned_at, then all rows by created_at. */
function encodeProfileGridCursor(row) {
  return btoa(JSON.stringify({ v: 2, createdAt: row.created_at, id: row.id, pinnedAt: row.pinned_at ?? null }));
}

function decodeProfileGridCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(atob(cursor));
    if (parsed?.v === 2 && typeof parsed.createdAt === 'string' && typeof parsed.id === 'string') {
      return {
        createdAt: parsed.createdAt,
        id: parsed.id,
        pinnedAt: typeof parsed.pinnedAt === 'string' && parsed.pinnedAt ? parsed.pinnedAt : null,
      };
    }
  } catch { /* older cursor format */ }
  const old = decodeCursor(cursor);
  if (old?.createdAt && old?.id) return { createdAt: old.createdAt, id: old.id, pinnedAt: null };
  return null;
}

/** Home cursor for signed-in views: unseen/seen group plus the last post key. */
function decodeSeenCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(atob(cursor));
    if (parsed?.v === 3 && typeof parsed.createdAt === 'string' && typeof parsed.id === 'string') {
      return { seen: Boolean(parsed.seen), createdAt: parsed.createdAt, id: parsed.id };
    }
  } catch { /* older cursor format */ }
  const old = decodeCursor(cursor);
  if (old?.createdAt && old?.id) return { seen: false, createdAt: old.createdAt, id: old.id };
  return null;
}

let fcmAccessToken = { value: null, expires: 0 };

function base64UrlEncode(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replaceAll('+', '-').replaceAll('/', '_');
}

function pemBytes(pem) {
  const body = String(pem).replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  return Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
}

async function getFcmAccessToken(serviceAccount) {
  if (fcmAccessToken.value && fcmAccessToken.expires > Date.now() + 60_000) {
    return fcmAccessToken.value;
  }
  const issued = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64UrlEncode(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: issued,
    exp: issued + 3600,
  }));
  const unsigned = header + '.' + claims;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemBytes(serviceAccount.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned));
  const assertion = unsigned + '.' + base64UrlEncode(new Uint8Array(signature));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.access_token) {
    throw new Error('FCM OAuth token request failed: ' + (result.error ?? response.status));
  }
  fcmAccessToken = {
    value: result.access_token,
    expires: Date.now() + Number(result.expires_in ?? 3600) * 1000,
  };
  return fcmAccessToken.value;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Expo push tokens are issued by Expo; everything else is a native FCM token. */
function isExpoPushToken(token) {
  return /^Expo(nent)?PushToken\[/.test(String(token ?? ''));
}

/** Removes one dead token, so later sends do not retry it. */
async function dropPushToken(env, userId, token) {
  await run(env, 'DELETE FROM push_tokens WHERE user_id = ? AND token = ?', userId, token).catch(() => {});
}

/** Expo push service: it relays the message to FCM or APNs for this project. */
async function sendExpoPush(env, userId, tokens, body, data) {
  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(
      tokens.map((to) => ({
        to,
        title: 'Esogram',
        body,
        data,
        sound: 'default',
        priority: 'high',
        channelId: 'default',
      }))
    ),
  });
  const result = await response.json().catch(() => ({}));
  const tickets = Array.isArray(result?.data) ? result.data : [];
  await Promise.all(
    tickets.map(async (ticket, index) => {
      // A token from an uninstalled app must go; other errors are transient.
      if (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered') {
        await dropPushToken(env, userId, tokens[index]);
      }
    })
  );
}

/** Firebase Cloud Messaging HTTP v1. Needs the service-account secret. */
async function sendFcmPush(env, userId, tokens, body, data) {
  if (!env.FCM_SERVICE_ACCOUNT_JSON) return;
  const serviceAccount = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON);
  const projectId = env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
  if (!projectId) return;
  const accessToken = await getFcmAccessToken(serviceAccount);
  const endpoint =
    'https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/messages:send';
  await Promise.all(
    tokens.map(async (token) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + accessToken,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: 'Esogram', body },
            // Every value must be a string for FCM data messages.
            data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value ?? '')])),
            android: { priority: 'high', notification: {
              channelId: data.screen === 'chat' ? 'messages' : 'default',
              sound: 'default',
            } },
            apns: { payload: { aps: { sound: 'default', badge: 1 } } },
          },
        }),
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        if (detail?.error?.details?.some?.((item) =>
          item?.['@type'] === 'type.googleapis.com/google.firebase.fcm.v1.FcmError' && item.errorCode === 'UNREGISTERED')) {
          await dropPushToken(env, userId, token);
        } else {
          console.error('FCM rejected push', response.status, typeof detail?.error?.status === 'string' ? detail.error.status : '');
        }
      }
    })
  );
}

/**
 * Push delivery for one notification. Expo tokens go through the Expo push
 * service; native FCM tokens go straight to Firebase. A missing Firebase
 * secret turns off only the FCM half, so an Expo token still arrives.
 */
const NOTIFICATION_WHITELIST = new Set(['like', 'comment', 'comment_reply', 'comment_like', 'follow', 'like_reel', 'reel_like', 'repost']);
const DM_NOTIFICATION_TYPES = new Set(['message', 'message_request_accepted', 'story_like', 'story_reply']);
const ALLOWED_NOTIFICATION_TYPES = new Set([...NOTIFICATION_WHITELIST, ...DM_NOTIFICATION_TYPES, 'moderation_removed']);

function isAllowedNotificationType(type) {
  return ALLOWED_NOTIFICATION_TYPES.has(String(type ?? '').toLowerCase());
}

/** Activity toggles and per-kind mute choices stop delivery before the row is written. */
async function notificationDisabledBySettings(env, userId, actorId, type) {
  if (DM_NOTIFICATION_TYPES.has(type) || !NOTIFICATION_WHITELIST.has(type)) return false;
  const keys = { likes: ['like', 'like_reel', 'reel_like'], comments: ['comment'], commentReplies: ['comment_reply'], commentLikes: ['comment_like'], followers: ['follow'] };
  try {
    const rows = await all(env, "SELECT key,value FROM user_settings WHERE user_id=? AND key IN ('notificationSettings','notificationDisabledKinds')", userId);
    const values = Object.fromEntries(rows.map((row) => {
      try { return [row.key, JSON.parse(row.value)]; } catch { return [row.key, row.value]; }
    }));
    if (Array.isArray(values.notificationDisabledKinds) && values.notificationDisabledKinds.includes(type)) return true;
    const settings = values.notificationSettings;
    if (!settings || typeof settings !== 'object') return false;
    const field = Object.keys(keys).find((key) => keys[key].includes(type));
    if (!field) return false;
    const value = settings[field];
    if (field === 'likes' && value === 'following') {
      const follows = await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id=? AND following_id=?', userId, actorId);
      return !follows;
    }
    return value === false || value === 'off';
  } catch { return false; }
}

async function sendPush(env, userId, actorId, type, postId = null, extra = {}) {
  try {
    type = String(type ?? '').toLowerCase();
    if (!isAllowedNotificationType(type)) return;
    const rows = await all(env, `SELECT pt.token FROM push_tokens pt WHERE pt.user_id = ?
      AND (pt.session_id IS NULL OR EXISTS (SELECT 1 FROM auth_sessions s WHERE s.id = pt.session_id
        AND s.revoked_at IS NULL AND datetime(s.last_active_at) > datetime('now','-90 days')))`, userId);
    const tokens = rows.map((row) => row.token).filter(Boolean);
    if (!tokens.length) return;
    const [actor, recipient] = await Promise.all([
      one(env, 'SELECT username FROM users WHERE id = ?', actorId),
      one(env, 'SELECT firebase_uid FROM users WHERE id = ?', userId),
    ]);
    const handle = actor?.username ? '@' + actor.username : 'Someone';
    const body =
      type === 'moderation_removed'
        ? 'Your content was removed. Open Activity to see why.'
        : type === 'story_reply'
        ? handle + ' replied to your story'
        : type === 'story_like'
          ? handle + ' liked your story'
        : type === 'message'
        ? handle + ' sent you a message'
        : type === 'like' || type === 'like_reel' || type === 'reel_like'
          ? handle + ' liked your post'
          : type === 'comment'
            ? handle + ' commented on your post'
            : type === 'comment_reply'
              ? handle + ' replied to your comment'
              : type === 'comment_like'
                ? handle + ' liked your comment'
                : type === 'follow' ? handle + ' started following you'
                : type === 'repost' ? handle + ' reposted your post'
                : type === 'message_request_accepted' ? handle + ' accepted your message request'
                : handle + ' sent you an update';
    // Keep the old fields for installed clients. The new pair only names known screens.
    const commentsType = type === 'comment' || type === 'comment_reply' || type === 'comment_like';
    const screen = extra.threadId ? 'chat'
      : commentsType || extra.target === 'comments' ? 'comments'
      : postId ? 'post' : type === 'follow' && actor?.username ? 'profile' : 'activity';
    const id = extra.threadId || postId || extra.storyId || (screen === 'profile' ? actor.username : '') || extra.notificationId || '';
    const data = {
      type, id, screen, actorId,
      postId: postId ?? '',
      ...(recipient?.firebase_uid ? { recipientUid: recipient.firebase_uid } : null),
      ...(extra.notificationId ? { eventId: extra.notificationId } : null),
      ...(screen === 'profile' ? { username: actor.username } : null),
      ...(extra.threadId ? { threadId: extra.threadId } : null),
      ...(extra.storyId ? { storyId: extra.storyId } : null),
      ...(extra.commentId ? { commentId: extra.commentId } : null),
      ...(extra.target ? { target: extra.target } : null),
    };
    const expoTokens = tokens.filter(isExpoPushToken);
    const fcmTokens = tokens.filter((token) => !isExpoPushToken(token));
    await Promise.all([
      expoTokens.length ? sendExpoPush(env, userId, expoTokens, body, data) : null,
      fcmTokens.length ? sendFcmPush(env, userId, fcmTokens, body, data) : null,
    ]);
  } catch (err) {
    // Push delivery must never make a successful like/comment/message fail.
    console.error('push delivery failed', String(err?.message ?? err));
  }
}

/** Execution context of each in-flight request, so work can outlive it. */
const requestContexts = new WeakMap();

/**
 * Runs a promise after the response goes out. `waitUntil` keeps the isolate
 * alive for the push; without a context (tests) it still runs, unawaited, so a
 * slow provider never slows the comment, follow or message that caused it.
 */
function inBackground(request, work) {
  const settled = Promise.resolve(work).catch((err) => {
    console.error('background work failed', String(err?.message ?? err));
  });
  const ctx = requestContexts.get(request);
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(settled);
    return;
  }
  void settled;
}

/**
 * Writes the notification row now, then sends the push after the response.
 * The row is what the in-app list reads; the push is best effort.
 */
async function notify(request, env, userId, actorId, type, postId = null, extra = {}) {
  if (!userId || userId === actorId) return;
  type = String(type ?? '').toLowerCase();
  if (!isAllowedNotificationType(type)) return;
  if (await notificationDisabledBySettings(env, userId, actorId, type)) return;
  const notificationId = crypto.randomUUID();
  const commentId = extra.commentId ?? null;
  if (commentId) {
    await run(
      env,
      'INSERT INTO notifications (id, user_id, actor_id, type, post_id, comment_id, created_at, thread_id) VALUES (?,?,?,?,?,?,?,?)',
      notificationId, userId, actorId, type, postId, commentId, now(), extra.threadId ?? null
    );
  } else {
    await run(
      env,
      'INSERT INTO notifications (id, user_id, actor_id, type, post_id, created_at, thread_id) VALUES (?,?,?,?,?,?,?)',
      notificationId, userId, actorId, type, postId, now(), extra.threadId ?? null
    );
  }
  inBackground(request, sendPush(env, userId, actorId, type, postId, { ...extra, notificationId }));
}

/* -------------------------------------------------------------------------- */
/* Handlers                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Health plus a key inventory: which bindings and secrets this deployment can
 * see. Booleans only; values are never echoed, so it is safe to poll after
 * adding a secret to confirm it reached the Worker.
 */
async function health(_request, env) {
  if (new URL(_request.url).searchParams.get('migration') === 'post-audio') {
    return json(await one(env, 'SELECT pending - remaining AS backfilled, remaining FROM post_audio_migration WHERE version = 1'));
  }
  return json({
    ok: true,
    service: 'esogram-api',
    time: now(),
    keys: {
      db: Boolean(env.DB),
      files: Boolean(env.FILES),
      firebase_project: Boolean(env.FIREBASE_PROJECT_ID),
      audius_api_key: Boolean(env.AUDIUS_API_KEY),
      serpapi: Boolean(env.SERPAPI_API_KEY),
      apify: Boolean(env.APIFY_TOKEN),
      gallery_dl: Boolean(String(env.GALLERY_DL_URL ?? '').trim() && String(env.GALLERY_DL_TOKEN ?? '').trim()),
      stream_api_token: Boolean(env.CLOUDFLARE_STREAM_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID),
      images_binding: Boolean(env.IMAGES),
      google_drive: Boolean(env.GOOGLE_DRIVE_CLIENT_ID && env.GOOGLE_DRIVE_CLIENT_SECRET && String(env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY || '').length >= 32),
      fcm_service_account: Boolean(env.FCM_SERVICE_ACCOUNT_JSON),
      // AI safety scan: media is scanned only when both flags below are true.
      sightengine: Boolean(env.SIGHTENGINE_API_USER && env.SIGHTENGINE_API_SECRET),
      ai_moderation_enabled: String(env.AI_MODERATION_ENABLED ?? '').toLowerCase() === 'true',
      openai: Boolean(env.OPENAI_API_KEY),
      ai_comment_media: Boolean(env.GEMINI_API_KEY),
      workers_ai: Boolean(env.AI),
      // Contact verification: true only when a send can really leave.
      sms: Boolean(
        env.TWILIO_ACCOUNT_SID &&
          (env.TWILIO_AUTH_TOKEN || (env.TWILIO_API_KEY && env.TWILIO_API_SECRET)) &&
          (env.TWILIO_FROM || env.TWILIO_MESSAGING_SERVICE_SID)
      ),
      email_brevo: Boolean(env.BREVO_API_KEY && env.MAIL_FROM),
      email_resend: Boolean(env.RESEND_API_KEY && env.MAIL_FROM),
      support_email_webhook: Boolean(env.RESEND_WEBHOOK_SECRET),
    },
  });
}

const AUDIUS_API_BASE = 'https://api.audius.co/v1';
const AUDIUS_FALLBACK_BASES = [
  'https://discoveryprovider.audius.co/v1',
  'https://api.audius.co/v1',
];

// Isolate-local, bounded caches. Never cache errors or audio bytes here.
const audiusCatalogue = new Map();
const audiusCataloguePending = new Map();
const audiusStreamTargets = new Map();

function freshAudiusEntry(cache, key) {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expires > Date.now()) return entry.value;
  cache.delete(key);
  return undefined;
}

function rememberAudiusEntry(cache, key, value, ttl) {
  cache.delete(key);
  if (cache.size >= 128) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expires: Date.now() + ttl });
}

async function cachedAudiusCatalogue(env, pathname, params) {
  // Preserve the production configuration check even when the data is cached.
  if (!env.AUDIUS_API_KEY) return audiusRequest(env, pathname, params);
  const key = audiusUrl(AUDIUS_API_BASE, pathname, params);
  const cached = freshAudiusEntry(audiusCatalogue, key);
  if (cached !== undefined) return cached;
  const pending = audiusCataloguePending.get(key);
  if (pending) return pending;
  const load = audiusRequest(env, pathname, params).then((data) => {
    if (Array.isArray(data)) {
      rememberAudiusEntry(audiusCatalogue, key, data, pathname === '/tracks/trending' ? 120_000 : 30_000);
    }
    return data;
  }).finally(() => audiusCataloguePending.delete(key));
  audiusCataloguePending.set(key, load);
  return load;
}

function audiusUrl(base, pathname, params, appName = false) {
  const url = new URL(`${base}${pathname}`);
  if (appName) url.searchParams.set('app_name', 'esogram');
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/** Calls Audius from the Worker so the API key never reaches the app bundle. */
async function audiusRequest(env, pathname, params = {}) {
  if (!env.AUDIUS_API_KEY) {
    throw new HttpError(503, 'music_not_configured', 'Audius music is not configured on the server');
  }
  // The keyed gateway can rate-limit search calls while public discovery nodes
  // still answer. Try the keyed call, then the keyless public endpoints.
  const attempts = [{ base: AUDIUS_API_BASE, key: env.AUDIUS_API_KEY, appName: false }];
  for (const base of AUDIUS_FALLBACK_BASES) attempts.push({ base, key: '', appName: true });
  let lastStatus = 0;
  let reached = false;
  for (const attempt of attempts) {
    let response;
    try {
      response = await fetch(audiusUrl(attempt.base, pathname, params, attempt.appName), {
        headers: { Accept: 'application/json', ...(attempt.key ? { 'x-api-key': attempt.key } : {}) },
      });
    } catch {
      continue;
    }
    reached = true;
    lastStatus = response.status;
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      continue;
    }
    const payload = await response.json().catch(() => null);
    if (!payload || payload.data === undefined) continue;
    return payload.data;
  }
  if (!reached) throw new HttpError(502, 'music_unavailable', 'Audius could not be reached');
  if (lastStatus === 429) throw new HttpError(429, 'music_rate_limited', 'Audius is busy. Try again shortly.');
  throw new HttpError(502, 'music_upstream_error', 'Audius could not complete the music request');
}

function mapAudiusTrack(track) {
  const artwork = track.artwork ?? {};
  const avatar = track.user?.profile_picture ?? {};
  return {
    id: String(track.id),
    name: String(track.title ?? 'Untitled'),
    artist: String(track.user?.name ?? track.user?.handle ?? 'Unknown artist'),
    artworkUrl:
      artwork['480x480'] ?? artwork['150x150'] ?? artwork['1000x1000'] ??
      avatar['480x480'] ?? avatar['150x150'] ?? avatar['1000x1000'] ?? null,
    duration: Number(track.duration ?? 0),
  };
}

/** Real Esogram post counts for the returned catalogue tracks. */
async function withMusicPostCounts(env, tracks) {
  if (!env?.DB || !tracks.length) return tracks;
  try {
    const ids = [...new Set(tracks.map((track) => track.id))];
    const rows = await all(
      env,
      `SELECT audio_track_id, COUNT(*) AS posts_count FROM posts
        WHERE deleted_at IS NULL AND audio_track_id IN (${ids.map(() => '?').join(',')})
        GROUP BY audio_track_id`,
      ...ids
    );
    const counts = new Map(rows.map((row) => [String(row.audio_track_id), Number(row.posts_count ?? 0)]));
    return tracks.map((track) => ({ ...track, postsCount: counts.get(track.id) ?? 0 }));
  } catch {
    return tracks;
  }
}

/** Music embedded in AI character video posts; it works even without an Audius key. */
async function aiCharacterMusicTracks(request, env, limit = 25, query = '') {
  if (!env?.DB) return [];
  try {
    const q = String(query ?? '').trim().slice(0, 80);
    const rows = await all(env,
      `SELECT p.id, p.audio_title, p.audio_artist, p.duration_ms, u.username, u.avatar_key
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.deleted_at IS NULL AND p.media_type = 'video'
          AND COALESCE(p.image_key, '') <> ''
          AND COALESCE(p.moderation_status, 'approved') = 'approved'
          AND COALESCE(p.audience, 'EVERYONE') = 'EVERYONE'
          AND COALESCE(u.is_ai, 0) = 1
          AND (COALESCE(p.audio_track_id, '') = '' OR p.audio_track_id LIKE 'audio-original-%')
          AND EXISTS (SELECT 1 FROM ai_characters c WHERE c.id = p.user_id AND c.active = 1)
          ${q ? "AND (COALESCE(p.audio_title, '') LIKE ? OR COALESCE(p.audio_artist, '') LIKE ? OR u.username LIKE ?)" : ''}
        ORDER BY (COALESCE(p.audio_title, '') <> '' AND lower(p.audio_title) <> 'original audio') DESC, p.created_at DESC
        LIMIT ?`,
      ...(q ? [`%${q}%`, `%${q}%`, `%${q}%`] : []), limit);
    const seen = new Set();
    const tracks = [];
    for (const row of rows) {
      const id = `audio-original-${row.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const title = String(row.audio_title ?? '').trim();
      const artist = String(row.audio_artist ?? '').trim();
      const duration = Number(row.duration_ms ?? 0);
      tracks.push({
        id,
        name: !title || /^original audio$/i.test(title) ? 'Original audio' : title,
        artist: artist || row.username || 'AI character',
        artworkUrl: row.avatar_key ? (mediaUrl(request, row.avatar_key, env) ?? null) : null,
        duration: duration > 0 ? Math.max(1, Math.round(duration / 1000)) : 15,
        postsCount: 1,
      });
    }
    return tracks;
  } catch {
    return [];
  }
}

/**
 * Put AI character sounds and Audius tracks in the same list. Each Audius row
 * is followed by one AI row so both catalogues show on the first page instead
 * of the AI rows pushing every Audius row past the limit.
 */
function mergeMusicCatalog(aiTracks, audiusTracks, limit) {
  const seen = new Set();
  const merged = [];
  const add = (track) => {
    if (!track?.id || seen.has(track.id) || merged.length >= limit) return false;
    seen.add(track.id);
    merged.push(track);
    return true;
  };
  if (!aiTracks.length) {
    for (const track of audiusTracks) add(track);
    return merged;
  }
  let aiIndex = 0;
  let audiusIndex = 0;
  // Lead with up to 3 AI/Esogram tracks before mixing in Audius.
  while (aiIndex < aiTracks.length && merged.length < Math.min(3, limit)) {
    add(aiTracks[aiIndex++]);
  }
  while (merged.length < limit && (aiIndex < aiTracks.length || audiusIndex < audiusTracks.length)) {
    if (audiusIndex < audiusTracks.length) add(audiusTracks[audiusIndex++]);
    if (merged.length < limit && aiIndex < aiTracks.length) add(aiTracks[aiIndex++]);
  }
  return merged;
}

async function musicTrending(request, env) {
  const url = new URL(request.url);
  const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit') ?? 25), 30));
  const genre = String(url.searchParams.get('genre') ?? '').trim().slice(0, 80);
  const rawOffset = Number(url.searchParams.get('offset') ?? 0);
  const offset = Number.isSafeInteger(rawOffset) ? Math.min(Math.max(rawOffset, 0), 10000) : 0;
  const aiTracks = await aiCharacterMusicTracks(request, env, limit);
  if (!env.AUDIUS_API_KEY) {
    return json({ tracks: await withMusicPostCounts(env, aiTracks), audiusConfigured: false });
  }
  const data = await cachedAudiusCatalogue(env, '/tracks/trending', { limit, genre, offset });
  const tracks = (Array.isArray(data) ? data : []).map(mapAudiusTrack);
  const merged = !genre && offset === 0 ? mergeMusicCatalog(aiTracks, tracks, limit) : tracks.slice(0, limit);
  return json({ tracks: await withMusicPostCounts(env, merged), audiusConfigured: true });
}

async function autoMusicRecommendations(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => null);
  if (!body || !['image', 'video'].includes(body.mediaType)) {
    throw new HttpError(400, 'invalid_music_context', 'Choose an image or video context');
  }
  const result = await recommendAutoMusic(env.DB, user.id, body, async () => {
    const pages = await Promise.allSettled([0, 30].map((offset) =>
      cachedAudiusCatalogue(env, '/tracks/trending', { limit: 30, offset })));
    const available = pages.flatMap((page) => page.status === 'fulfilled' && Array.isArray(page.value) ? page.value : []);
    if (!available.length && pages[0].status === 'rejected') throw pages[0].reason;
    const tracks = available.filter((track) => track?.id && track.title && track.duration > 0).map((track) => ({
      ...mapAudiusTrack(track),
      durationSec: Number(track.duration),
      title: String(track.title),
      dominantMood: typeof track.mood === 'string' ? track.mood : undefined,
      tags: [track.genre, ...(typeof track.tags === 'string' ? track.tags.split(',').slice(0, 8) : [])].filter(Boolean),
      playCount: Number(track.play_count) || 0,
    }));
    return withMusicPostCounts(env, tracks);
  });
  return json(result);
}

async function autoMusicDismissed(request, env) {
  const user = await requireUser(request, env);
  const dismissal = readAutoMusicDismissal(await request.json().catch(() => null));
  if (!dismissal) throw new HttpError(400, 'invalid_music_track', 'Enter a valid audio ID');
  await saveAutoMusicDismissal(env.DB, user.id, dismissal);
  return json({ ok: true });
}

async function musicTrackSearch(request, env) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get('q') ?? '').trim().slice(0, 120);
  if (!query) return json({ tracks: [] });
  const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit') ?? 25), 30));
  const rawOffset = Number(url.searchParams.get('offset') ?? 0);
  const offset = Number.isSafeInteger(rawOffset) ? Math.min(Math.max(rawOffset, 0), 10000) : 0;
  const aiTracks = await aiCharacterMusicTracks(request, env, limit, query);
  if (!env.AUDIUS_API_KEY) {
    return json({ tracks: await withMusicPostCounts(env, aiTracks), audiusConfigured: false });
  }
  const data = await cachedAudiusCatalogue(env, '/tracks/search', { query, limit, offset });
  const tracks = (Array.isArray(data) ? data : []).map(mapAudiusTrack);
  const merged = offset === 0 ? mergeMusicCatalog(aiTracks, tracks, limit) : tracks.slice(0, limit);
  return json({ tracks: await withMusicPostCounts(env, merged), audiusConfigured: true });
}


/* Audius precomputed waveform envelope. Cache successful envelopes per Worker isolate. */
const audiusWaveformCache = new Map();

function readWaveformNumbers(value, depth = 0) {
  if (depth > 5 || value == null) return [];
  if (Array.isArray(value)) {
    if (value.length && value.every((item) => typeof item === 'number' && Number.isFinite(item))) return value;
    if (value.length && value.every((item) => item && typeof item === 'object')) {
      const rows = value.map((item) => Number(item.peak ?? item.amplitude ?? item.value ?? item.max ?? item.rms));
      if (rows.some(Number.isFinite)) return rows.filter(Number.isFinite);
    }
    return [];
  }
  if (typeof value !== 'object') return [];
  for (const key of ['peaks', 'waveform', 'samples', 'amplitudes', 'values', 'data', 'envelope']) {
    const found = readWaveformNumbers(value[key], depth + 1);
    if (found.length) return found;
  }
  return [];
}

function normalizeAudiusWaveform(raw, count = 160) {
  const values = readWaveformNumbers(raw).map((value) => Math.abs(Number(value))).filter(Number.isFinite);
  if (!values.length) return [];
  const maximum = values.reduce((largest, value) => Math.max(largest, value), 0);
  if (!(maximum > 0)) return [];
  const peaks = [];
  for (let index = 0; index < count; index += 1) {
    const from = Math.floor(index * values.length / count);
    const to = Math.max(from + 1, Math.floor((index + 1) * values.length / count));
    let peak = 0;
    for (let cursor = from; cursor < Math.min(values.length, to); cursor += 1) peak = Math.max(peak, values[cursor]);
    peaks.push(Math.max(0, Math.min(1, peak / maximum)));
  }
  return peaks;
}

async function musicTrackWaveform(_request, env, { id }) {
  const trackId = String(id ?? '').trim().slice(0, 180);
  if (!trackId || trackId.startsWith('audio-original-')) {
    return json({ trackId, available: false, peaks: [] });
  }
  const cached = freshAudiusEntry(audiusWaveformCache, trackId);
  if (cached !== undefined) return json(cached);

  const attempts = [
    { base: AUDIUS_API_BASE, key: env.AUDIUS_API_KEY ?? '', appName: !env.AUDIUS_API_KEY },
    ...AUDIUS_FALLBACK_BASES.map((base) => ({ base, key: '', appName: true })),
  ];
  let foundTrack = false;
  for (const attempt of attempts) {
    let response;
    try {
      response = await fetch(audiusUrl(
        attempt.base,
        `/tracks/${encodeURIComponent(trackId)}/waveform`,
        {},
        attempt.appName
      ), {
        headers: { Accept: 'application/json', ...(attempt.key ? { 'x-api-key': attempt.key } : {}) },
      });
    } catch {
      continue;
    }
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      continue;
    }
    foundTrack = true;
    const payload = await response.json().catch(() => null);
    const peaks = normalizeAudiusWaveform(payload?.data ?? payload);
    if (peaks.length) {
      const result = { trackId, available: true, peaks };
      rememberAudiusEntry(audiusWaveformCache, trackId, result, 30 * 24 * 60 * 60 * 1000);
      return json(result);
    }
  }

  const result = { trackId, available: false, peaks: [], reason: foundTrack ? 'waveform_unavailable' : 'not_generated' };
  rememberAudiusEntry(audiusWaveformCache, trackId, result, 60_000);
  return json(result);
}

async function musicArtistSearch(request, env) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get('q') ?? '').trim().slice(0, 120);
  if (!query) return json({ artists: [] });
  const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit') ?? 20), 30));
  const data = await cachedAudiusCatalogue(env, '/users/search', { query, limit });
  return json({
    artists: (Array.isArray(data) ? data : []).map((artist) => ({
      id: String(artist.id),
      name: String(artist.name ?? artist.handle ?? 'Unknown artist'),
      handle: String(artist.handle ?? ''),
      artworkUrl: artist.profile_picture?.['150x150'] ?? artist.profile_picture?.['480x480'] ?? null,
    })),
  });
}

/* -------------------------------------------------------------------------- */
/* Instagram profile — SerpApi                                                */
/* -------------------------------------------------------------------------- */

/**
 * GET /api/instagram/profile?username=<handle>
 *
 * SerpApi reads a public Instagram profile and its latest posts. The key stays
 * in the Worker: the app bundle is public and must never hold it. SerpApi keeps
 * a one hour cache for the same username, and a cached answer costs no credit.
 */
async function instagramProfile(request, env) {
  await requireModerator(request, env);
  if (!env.SERPAPI_API_KEY) {
    throw new HttpError(503, 'instagram_not_configured', 'Instagram search is not configured on the server');
  }
  const raw = String(new URL(request.url).searchParams.get('username') ?? '')
    .trim()
    .replace(/^@+/, '');
  if (!/^[A-Za-z0-9._]{1,30}$/.test(raw)) {
    throw new HttpError(400, 'invalid_instagram_username', 'Enter an Instagram username');
  }

  const endpoint = new URL('https://serpapi.com/search.json');
  endpoint.searchParams.set('engine', 'instagram_profile');
  endpoint.searchParams.set('profile_id', raw);
  endpoint.searchParams.set('api_key', env.SERPAPI_API_KEY);

  let status = 0;
  let payload = null;
  try {
    const response = await fetch(endpoint.toString(), { headers: { accept: 'application/json' } });
    status = response.status;
    payload = await response.json().catch(() => null);
  } catch {
    throw new HttpError(502, 'instagram_unreachable', 'Instagram search could not be reached');
  }

  const failure = typeof payload?.error === 'string' ? payload.error.trim() : '';
  if (status === 401) {
    throw new HttpError(502, 'instagram_key_rejected', 'Instagram search is not configured correctly on the server');
  }
  if (status === 429) {
    throw new HttpError(429, 'instagram_search_busy', 'Instagram search is busy. Try again in a minute.');
  }
  if (/not found/i.test(failure)) {
    throw new HttpError(404, 'instagram_profile_not_found', 'This Instagram profile was not found');
  }
  if (!payload || failure || status < 200 || status >= 300) {
    throw new HttpError(502, 'instagram_search_failed', failure || 'Instagram search failed');
  }

  const profile = payload.profile_results ?? {};
  if (!profile.username) {
    throw new HttpError(404, 'instagram_profile_not_found', 'This Instagram profile was not found');
  }
  if (profile.is_private === true) {
    throw new HttpError(403, 'instagram_profile_private', 'Only public Instagram profiles can be imported.');
  }
  const picture = (item) =>
    item.serpapi_display_url || item.display_url || item.serpapi_thumbnail_src || item.thumbnail_src || null;
  const bioLinks = (Array.isArray(profile.bio_links) ? profile.bio_links : [])
    .map((link) => ({
      title: String(link.title ?? '').trim() || null,
      url: String(link.url ?? link.redirect_url ?? '').trim(),
    }))
    .filter((link) => link.url.startsWith('http'))
    .slice(0, 5);
  const posts = (Array.isArray(profile.posts) ? profile.posts : []).slice(0, 30).map((post) => ({
    id: String(post.id ?? ''),
    shortcode: String(post.shortcode ?? ''),
    url: post.shortcode ? `https://www.instagram.com/p/${post.shortcode}/` : null,
    mediaType: post.is_video ? 'video' : 'image',
    image: picture(post),
    caption: String(typeof post.caption === 'string' ? post.caption : post.caption?.text ?? post.accessibility_caption ?? '').trim() || null,
    productType: post.product_type ?? null,
  }));

  return json({
    profile: {
      username: String(profile.username),
      fullName: profile.full_name ?? null,
      bio: profile.biography ?? null,
      externalUrl: profile.external_url ?? null,
      bioLinks,
      avatar: profile.serpapi_profile_pic_url || profile.profile_pic_url || null,
      followers: Number(profile.followers ?? 0),
      following: Number(profile.following ?? 0),
      isVerified: Boolean(profile.is_verified),
      isPrivate: Boolean(profile.is_private),
      isProfessional: Boolean(profile.is_professional_account),
      hasReels: Boolean(profile.has_reels),
    },
    posts,
  });
}

/**
 * Wait for response headers only: the timeout is cleared once headers arrive,
 * so the audio body can stream for as long as the player needs it.
 */
async function fetchMusicHeaders(url, init, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send the player to Audius' signed CDN address. Streaming the audio body
 * through the Worker stalled for about 7 seconds on some requests, while the
 * CDN answers the player in about 0.2 seconds. The Worker still resolves the
 * address and keeps the API key private; it never puts the key in the URL.
 */
function musicStreamRedirect(target) {
  const headers = new Headers(CORS);
  headers.set('location', target);
  headers.set('cache-control', 'private, no-store');
  return new Response(null, { status: 302, headers });
}

/** Resolve the signed Audius stream address for a track. */
async function musicTrackStream(request, env, params) {
  if (!env.AUDIUS_API_KEY) {
    throw new HttpError(503, 'music_not_configured', 'Audius music is not configured on the server');
  }
  const trackId = String(params.id ?? '');
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(trackId)) {
    throw new HttpError(400, 'invalid_track', 'Invalid Audius track ID');
  }
  // The keyed gateway can rate-limit playback. Fall back to the public
  // discovery endpoints, which send the same stream redirect without a key.
  const gateways = [
    { url: `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(trackId)}/stream`, key: env.AUDIUS_API_KEY },
    ...AUDIUS_FALLBACK_BASES.map((base) => ({ url: `${base}/tracks/${encodeURIComponent(trackId)}/stream?app_name=esogram`, key: '' })),
  ];
  const cachedTarget = freshAudiusEntry(audiusStreamTargets, trackId);
  // Do not contact the CDN on a cache hit. Any outbound fetch from the Worker
  // can stall for about 7 seconds; the player's own CDN request takes 0.2 s.
  if (cachedTarget) return musicStreamRedirect(cachedTarget);
  let lastStatus = 0;
  for (const gatewayRequest of gateways) {
    const headers = gatewayRequest.key ? { 'x-api-key': gatewayRequest.key } : {};
    try {
      // Do not forward the private x-api-key header to Audius' redirected CDN host.
      // A slow gateway answers nothing in 2 s: move to the next one so the
      // story music starts at once instead of stalling for about 7 seconds.
      const gateway = await fetchMusicHeaders(gatewayRequest.url, { headers, redirect: 'manual' });
      lastStatus = gateway.status;
      if (gateway.status >= 300 && gateway.status < 400) {
        const location = gateway.headers.get('location');
        if (!location) throw new Error('Audius stream redirect omitted its location');
        const target = new URL(location, gatewayRequest.url);
        if (target.protocol !== 'https:') throw new Error('Audius returned a non-HTTPS stream');
        await gateway.body?.cancel().catch(() => {});
        rememberAudiusEntry(audiusStreamTargets, trackId, target.toString(), 60_000);
        return musicStreamRedirect(target.toString());
      }
      if (gateway.ok) {
        // A gateway answered with audio bytes directly: relay that body.
        const responseHeaders = new Headers(CORS);
        responseHeaders.set('content-type', gateway.headers.get('content-type') ?? 'audio/mpeg');
        responseHeaders.set('accept-ranges', gateway.headers.get('accept-ranges') ?? 'bytes');
        responseHeaders.set('cache-control', 'public, max-age=3600');
        for (const name of ['content-length', 'content-range', 'etag', 'last-modified']) {
          const value = gateway.headers.get(name);
          if (value) responseHeaders.set(name, value);
        }
        if (request.method === 'HEAD') {
          await gateway.body?.cancel().catch(() => {});
          return new Response(null, { status: gateway.status, headers: responseHeaders });
        }
        return new Response(gateway.body, { status: gateway.status, headers: responseHeaders });
      }
      await gateway.body?.cancel().catch(() => {});
    } catch {
      // Try the next gateway.
    }
  }
  if (lastStatus === 404) throw new HttpError(404, 'track_unavailable', 'This track is no longer available');
  throw new HttpError(502, 'music_stream_failed', 'Audius could not stream this track');
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_MIN = 6;
const USERNAME_MAX = 30;
const USERNAME_PATTERN = /^[a-z0-9._]{6,30}$/;

/**
 * Why a handle breaks the rule, or null when it is fine.
 * Length is checked first, so the message names the real problem.
 */
function usernameProblem(value) {
  // Full-width and ideographic full stops read as a dot on a phone keyboard.
  const name = String(value ?? '').trim().toLowerCase().replace(/[．。｡]/g, '.');
  if (!name) return 'empty';
  if (name.length < USERNAME_MIN) return 'short';
  if (name.length > USERNAME_MAX) return 'long';
  if (!/^[a-z0-9._]+$/.test(name)) return 'chars';
  if (name.startsWith('.') || name.endsWith('.') || name.includes('..')) return 'dots';
  return null;
}

const USERNAME_MESSAGES = {
  empty: 'Choose a username',
  short: 'Username must be at least 6 characters',
  long: 'Username must be max 30 characters',
  chars: 'Only letters, numbers, _ and . allowed',
  dots: 'A username cannot start or end with a dot, or contain two dots',
};

function usernameError(problem) {
  return USERNAME_MESSAGES[problem] ?? USERNAME_MESSAGES.chars;
}

/** The administrator and platform moderators keep their handle as it is. */
async function usernameRuleApplies(env, email) {
  return !(await isStaffAccount(env, email));
}

/** Lower-cased address, or null when the input is not a usable email. */
function normaliseEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

/**
 * Writes a new profile row.
 *
 * Two table layouts exist: an old database may still have the NOT NULL
 * `password_hash` column, and a new one has no such column. The plain insert
 * runs first. On an old table it fails with a `password_hash` error, and the
 * same row is written again with an empty value for that column. Any other
 * error (a taken username or email) passes straight through.
 */
async function insertUser(env, uid, username, email, displayName, birthday, gender) {
  const values = [uid, uid, username, email, displayName, '', birthday, gender];
  try {
    await run(
      env,
      'INSERT INTO users (id, firebase_uid, username, email, display_name, bio, birthday, gender, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      ...values,
      now()
    );
  } catch (err) {
    if (!String(err?.message ?? '').includes('password_hash')) throw err;
    await run(
      env,
      'INSERT INTO users (id, firebase_uid, username, email, display_name, bio, birthday, gender, password_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      ...values,
      '',
      now()
    );
  }
}

/**
 * Creates the D1 profile for a new Firebase account.
 *
 * Firebase owns the account: email, password and reset email. The Worker stores
 * the username, display name and the Firebase user id (`claims.sub`) as
 * `users.id`. A database made by the old D1 sign-in may still carry a
 * `password_hash` column (D1 cannot always drop it); nothing reads it, and
 * `insertUser` keeps it empty when it exists.
 */
/**
 * Free handles built from one that is taken. The app offers these as buttons,
 * so a person never has to invent a name that is already used.
 */
async function suggestUsernames(env, base, count = 3) {
  const stem = String(base ?? '').toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 22) || 'user';
  const year = new Date().getFullYear();
  const candidates = [
    `${stem}${Math.floor(Math.random() * 900 + 100)}`,
    `${stem}.${Math.floor(Math.random() * 90 + 10)}`,
    `${stem}_${Math.floor(Math.random() * 90 + 10)}`,
    // A short stem needs a longer tail to reach the 6-character minimum.
    `${stem}${Math.floor(Math.random() * 900000 + 100000)}`,
    `${stem}_${Math.floor(Math.random() * 9000 + 1000)}`,
    `${stem}${year}`,
    `the.${stem}`,
    `${stem}.official`,
  ];
  const free = [];
  for (const candidate of candidates) {
    if (free.length >= count) break;
    if (!USERNAME_PATTERN.test(candidate) || free.includes(candidate)) continue;
    const taken = await one(env, 'SELECT id FROM users WHERE lower(username) = ? LIMIT 1', candidate);
    if (!taken) free.push(candidate);
  }
  return free;
}

/** The one answer for a taken username: the code, the message and free names. */
function usernameTakenResponse(env, username) {
  return suggestUsernames(env, username).then((suggestions) =>
    json(
      {
        error: { code: 'username_taken', message: 'That username is taken' },
        suggestions,
      },
      409
    )
  );
}

async function usernameAvailability(request, env) {
  const url = new URL(request.url);
  const username = String(url.searchParams.get('username') ?? '')
    .trim()
    .toLowerCase()
    .replace(/[．。｡]/g, '.');
  const problem = usernameProblem(username);
  if (problem) throw new HttpError(400, 'invalid_username', usernameError(problem));
  const existing = await one(env, 'SELECT id FROM users WHERE lower(username) = ? LIMIT 1', username);
  return json({
    username,
    available: !existing,
    // Only a taken name needs a list; a free one needs nothing.
    suggestions: existing ? await suggestUsernames(env, username) : [],
  });
}

async function register(request, env) {
  const claims = await requireClaims(request, env);

  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? '').trim().toLowerCase().replace(/[．。｡]/g, '.');
  // Staff keep any handle they already chose; everyone else follows the rule.
  const problem = usernameProblem(username);
  if (problem && (await usernameRuleApplies(env, claims.email))) {
    throw new HttpError(400, 'invalid_username', usernameError(problem));
  }
  const displayName = String(body.display_name ?? '').trim();
  if (!displayName || displayName.length > 80) {
    throw new HttpError(400, 'missing_full_name', 'Enter your full name (up to 80 characters)');
  }
  const email = normaliseEmail(claims.email);
  const uid = String(claims.sub);
  const mine = await one(
    env,
    'SELECT * FROM users WHERE id = ? OR firebase_uid = ?',
    uid,
    uid
  );
  // Idempotent: a retry after a lost response returns the row it already made,
  // so the app never has to delete a good account.
  if (mine) {
    return json({ user: { ...mapUser(request, mine), birthday: mine.birthday ?? null } });
  }
  // Age gate: no profile row is created for anyone below 13. Gender is
  // required so a new account never opens with a missing private field.
  const birthday = requireBirthday13(body.birthday);
  const rawGender = String(body.gender ?? '').trim().slice(0, 32);
  if (!['Male', 'Female', 'Non-binary', 'Prefer not to say'].includes(rawGender)) {
    throw new HttpError(400, 'invalid_gender', 'Choose a gender option.');
  }
  const gender = rawGender;

  const taken = await one(env, 'SELECT id FROM users WHERE lower(username) = ?', username);
  if (taken) return usernameTakenResponse(env, username);
  if (email) {
    const emailOwner = await one(env, 'SELECT id FROM users WHERE lower(email) = ?', email);
    if (emailOwner) {
      throw new HttpError(409, 'email_taken', 'That email address already has an account');
    }
  }

  try {
    await insertUser(env, uid, username, email, displayName, birthday, gender);
  } catch (err) {
    // The unique expression index is the final authority under concurrent
    // registrations; translate its conflict into a useful 409 response.
    if (/users\.username|idx_users_username_ci|UNIQUE constraint failed/i.test(String(err?.message ?? ''))) {
      return usernameTakenResponse(env, username);
    }
    throw err;
  }
  // A Google or Facebook account arrives with a picture. Take it now, so the
  // new profile shows a photo from the first screen.
  if (body.photo_url) await saveProviderPhoto(env, { id: uid }, body.photo_url);
  const user = await one(env, 'SELECT * FROM users WHERE id = ?', uid);
  return json({ user: { ...mapUser(request, user), birthday: user?.birthday ?? null } }, 201);
}

/**
 * Links an old D1 account to the caller's Firebase account.
 *
 * Ownership is shown by the Firebase email: it must be verified, and the old
 * row must carry that same address. The row keeps its id, so every post,
 * follow, like and message stays attached, and `firebase_uid` points it at the
 * Firebase account. No password is involved anywhere.
 */
async function linkAccount(request, env) {
  const claims = await requireClaims(request, env);
  const uid = String(claims.sub);

  const email = normaliseEmail(claims.email);
  if (!email) throw new HttpError(400, 'missing_email', 'This sign-in has no email address');
  if (claims.email_verified !== true) {
    throw new HttpError(403, 'email_not_verified', 'Verify your email address first');
  }

  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? '').trim().toLowerCase().replace(/[．。｡]/g, '.');
  if (!username) throw new HttpError(400, 'missing_fields', 'Enter your old username');

  const legacy = await one(env, 'SELECT * FROM users WHERE username = ?', username);
  if (!legacy) throw new HttpError(404, 'not_found', 'No account with that username');
  if (legacy.firebase_uid === uid) return json({ user: mapUser(request, legacy) });

  /*
   * The verified email is the proof of ownership, exactly as on a first link.
   * A row can keep an old `firebase_uid` after that Firebase account was
   * deleted, or after the owner signed in again with another method and got a
   * new uid. The old code stopped here with `already_linked`, which locked the
   * owner out of their own rows for good. When the addresses match, move the
   * row to the caller's uid instead; when they differ, refuse as before.
   */
  if (normaliseEmail(legacy.email) !== email) {
    if (legacy.firebase_uid) {
      throw new HttpError(409, 'already_linked', 'That old account is already linked');
    }
    throw new HttpError(403, 'email_mismatch', 'That username does not use this email address');
  }

  const mine = await one(
    env,
    'SELECT id FROM users WHERE id = ? OR firebase_uid = ?',
    uid,
    uid
  );
  if (mine && mine.id !== legacy.id) {
    throw new HttpError(409, 'already_registered', 'This sign-in already has a profile');
  }

  // Claim the legacy row only if no other D1 profile already owns this
  // Firebase UID. Keep the guard in the UPDATE itself (not just the earlier
  // SELECT) so two concurrent link requests cannot both pass the preflight.
  let linkResult;
  try {
    linkResult = await run(
      env,
      'UPDATE users SET firebase_uid = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM users WHERE firebase_uid = ? AND id != ?)',
      uid,
      legacy.id,
      uid,
      legacy.id
    );
  } catch (err) {
    // The unique Firebase UID index remains the final authority if two
    // different legacy rows are linked at exactly the same time.
    if (/UNIQUE constraint failed|idx_users_firebase/i.test(String(err?.message ?? ''))) {
      throw new HttpError(409, 'already_registered', 'This sign-in already has a profile');
    }
    throw err;
  }

  if (Number(linkResult?.meta?.changes ?? 0) === 0) {
    const owner = await one(env, 'SELECT id FROM users WHERE firebase_uid = ?', uid);
    if (owner && owner.id !== legacy.id) {
      throw new HttpError(409, 'already_registered', 'This sign-in already has a profile');
    }
    const current = await one(env, 'SELECT * FROM users WHERE id = ?', legacy.id);
    if (current?.firebase_uid !== uid) {
      throw new HttpError(409, 'link_conflict', 'This account changed while it was being linked. Sign in again and retry.');
    }
  }

  const linked = await one(env, 'SELECT * FROM users WHERE id = ?', legacy.id);
  return json({ user: mapUser(request, linked) });
}

async function me(request, env) {
  const user = await requireProfileUser(request, env);
  const profile = await profilePayload(request, env, user.id, user.id);
  // An account made before the rule changed must choose a new handle. Staff are
  // left alone, so the administrator never loses a short name.
  const problem = usernameProblem(user.username);
  const staff = problem ? !(await usernameRuleApplies(env, user.email)) : false;
  // The email address is private: it is only attached to the viewer's own account.
  return json({
    user: {
      ...profile,
      email: user.email ?? null,
      phone: user.phone ?? null,
      birthday: user.birthday ?? null,
      email_verified: Number(user.email_verified ?? 0),
      phone_verified: Number(user.phone_verified ?? 0),
      verified_email: user.verified_email ?? null,
      location: user.location ?? null,
      username_needs_change: Boolean(problem) && !staff,
    },
  });
}

async function updateMe(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));

  // Firebase owns the email address: a change here would drift from the
  // account that signs in, so the Worker refuses it.
  if (body.email !== undefined) {
    throw new HttpError(400, 'email_managed', 'The email address is managed by Firebase');
  }

  // The handle can change here, and it stays unique in any letter case.
  let nextUsername;
  if (body.username !== undefined) {
    const wanted = String(body.username ?? '').trim().toLowerCase().replace(/[．。｡]/g, '.');
    const problem = usernameProblem(wanted);
    if (problem && (await usernameRuleApplies(env, user.email))) {
      throw new HttpError(400, 'invalid_username', usernameError(problem));
    }
    if (wanted !== String(user.username ?? '').toLowerCase()) {
      const taken = await one(
        env,
        'SELECT id FROM users WHERE lower(username) = ? AND id <> ? LIMIT 1',
        wanted,
        user.id
      );
      if (taken) return usernameTakenResponse(env, wanted);
    }
    nextUsername = wanted;
  }

  try {
    await run(
      env,
      'UPDATE users SET display_name = COALESCE(?, display_name), bio = COALESCE(?, bio), website = COALESCE(?, website), location = ?, is_private = COALESCE(?, is_private), username = COALESCE(?, username), gender = COALESCE(?, gender), pronouns = COALESCE(?, pronouns) WHERE id = ?',
      body.display_name ?? null,
      body.bio ?? null,
      body.website ?? null,
      body.location === undefined ? (user.location ?? null) : String(body.location ?? '').trim().slice(0, 120) || null,
      body.is_private === undefined ? null : body.is_private ? 1 : 0,
      nextUsername ?? null,
      body.gender === undefined ? null : String(body.gender ?? '').trim().slice(0, 32) || null,
      body.pronouns === undefined ? null : String(body.pronouns ?? '').trim().slice(0, 32) || null,
      user.id
    );
  } catch (error) {
    // Two saves at the same moment can still reach the unique index.
    if (/UNIQUE/i.test(String(error?.message ?? ''))) {
      return usernameTakenResponse(env, nextUsername ?? String(user.username ?? ''));
    }
    throw error;
  }
  // The provider picture (Firebase photoURL) is copied into R2 once, when the
  // account has no avatar of its own.
  if (body.photo_url) await saveProviderPhoto(env, user, body.photo_url);
  const profile = await profilePayload(request, env, user.id, user.id);
  const fresh = await one(env, 'SELECT email, phone, birthday, email_verified, phone_verified, verified_email, location FROM users WHERE id = ?', user.id);
  return json({ user: {
    ...profile,
    email: fresh?.email ?? null,
    phone: fresh?.phone ?? null,
    birthday: fresh?.birthday ?? null,
    email_verified: Number(fresh?.email_verified ?? 0),
    phone_verified: Number(fresh?.phone_verified ?? 0),
    verified_email: fresh?.verified_email ?? null,
    location: fresh?.location ?? null,
  } });
}

async function getUser(request, env, params) {
  const viewer = await currentUser(request, env);
  const lookup = String(params.username ?? '');
  let row = await one(
    env,
    'SELECT id, is_ai FROM users WHERE username = ? AND deactivated_at IS NULL AND deletion_requested_at IS NULL',
    lookup
  );
  if (!row) {
    // The route also accepts a stable user id so a profile can prefetch before
    // the username is known.
    row = await one(
      env,
      'SELECT id, is_ai FROM users WHERE id = ? AND deactivated_at IS NULL AND deletion_requested_at IS NULL',
      lookup
    );
  }
  if (!row) {
    // An AI character made before the users mirror existed still opens: create
    // its normal users row on the first profile visit.
    const character = await one(env, 'SELECT id, handle, name, bio, avatar_key FROM ai_characters WHERE handle = ? AND active = 1', lookup);
    if (character) {
      await run(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
        VALUES (?, ?, ?, ?, ?, 1, 'user', ?)`,
      character.id, character.handle, character.name, character.bio, character.avatar_key ?? null, now());
      row = { id: character.id, is_ai: 1 };
    }
  }
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  if (viewer && viewer.id !== row.id) {
    const blocked = await one(
      env,
      'SELECT 1 AS ok FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1',
      viewer.id, row.id, row.id, viewer.id
    );
    if (blocked) throw new HttpError(403, 'account_unavailable', 'This account is unavailable');
  }
  if (Number(row.is_ai) === 1) await mirrorAiCharacterPosts(env, row.id);
  return json({ user: await profileMetadataPayload(request, env, row.id, viewer?.id ?? null) });
}

async function getMyPosts(request, env) {
  const viewer = await requireUser(request, env);
  const limit = Math.min(Math.max(Number(new URL(request.url).searchParams.get('limit') ?? 60), 1), 60);
  const rows = await all(
    env,
    `${POST_SELECT} AND p.user_id = ? ORDER BY p.created_at DESC LIMIT ?`,
    ...postSelectParams(viewer.id), viewer.id, limit
  );
  return json(await mapPosts(request, env, rows, viewer.id));
}

async function deleteMyPosts(request, env) {
  const viewer = await requireUser(request, env);
  // Never accept a user ID or username from the client for this operation.
  // Include tombstones so a prior R2 failure can be retried by pressing delete again.
  const posts = await all(
    env,
    'SELECT id, user_id, image_key, poster_key FROM posts WHERE user_id = ?',
    viewer.id
  );
  let deleted = 0;
  for (const post of posts) {
    try {
      await permanentlyDeletePostMedia(env, post);
      deleted += 1;
    } catch (cause) {
      console.error('Bulk post media deletion failed; tombstone retained for retry', {
        postId: post.id,
        error: String(cause?.message ?? cause),
      });
      throw new HttpError(
        503,
        'media_delete_failed',
        `Deleted ${deleted} posts. Cleanup for another post is pending; retry to finish.`
      );
    }
  }
  return json({ success: true, deleted, permanent: true, media_deleted: true });
}

async function resolveProfileRow(env, lookup) {
  const value = String(lookup ?? '');
  let row = await one(
    env,
    'SELECT id, is_ai, is_private FROM users WHERE username = ? AND deactivated_at IS NULL AND deletion_requested_at IS NULL',
    value
  );
  if (!row) {
    row = await one(
      env,
      'SELECT id, is_ai, is_private FROM users WHERE id = ? AND deactivated_at IS NULL AND deletion_requested_at IS NULL',
      value
    );
  }
  if (!row) {
    const character = await one(env, 'SELECT id, handle, name, bio, avatar_key FROM ai_characters WHERE handle = ? AND active = 1', value);
    if (character) {
      await run(env, `INSERT OR IGNORE INTO users (id, username, display_name, bio, avatar_key, is_ai, role, created_at)
        VALUES (?, ?, ?, ?, ?, 1, 'user', ?)`,
      character.id, character.handle, character.name, character.bio, character.avatar_key ?? null, now());
      row = { id: character.id, is_ai: 1, is_private: 0 };
    }
  }
  return row;
}

function profileGridThumbUrl(request, env, row) {
  // Reels use their cover/poster frame first, then the 320 px thumbnail.
  // Videos never fall back to the full video file as an image.
  const key = row.media_type === 'video'
    ? (row.poster_key || row.thumb_key || row.preview_key || '')
    : (row.thumb_key || row.preview_key || row.image_key);
  return mediaUrl(request, key, env) ?? '';
}

// An AI profile keeps its posts in the character table. Copy them into the
// normal posts table so the same grid, counters, viewer and comments work.
async function mirrorAiCharacterPosts(env, characterId) {
  // Fast path: only fetch AI posts that are missing from `posts` or still lack
  // `post_kind`. Previously this looped over every post and ran 2 sequential
  // D1 writes per post on every profile header and grid load (~7s for 93 posts).
  const aiPosts = await all(
    env,
    `SELECT ai.id, ai.character_id, ai.body, ai.media_key, ai.media_keys, ai.media_type, ai.poster_key, ai.media_metadata, ai.created_at
       FROM ai_character_posts ai
       LEFT JOIN posts p ON p.id = ai.id
      WHERE ai.character_id = ?
        AND (p.id IS NULL OR COALESCE(p.post_kind, '') = '')`,
    characterId
  );
  if (!aiPosts.length) return;
  const statements = [];
  for (const post of aiPosts) {
    let keys = [];
    if (post.media_keys) {
      try {
        const parsed = JSON.parse(post.media_keys);
        if (Array.isArray(parsed)) keys = parsed.filter((key) => typeof key === 'string');
      } catch { /* Old single-photo posts use media_key. */ }
    }
    if (!keys.length && post.media_key) keys = [post.media_key];
    if (!keys.length) continue;
    const mediaType = post.media_type === 'video' ? 'video' : 'image';
    const postKind = mediaType === 'video' ? 'reel' : 'photo';
    let durationMs = null;
    if (post.media_metadata) {
      try {
        const metadata = typeof post.media_metadata === 'string' ? JSON.parse(post.media_metadata) : post.media_metadata;
        const raw = Number(metadata?.duration_ms ?? metadata?.durationMs);
        if (Number.isFinite(raw) && raw > 0) durationMs = Math.round(raw);
      } catch { /* Older imports have no media metadata. */ }
    }
    statements.push(
      env.DB.prepare(`INSERT OR IGNORE INTO posts (id, user_id, image_key, poster_key, media_type, post_kind, duration_ms, caption, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        post.id, post.character_id, keys[0], post.poster_key ?? null, mediaType, postKind, durationMs, post.body || null, post.created_at
      ),
      env.DB.prepare("UPDATE posts SET post_kind = ? WHERE id = ? AND COALESCE(post_kind, '') = ''").bind(postKind, post.id)
    );
  }
  if (statements.length) await env.DB.batch(statements);
}

async function getUserPosts(request, env, params) {
  const viewer = await currentUser(request, env);
  const row = await resolveProfileRow(env, params.username);
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  if (Number(row.is_ai) === 1) await mirrorAiCharacterPosts(env, row.id);
  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get('limit') ?? 12);
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(Math.floor(requestedLimit), 60)
    : 12;
  const cursor = decodeProfileGridCursor(url.searchParams.get('cursor'));
  const viewerId = viewer?.id ?? '';
  if (viewer) {
    const blocked = await one(
      env,
      'SELECT 1 AS ok FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1',
      viewer.id, row.id, row.id, viewer.id
    );
    if (blocked) throw new HttpError(403, 'account_unavailable', 'This account is unavailable');
  }
  // A private account the viewer does not follow never sends grid rows.
  if (Number(row.is_private ?? 0) === 1 && viewer?.id !== row.id) {
    const following = viewer
      ? await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', viewer.id, row.id)
      : null;
    if (!following) return json({ items: [], nextCursor: null });
  }
  // Server classification from the stored media_type and slides.
  //   photo = photos and mixed carousels (Grid only, with a carousel mark)
  //   reel  = videos, and any post published as a Reel (Reels only)
  // A post is never returned by both tabs. Filter before the cursor limit so
  // one tab cannot be starved by the other.
  const video = "(p.media_type='video' OR EXISTS (SELECT 1 FROM post_media m WHERE m.post_id=p.id AND m.media_type='video'))";
  const photo = "(p.media_type<>'video' OR EXISTS (SELECT 1 FROM post_media m WHERE m.post_id=p.id AND m.media_type='image'))";
  const explicitReel = "(p.post_kind='reel')";
  const isReel = `((${explicitReel} AND ${video}) OR (${video} AND NOT ${photo}))`;
  const isPhoto = `(NOT ${explicitReel} AND ${photo})`;
  const slideCount = "(SELECT COUNT(*) FROM post_media m WHERE m.post_id=p.id)";
  const carousel = `(((p.media_type<>'video') + ${slideCount}) > 1 OR COALESCE((SELECT CASE WHEN json_valid(ai.media_keys) AND json_type(ai.media_keys) = 'array' THEN json_array_length(ai.media_keys) ELSE 1 END FROM ai_character_posts ai WHERE ai.id=p.id), 1) > 1)`;
  const tab = url.searchParams.get('tab');
  const filter = tab === 'reels' ? ` AND ${isReel}` : tab === 'posts' ? ` AND ${isPhoto}` : '';
  // A pin only counts while the post is public. Deleted and private posts
  // drop off the pinned list even if an older row still holds a timestamp.
  const pinSql = "(CASE WHEN p.pinned_at IS NOT NULL AND COALESCE(p.audience, 'EVERYONE') = 'EVERYONE' THEN p.pinned_at ELSE NULL END)";
  const gridColumns = `p.id, CASE WHEN ${isReel} THEN 'video' ELSE 'image' END AS media_type, ${carousel} AS carousel, p.thumb_key, p.poster_key, p.preview_key, p.image_key, p.duration_ms, p.created_at, p.audience, p.content_disclosure, p.ai_generated, ${pinSql} AS pinned_at`;
  // Pinned posts come first, newest pin first. Unpinned posts keep the normal
  // newest-first order. The cursor carries both keys so no row is skipped.
  const orderBy = `ORDER BY (CASE WHEN ${pinSql} IS NOT NULL THEN 1 ELSE 0 END) DESC, COALESCE(${pinSql}, '') DESC, p.created_at DESC, p.id DESC`;
  let rows;
  if (cursor?.createdAt && cursor?.id) {
    if (cursor.pinnedAt) {
      rows = await all(
        env,
        `SELECT ${gridColumns} ${VISIBLE_POSTS} AND p.user_id = ?${filter} AND ((((${pinSql} IS NOT NULL)) AND (${pinSql} < ? OR (${pinSql} = ? AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))))) OR ${pinSql} IS NULL) ${orderBy} LIMIT ?`,
        ...visiblePostParams(viewerId), row.id,
        cursor.pinnedAt, cursor.pinnedAt, cursor.createdAt, cursor.createdAt, cursor.id, limit + 1
      );
    } else {
      rows = await all(
        env,
        `SELECT ${gridColumns} ${VISIBLE_POSTS} AND p.user_id = ?${filter} AND ${pinSql} IS NULL AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?)) ${orderBy} LIMIT ?`,
        ...visiblePostParams(viewerId), row.id,
        cursor.createdAt, cursor.createdAt, cursor.id, limit + 1
      );
    }
  } else {
    rows = await all(
      env,
      `SELECT ${gridColumns} ${VISIBLE_POSTS} AND p.user_id = ?${filter} ${orderBy} LIMIT ?`,
      ...visiblePostParams(viewerId), row.id, limit + 1
    );
  }
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];
  const isAiProfile = Number(row.is_ai) === 1;
  return json({
    items: pageRows.map((post) => ({
      id: post.id,
      thumbUrl: isAiProfile
        ? `${originOf(request)}/api/ai/character-media/${post.media_type === 'video' && post.poster_key ? 'poster' : 'post'}/${encodeURIComponent(post.id)}${post.media_type === 'video' && post.poster_key ? '' : '/0'}`
        : profileGridThumbUrl(request, env, post),
      type: post.media_type === 'video' ? 'video' : 'image',
      carousel: Boolean(Number(post.carousel)),
      pinned: Boolean(post.pinned_at),
      pinnedAt: post.pinned_at ?? null,
      createdAt: post.created_at,
      audience: post.audience ?? 'EVERYONE',
      privacyLabels: [
        ...(post.content_disclosure === 'own_brand' ? ['Paid partnership'] : post.content_disclosure === 'third_party' ? ['Promotional content'] : []),
        ...(Number(post.ai_generated ?? 0) === 1 ? ['AI-generated'] : []),
      ],
      // Grid tiles never carry a duration label. Reels carry their length.
      duration: tab === 'posts' || post.media_type !== 'video' || post.duration_ms === null || post.duration_ms === undefined
        ? null
        : Number(post.duration_ms),
    })),
    nextCursor: hasMore && last ? encodeProfileGridCursor(last) : null,
  });
}

/**
 * GET /api/posts/counts?ids=a,b,c — the live numbers for posts on screen.
 * Same visibility and comment rules as the feed, so a count here matches a
 * full reload. Light on purpose: it returns numbers only, never post bodies.
 */
const LIVE_COUNT_MAX_IDS = 50;
async function postCounts(request, env) {
  const viewer = await currentUser(request, env);
  const viewerId = viewer?.id ?? '';
  const ids = [...new Set(String(new URL(request.url).searchParams.get('ids') ?? '')
    .split(',').map((id) => id.trim()).filter(Boolean))].slice(0, LIVE_COUNT_MAX_IDS);
  if (!ids.length) return json({ counts: {} });
  const rows = await all(
    env,
    `SELECT p.id,
        (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
        CASE WHEN COALESCE(p.allow_comments, 1) = 0 THEN 0 ELSE
          (SELECT COUNT(*) FROM comments c ${COMMENT_AUTHORS} WHERE c.post_id = p.id AND ${VISIBLE_COMMENT}) END AS comment_count,
        EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me
      ${VISIBLE_POSTS}
        AND p.id IN (${ids.map(() => '?').join(',')})`,
    viewerId,
    ...visiblePostParams(viewerId),
    ...ids
  );
  const counts = {};
  for (const row of rows) {
    counts[row.id] = {
      likes: Number(row.like_count ?? 0),
      comments: Number(row.comment_count ?? 0),
      liked: Boolean(row.liked_by_me),
    };
  }
  return json({ counts });
}

async function getPost(request, env, params) {
  const viewer = await currentUser(request, env);
  return json({ post: await postPayload(request, env, params.id, viewer?.id ?? null) });
}

async function setFollow(request, env, params) {
  const user = await requireUser(request, env);
  if (user.id === params.id) throw new HttpError(400, 'self_follow', 'You cannot follow yourself');
  const body = await request.json().catch(() => ({}));
  const following = Boolean(body.following);
  const target = await one(env, 'SELECT id, is_private FROM users WHERE id = ?', params.id);
  if (!target) throw new HttpError(404, 'not_found', 'No such profile');
  if (following && Number(target.is_private ?? 0)) {
    const alreadyFollowing = await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', user.id, params.id);
    if (!alreadyFollowing) {
      // A private account gets a request, not a follow. The owner approves it.
      const inserted = await run(
        env,
        'INSERT OR IGNORE INTO follow_requests (requester_id, target_id, created_at) VALUES (?,?,?)',
        user.id,
        params.id,
        now()
      );
      return json({ following: false, requested: true });
    }
  }
  if (following) {
    const inserted = await run(
      env,
      'INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?,?,?)',
      user.id,
      params.id,
      now()
    );
    // Same rule as likes: only a follow that created a row is news, so repeat
    // requests and re-sent taps do not stack notifications on the profile owner.
    if (Number(inserted?.meta?.changes ?? 0) > 0) {
      await notify(request, env, params.id, user.id, 'follow');
    }
  } else {
    await run(env, 'DELETE FROM follows WHERE follower_id = ? AND following_id = ?', user.id, params.id);
  }
  return json({ following });
}

function decodeMixedCursor(value) {
  if (!value) return { following:null, hashtag:null, position:0 };
  try {
    const parsed = JSON.parse(atob(value));
    if (parsed?.v === 1) return { following:parsed.following ?? null, hashtag:parsed.hashtag ?? null, position:Number(parsed.position ?? 0) % 3 };
  } catch {}
  const old = decodeCursor(value);
  return { following:old, hashtag:old, position:0 };
}

async function mixedHomeRows(env, viewer, cursorValue, limit) {
  const settings = await all(env, "SELECT key,value FROM user_settings WHERE user_id=? AND key IN ('followedHashtags','mutedHashtags')", viewer.id);
  const prefs = Object.fromEntries(settings.map((row) => [row.key,parseStoryList(row.value)]));
  const followed = JSON.stringify((prefs.followedHashtags ?? []).filter((tag) => typeof tag === 'string'));
  const muted = JSON.stringify((prefs.mutedHashtags ?? []).filter((tag) => typeof tag === 'string'));
  const cursor = decodeMixedCursor(cursorValue);
  const common = ` AND (p.user_id=? OR COALESCE(p.hide_from_feed,0)=0)
    AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocked_id=? AND b.blocker_id=p.user_id))
    AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.muter_id=? AND m.muted_id=p.user_id AND m.mute_posts=1)
    AND NOT EXISTS (SELECT 1 FROM json_each(?) muted WHERE instr(',' || lower(COALESCE(p.tags,'')) || ',', ',' || lower(CAST(muted.value AS TEXT)) || ',') > 0)`;
  const query = async (type) => {
    const at = cursor[type];
    const after = at?.createdAt && at?.id ? ' AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : '';
    const source = type === 'following'
      ? ' AND (p.user_id=? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id=?))'
      : ` AND p.user_id!=? AND p.user_id NOT IN (SELECT following_id FROM follows WHERE follower_id=?)
          AND EXISTS (SELECT 1 FROM json_each(?) followed WHERE instr(',' || lower(COALESCE(p.tags,'')) || ',', ',' || lower(CAST(followed.value AS TEXT)) || ',') > 0)`;
    const sourceParams = type === 'following' ? [viewer.id,viewer.id] : [viewer.id,viewer.id,followed];
    return all(env, `${POST_SELECT}${common}${source}${after} ORDER BY p.created_at DESC,p.id DESC LIMIT ?`, ...postSelectParams(viewer.id),viewer.id,viewer.id,viewer.id,viewer.id,muted,...sourceParams,...(after ? [at.createdAt,at.createdAt,at.id] : []),limit);
  };
  const [following, hashtag] = await Promise.all([query('following'),query('hashtag')]);
  const lists = { following, hashtag }, used = { following:0, hashtag:0 }, result = [];
  let position = cursor.position;
  while (result.length < limit && (used.following < following.length || used.hashtag < hashtag.length)) {
    const preferred = position === 2 ? 'hashtag' : 'following';
    const type = used[preferred] < lists[preferred].length ? preferred : preferred === 'following' ? 'hashtag' : 'following';
    const row = lists[type][used[type]++];
    result.push({ ...row, feed_source:type === 'hashtag' ? 'followedHashtag' : 'followingUser' });
    cursor[type] = { createdAt:row.created_at, id:row.id };
    position = (position + 1) % 3;
  }
  const more = used.following < following.length || used.hashtag < hashtag.length || following.length === limit || hashtag.length === limit;
  return { rows:result, next:more ? btoa(JSON.stringify({ v:1, following:cursor.following, hashtag:cursor.hashtag, position })) : null };
}

async function home(request, env) {
  const viewer = await currentUser(request, env);
  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get('limit') ?? 10);
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(Math.floor(requestedLimit), 30)
    : 10;
  const cursor = decodeCursor(url.searchParams.get('cursor'));

  // The cursor is a (created_at, id) pair. Ordering and filtering on both
  // columns prevents posts with identical timestamps being skipped between
  // pages. The id is a deterministic tie-breaker for every client.
  // The dropdown at the top of Home asks for one of four feeds. Each one is a
  // real server filter now, so Following is not limited to the first page.
  const view = String(url.searchParams.get('view') ?? 'for_you');
  // A reel shared without "Also share to Feed" stays off the home feed. This
  // runs in SQL and for every viewer, signed in or not, so a page of the feed
  // is never left short.
  let filterSql = ' AND (p.user_id = ? OR COALESCE(p.hide_from_feed, 0) = 0)';
  const filterParams = [viewer?.id ?? ''];
  if (viewer) {
    if (view === 'following') {
      filterSql += ' AND (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))';
      filterParams.push(viewer.id, viewer.id);
    } else if (view === 'followers') {
      filterSql += ' AND (p.user_id = ? OR p.user_id IN (SELECT follower_id FROM follows WHERE following_id = ?))';
      filterParams.push(viewer.id, viewer.id);
    } else if (view === 'favorites') {
      filterSql += ' AND p.user_id IN (SELECT favorite_id FROM favorite_accounts WHERE user_id = ?)';
      filterParams.push(viewer.id);
    }
  }

  const mixed = viewer && view === 'for_you' ? await rankedHomeRows(env, viewer, url.searchParams.get('cursor'), limit) : null;
  let rows;
  let nextCursor = mixed ? mixed.next : null;
  if (mixed) {
    rows = mixed.rows;
  } else if (viewer) {
    // Every signed-in view puts posts this account has seen below unseen
    // posts. The cursor stores (seen, created_at, id), so paging keeps moving
    // through fresh posts while seen ones settle at the bottom.
    const seenExpr = `EXISTS(SELECT 1 FROM post_views pv WHERE pv.post_id = p.id AND pv.user_id = ?)`;
    const pageCursor = decodeSeenCursor(url.searchParams.get('cursor'));
    let afterSql = '';
    const afterBinds = [];
    if (pageCursor) {
      const flag = pageCursor.seen ? 1 : 0;
      afterSql = ` AND (${seenExpr} > ? OR (${seenExpr} = ? AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))))`;
      afterBinds.push(viewer.id, flag, viewer.id, flag, pageCursor.createdAt, pageCursor.createdAt, pageCursor.id);
    }
    rows = await all(
      env,
      `${POST_SELECT}${filterSql}${afterSql} ORDER BY ${seenExpr} ASC, p.created_at DESC, p.id DESC LIMIT ?`,
      ...postSelectParams(viewer.id),
      ...filterParams,
      ...afterBinds,
      viewer.id,
      limit
    );
  } else if (cursor?.createdAt && cursor?.id) {
    rows = await all(
      env,
      `${POST_SELECT}${filterSql} AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?)) ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      ...postSelectParams(viewer?.id),
      ...filterParams,
      cursor.createdAt,
      cursor.createdAt,
      cursor.id,
      limit
    );
  } else {
    rows = await all(
      env,
      `${POST_SELECT}${filterSql} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      ...postSelectParams(viewer?.id),
      ...filterParams,
      limit
    );
  }

  // A blocked account, and an account whose posts you muted, stay out of the
  // feed. The story tray below uses the same rule for posts only.
  let visible = rows;
  if (viewer) {
    const hidden = await all(
      env,
      `SELECT blocked_id AS id FROM user_blocks WHERE blocker_id = ?
       UNION SELECT blocker_id FROM user_blocks WHERE blocked_id = ?
       UNION SELECT muted_id FROM user_mutes WHERE muter_id = ? AND mute_posts = 1`,
      viewer.id,
      viewer.id,
      viewer.id
    );
    const gone = new Set(hidden.map((row) => row.id));
    visible = rows.filter((row) => !gone.has(row.user_id));
  }

  const stories = await all(
    env,
    `SELECT s.id, s.user_id, s.audience, u.username, u.avatar_key, u.is_verified, s.created_at, s.expires_at,
            EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = ?) AS seen
       FROM stories s JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > ?
        AND COALESCE(s.moderation_status, 'approved') = 'approved'
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND ${STORY_VISIBILITY}
      ORDER BY s.created_at DESC LIMIT 30`,
    viewer?.id ?? '',
    now(),
    ...storyVisibilityParams(viewer)
  );

  const last = rows[rows.length - 1];
  if (!mixed && viewer && rows.length === limit && last) {
    const lastSeen = await one(
      env,
      'SELECT 1 AS seen FROM post_views WHERE post_id = ? AND user_id = ?',
      last.id,
      viewer.id
    );
    nextCursor = btoa(JSON.stringify({ v: 3, seen: Boolean(lastSeen), createdAt: last.created_at, id: last.id }));
  } else if (!mixed && !viewer && rows.length === limit && last) {
    nextCursor = encodeCursor(last.created_at, last.id);
  }
  // Signed-out For You pages keep the SQL cursor boundary above so paging
  // never skips or duplicates rows, then rank and space creators within each page.
  if (!mixed && !viewer && view === 'for_you' && visible.length > 1) {
    visible = rankHomeRows(visible, {}, { limit: visible.length, scoreOrder: true, now: now() }).rows;
  }
  const mappedPosts = await mapPosts(request, env, visible, viewer?.id ?? null);
  // Reposts by accounts the viewer follows join the home feed.
  let repostedPosts = [];
  if (viewer?.id) {
    try {
      const repostRows = await all(
        env,
        `SELECT ${POST_COLUMNS}, r.user_id AS reposter_id, ru.username AS reposter_username,
                ru.avatar_key AS reposter_avatar_key, r.created_at AS reposted_at
           FROM reposts r
           JOIN posts p ON p.id = r.post_id
           JOIN users u ON u.id = p.user_id
           JOIN users ru ON ru.id = r.user_id
          WHERE r.user_id != ?
            AND r.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?)
            AND NOT EXISTS (SELECT 1 FROM ai_characters ac WHERE ac.id = r.user_id)
            AND p.deleted_at IS NULL
            AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
            AND ru.deactivated_at IS NULL AND ru.deletion_requested_at IS NULL
            AND (COALESCE(u.is_private, 0) = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
            AND ${POST_AUDIENCE_VISIBILITY}
            AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = r.user_id) OR (b.blocker_id = r.user_id AND b.blocked_id = ?))
          ORDER BY r.created_at DESC LIMIT 15`,
        viewer.id, viewer.id,
        viewer.id, viewer.id, viewer.id,
        ...audienceParams(viewer.id),
        viewer.id, viewer.id
      );
      const mappedReposts = await mapPosts(request, env, repostRows, viewer.id);
      repostedPosts = mappedReposts.map((post, index) => ({
        ...post,
        reposted_by: {
          id: repostRows[index].reposter_id,
          username: repostRows[index].reposter_username,
          avatar_url: mediaUrl(request, repostRows[index].reposter_avatar_key, env) ?? '',
          reposted_at: repostRows[index].reposted_at,
        },
        reposted_by_me: false,
      }));
    } catch { repostedPosts = []; }
  }
  const visibleIds = new Set(mappedPosts.map((post) => post.id));
  return json({
    posts: [
      ...repostedPosts.filter((post) => !visibleIds.has(post.id)),
      ...mappedPosts.map((post) => ({ ...post, source: visible.find((row) => row.id === post.id)?.feed_source ?? undefined })),
    ],
    stories: stories.map((story) => ({
      id: story.id,
      user_id: story.user_id,
      username: story.username,
      avatar_key: story.avatar_key,
      avatar_url: mediaUrl(request, story.avatar_key),
      is_verified: Number(story.is_verified ?? 0),
      created_at: story.created_at,
      expires_at: story.expires_at,
      seen: Boolean(story.seen),
      is_mine: viewer?.id === story.user_id,
      audience: story.audience ?? 'EVERYONE',
      visibility_verified: true,
    })),
    next_cursor: nextCursor,
  });
}

// A signed-in viewer's first For You page is kept for a few minutes so a quick
// reopen is served from one row. Every write runs inside its own request, so
// nothing outlives the response.
const HOME_SNAPSHOT_TTL_MS = 5 * 60 * 1000;
// Any write that changes what the home feed shows (likes, comments, saves,
// reposts, edits) clears the saved copy, so a reopen never shows old numbers.
const HOME_INVALIDATING_PATH = /^\/api\/(block\/|mute\/|follow\/|users\/[^/]+\/follow$|followers\/|posts\/[^/]+$|posts\/[^/]+\/(like|save|comments|repost)$|comments\/[^/]+(\/(like|report|restore|pin))?$)/;

async function homeFromSnapshot(request, env, url) {
  if (url.searchParams.has('cursor') || (url.searchParams.get('view') ?? 'for_you') !== 'for_you' ||
      (url.searchParams.get('limit') ?? '10') !== '10') {
    return null;
  }
  const viewer = await currentUser(request, env);
  if (!viewer) return null;
  // A cache problem must never fail the feed: on any error, build it fresh.
  let row = null;
  try {
    row = await one(env, 'SELECT body, built_at FROM home_page_cache WHERE viewer_id = ?', viewer.id);
  } catch (err) {
    console.error('home snapshot read failed', String(err?.message ?? err));
  }
  if (row && Date.now() - Number(row.built_at) < HOME_SNAPSHOT_TTL_MS) {
    return new Response(row.body, { headers: { 'content-type': JSON_CT, 'cache-control': 'no-store', ...CORS } });
  }
  const fresh = await home(request, env);
  if (fresh.ok) {
    try {
      const body = await fresh.clone().text();
      await run(env, 'INSERT OR REPLACE INTO home_page_cache (viewer_id, body, built_at) VALUES (?,?,?)', viewer.id, body, Date.now());
    } catch (err) {
      console.error('home snapshot save failed', String(err?.message ?? err));
    }
  }
  return fresh;
}

async function clearHomeSnapshots(env) {
  try {
    await run(env, 'DELETE FROM home_page_cache');
  } catch (err) {
    console.error('home snapshot clear failed', String(err?.message ?? err));
  }
}

/** POST /api/posts/:id/seen — records that this viewer saw the post. */
async function markPostSeen(request, env, params) {
  const user = await requireUser(request, env);
  await assertCanViewPost(env, params.id, user.id);
  await run(
    env,
    'INSERT OR IGNORE INTO post_views (post_id, user_id, viewed_at) VALUES (?,?,?)',
    params.id,
    user.id,
    now()
  );
  return json({ seen: true });
}

const FOLLOWING_FRESH_WINDOW_MS = 72 * 60 * 60 * 1000;
const FOLLOWING_TIER_NAMES = ['unseen_latest', 'unseen_random', 'seen_fallback'];
const FOLLOWING_CANDIDATE_LIMIT = 500;

function seededFollowingRank(userId, seed, postId) {
  const input = `${userId}:${seed}:${postId}`;
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function decodeFollowingCursor(value) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(atob(String(value)));
    if (parsed?.v !== 1) return null;
    if (!FOLLOWING_TIER_NAMES.includes(parsed.tier)) return null;
    const offset = Number(parsed.offset);
    if (!Number.isFinite(offset) || offset < 0) return null;
    return {
      tier: parsed.tier,
      offset: Math.min(5000, Math.floor(offset)),
      seed: typeof parsed.seed === 'string' ? parsed.seed.slice(0, 128) : '',
      cutoff: Number.isFinite(Number(parsed.cutoff)) ? Number(parsed.cutoff) : Date.now() - FOLLOWING_FRESH_WINDOW_MS,
    };
  } catch {
    return null;
  }
}

function encodeFollowingCursor(state) {
  return btoa(JSON.stringify({ v: 1, ...state }));
}

function parseExcludeIds(raw) {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string' && raw.trim()
      ? raw.split(',')
      : [];
  const ids = new Set();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const id = value.trim();
    if (!id || id.length > 128) continue;
    ids.add(id);
    if (ids.size >= 1000) break;
  }
  return ids;
}

/** Records viewport impressions for the Following feed ranking. */
async function markFeedSeen(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  if (!Array.isArray(body?.postIds)) {
    throw new HttpError(400, 'invalid_post_ids', 'postIds must be an array');
  }
  const ids = [];
  const seen = new Set();
  for (const value of body.postIds) {
    if (typeof value !== 'string') continue;
    const id = value.trim();
    if (!id || id.length > 128 || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 200) break;
  }
  if (!ids.length) return json({ ok: true, recorded: 0 });
  const timestamp = Date.now();
  const sql = `INSERT INTO user_seen_posts (user_id, post_id, first_seen_at, last_seen_at)
    VALUES (?,?,?,?)
    ON CONFLICT(user_id, post_id) DO UPDATE SET last_seen_at = excluded.last_seen_at`;
  const statements = ids.map((id) => env.DB.prepare(sql).bind(user.id, id, timestamp, timestamp));
  try {
    if (typeof env.DB.batch === 'function') {
      for (let index = 0; index < statements.length; index += 50) {
        await env.DB.batch(statements.slice(index, index + 50));
      }
    } else {
      for (const entry of statements) await entry.run();
    }
  } catch {
    for (const entry of statements) await entry.run();
  }
  return json({ ok: true, recorded: ids.length });
}

/**
 * GET/POST /api/feed/following
 *
 * Three tiers in strict order: unseen fresh videos newest first, unseen older
 * videos in a stable per-(viewer, sessionSeed) shuffle, then seen videos
 * oldest-seen first only when the unseen tiers cannot fill the page.
 */
async function followingFeed(request, env) {
  const viewer = await requireUser(request, env);
  const url = new URL(request.url);
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
  const cursorValue = body?.cursor ?? url.searchParams.get('cursor');
  const cursor = decodeFollowingCursor(cursorValue);
  const requestedLimit = Number(body?.limit ?? url.searchParams.get('limit') ?? 10);
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.min(Math.floor(requestedLimit), 30)
    : 10;
  const rawSeed = body?.sessionSeed ?? url.searchParams.get('sessionSeed') ?? '';
  const seed = String(cursor?.seed || rawSeed || 'default').slice(0, 128);
  const cutoff = cursor?.cutoff ?? Date.now() - FOLLOWING_FRESH_WINDOW_MS;
  const cutoffIso = new Date(cutoff).toISOString();
  const excludeIds = parseExcludeIds(body?.excludeIds ?? url.searchParams.get('excludeIds'));

  const scope = ` AND (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))
    AND (p.user_id = ? OR COALESCE(p.hide_from_feed, 0) = 0)
    AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.user_id) OR (b.blocked_id = ? AND b.blocker_id = p.user_id))
    AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.muter_id = ? AND m.muted_id = p.user_id AND m.mute_posts = 1)
    `;
  const scopeParams = [viewer.id, viewer.id, viewer.id, viewer.id, viewer.id, viewer.id];

  const [freshRows, olderRows, seenRows] = await Promise.all([
    all(env,
      `${POST_SELECT}${scope}
       AND NOT EXISTS (SELECT 1 FROM user_seen_posts s WHERE s.user_id = ? AND s.post_id = p.id)
       AND p.created_at >= ?
       ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      ...postSelectParams(viewer.id), ...scopeParams, viewer.id, cutoffIso, FOLLOWING_CANDIDATE_LIMIT),
    all(env,
      `${POST_SELECT}${scope}
       AND NOT EXISTS (SELECT 1 FROM user_seen_posts s WHERE s.user_id = ? AND s.post_id = p.id)
       AND p.created_at < ?
       ORDER BY p.created_at DESC, p.id DESC LIMIT ?`,
      ...postSelectParams(viewer.id), ...scopeParams, viewer.id, cutoffIso, FOLLOWING_CANDIDATE_LIMIT),
    all(env,
      `${POST_SELECT}${scope}
       AND EXISTS (SELECT 1 FROM user_seen_posts s WHERE s.user_id = ? AND s.post_id = p.id)
       ORDER BY (SELECT s.last_seen_at FROM user_seen_posts s WHERE s.user_id = ? AND s.post_id = p.id) ASC, p.created_at DESC, p.id DESC LIMIT ?`,
      ...postSelectParams(viewer.id), ...scopeParams, viewer.id, viewer.id, FOLLOWING_CANDIDATE_LIMIT),
  ]);

  const keep = (row) => !excludeIds.has(row.id);
  const tier1 = freshRows.filter(keep);
  const tier2 = olderRows.filter(keep).sort((first, second) => {
    const a = seededFollowingRank(viewer.id, seed, first.id);
    const b = seededFollowingRank(viewer.id, seed, second.id);
    return a - b || (first.id < second.id ? -1 : first.id > second.id ? 1 : 0);
  });
  const tier3 = seenRows.filter(keep);
  const tiers = [tier1, tier2, tier3];

  let tierIndex = cursor ? Math.max(0, FOLLOWING_TIER_NAMES.indexOf(cursor.tier)) : 0;
  let offset = cursor ? cursor.offset : 0;
  const rows = [];
  const tiersUsed = [];
  let next = null;
  while (tierIndex < tiers.length && rows.length < limit) {
    const list = tiers[tierIndex];
    const available = Math.max(0, list.length - offset);
    if (available === 0) {
      tierIndex += 1;
      offset = 0;
      continue;
    }
    const take = Math.min(limit - rows.length, available);
    rows.push(...list.slice(offset, offset + take));
    if (!tiersUsed.includes(FOLLOWING_TIER_NAMES[tierIndex])) tiersUsed.push(FOLLOWING_TIER_NAMES[tierIndex]);
    offset += take;
    if (offset < list.length) {
      // The page filled while this tier still has items.
      if (rows.length >= limit) {
        next = { tier: FOLLOWING_TIER_NAMES[tierIndex], offset, seed, cutoff };
      }
      break;
    }
    tierIndex += 1;
    offset = 0;
    if (rows.length >= limit) {
      for (let index = tierIndex; index < tiers.length; index += 1) {
        if (tiers[index].length > 0) {
          next = { tier: FOLLOWING_TIER_NAMES[index], offset: 0, seed, cutoff };
          break;
        }
      }
      break;
    }
  }

  const items = (await mapPosts(request, env, rows, viewer.id)).map((post) => ({ ...post, source: 'followingUser' }));
  return json({
    items,
    nextCursor: next ? encodeFollowingCursor(next) : null,
    tiersUsed,
    exhaustedUnseen: !next || next.tier === 'seen_fallback',
  });
}

const REPOST_WINDOW_MS = 60_000;
const REPOST_MAX_PER_WINDOW = 30;

/** POST /api/posts/:id/repost and /api/reels/:id/repost — create a repost. */
async function repostPost(request, env, params) {
  const user = await requireUser(request, env);
  const post = await assertCanViewPost(env, params.id, user.id);
  const recent = await one(
    env,
    'SELECT COUNT(*) AS total FROM reposts WHERE user_id = ? AND created_at > ?',
    user.id,
    new Date(Date.now() - REPOST_WINDOW_MS).toISOString()
  );
  if (Number(recent?.total ?? 0) >= REPOST_MAX_PER_WINDOW) {
    throw new HttpError(429, 'rate_limited', 'Too many reposts. Try again in a minute.');
  }
  const inserted = await run(
    env,
    'INSERT OR IGNORE INTO reposts (post_id, user_id, created_at) VALUES (?,?,?)',
    params.id,
    user.id,
    now()
  );
  // Notify once, and never for a retry or a self-repost.
  if (Number(inserted?.meta?.changes ?? 0) > 0 && post.user_id !== user.id) {
    await notify(request, env, post.user_id, user.id, 'repost', params.id);
  }
  const row = await one(env, 'SELECT COUNT(*) AS total FROM reposts WHERE post_id = ?', params.id);
  return json({ reposted: true, repost_count: Number(row?.total ?? 0) });
}

/** DELETE /api/posts/:id/repost and /api/reels/:id/repost — remove a repost. */
async function unrepostPost(request, env, params) {
  const user = await requireUser(request, env);
  await run(env, 'DELETE FROM reposts WHERE post_id = ? AND user_id = ?', params.id, user.id);
  const row = await one(env, 'SELECT COUNT(*) AS total FROM reposts WHERE post_id = ?', params.id);
  return json({ reposted: false, repost_count: Number(row?.total ?? 0) });
}

/** GET /api/posts/:id/reposts — accounts that reposted a post the viewer can see. */
async function listPostReposters(request, env, params) {
  const viewer = await currentUser(request, env);
  await assertCanViewPost(env, params.id, viewer?.id ?? null);
  const rows = await all(
    env,
    `SELECT r.user_id, r.created_at, u.username, u.avatar_key, u.is_verified
       FROM reposts r JOIN users u ON u.id = r.user_id
      WHERE r.post_id = ? AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
      ORDER BY r.created_at DESC LIMIT 100`,
    params.id
  );
  return json({
    users: rows.map((row) => ({
      id: row.user_id,
      username: row.username,
      avatar_url: mediaUrl(request, row.avatar_key, env) ?? '',
      is_verified: Number(row.is_verified ?? 0),
      reposted_at: row.created_at,
    })),
  });
}

/** GET /api/users/:username/reposts — posts an account reposted, newest first. */
async function listUserReposts(request, env, params) {
  const viewer = await currentUser(request, env);
  const account = await one(
    env,
    'SELECT id, username, avatar_key FROM users WHERE lower(username) = lower(?)',
    params.username
  );
  if (!account) throw new HttpError(404, 'not_found', 'No such account');
  if (!(await canViewPrivateAccount(env, account.id, viewer?.id ?? null))) {
    throw new HttpError(403, 'private_account', 'This account is private');
  }
  const rows = await all(
    env,
    `SELECT ${POST_COLUMNS}, r.user_id AS reposter_id, ru.username AS reposter_username,
            ru.avatar_key AS reposter_avatar_key, r.created_at AS reposted_at
       FROM reposts r
       JOIN posts p ON p.id = r.post_id
       JOIN users u ON u.id = p.user_id
       JOIN users ru ON ru.id = r.user_id
      WHERE r.user_id = ?
        AND p.deleted_at IS NULL
        AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
        AND (COALESCE(u.is_private, 0) = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) OR u.id = ?)
        AND ${POST_AUDIENCE_VISIBILITY}
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = ? AND b.blocked_id = r.user_id) OR (b.blocker_id = r.user_id AND b.blocked_id = ?))
      ORDER BY r.created_at DESC LIMIT 100`,
    viewer?.id ?? '', viewer?.id ?? '',
    account.id,
    viewer?.id ?? '', viewer?.id ?? '',
    ...audienceParams(viewer?.id ?? ''),
    viewer?.id ?? '', viewer?.id ?? ''
  );
  const posts = await mapPosts(request, env, rows, viewer?.id ?? null);
  return json({
    posts: posts.map((post, index) => ({
      ...post,
      reposted_by: {
        id: rows[index].reposter_id,
        username: rows[index].reposter_username,
        avatar_url: mediaUrl(request, rows[index].reposter_avatar_key, env) ?? '',
        reposted_at: rows[index].reposted_at,
      },
    })),
  });
}

async function likePost(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const post = await assertCanViewPost(env, params.id, user.id);
  if (body.liked) {
    const inserted = await run(
      env,
      'INSERT OR IGNORE INTO likes (post_id, user_id, created_at) VALUES (?,?,?)',
      params.id,
      user.id,
      now()
    );
    // Only a like that created a row is news; retries and repeat taps must not
    // notify the author again.
    if (Number(inserted?.meta?.changes ?? 0) > 0) {
      await saveEngagement(env, user.id, params.id, 'like');
      await notify(request, env, post.user_id, user.id, 'like', params.id);
    }
  } else {
    const removed = await run(env, 'DELETE FROM likes WHERE post_id = ? AND user_id = ?', params.id, user.id);
    if (removed?.meta?.changes) await saveEngagement(env, user.id, params.id, 'unlike');
  }
  const row = await one(env, 'SELECT COUNT(*) AS total FROM likes WHERE post_id = ?', params.id);
  return json({ liked: Boolean(body.liked), like_count: Number(row?.total ?? 0) });
}

/** POST or DELETE /api/comments/:id/like — likes on a comment notify only its author. */
async function likeComment(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const comment = await one(env, 'SELECT id, post_id, user_id, deleted_at FROM comments WHERE id = ?', params.id);
  if (!comment || comment.deleted_at) throw new HttpError(404, 'not_found', 'No such comment');
  const post = await assertCanViewPost(env, comment.post_id, user.id);
  const wanted = request.method === 'DELETE' ? false : Boolean(body.liked);
  if (wanted) {
    const inserted = await run(
      env,
      'INSERT OR IGNORE INTO comment_likes (comment_id, user_id, created_at) VALUES (?,?,?)',
      comment.id,
      user.id,
      now()
    );
    // A like on the post owner's own comment is not a separate action: the
    // author and the post owner are the same person. Only a new row is news.
    if (Number(inserted?.meta?.changes ?? 0) > 0 && comment.user_id !== user.id && comment.user_id !== post.user_id) {
      await notify(request, env, comment.user_id, user.id, 'comment_like', comment.post_id, { target: 'comments', commentId: comment.id });
    }
  } else {
    await run(env, 'DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?', comment.id, user.id);
  }
  const row = await one(env, 'SELECT COUNT(*) AS total FROM comment_likes WHERE comment_id = ?', comment.id);
  return json({ liked: wanted, like_count: Number(row?.total ?? 0) });
}

async function savePost(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  await assertCanViewPost(env, params.id, user.id);
  if (body.saved) {
    const saved = await run(
      env,
      'INSERT OR IGNORE INTO saves (post_id, user_id, created_at) VALUES (?,?,?)',
      params.id,
      user.id,
      now()
    );
    if (saved?.meta?.changes) await saveEngagement(env, user.id, params.id, 'save');
  } else {
    const removed = await run(env, 'DELETE FROM saves WHERE post_id = ? AND user_id = ?', params.id, user.id);
    if (removed?.meta?.changes) await saveEngagement(env, user.id, params.id, 'unsave');
  }
  return json({ saved: Boolean(body.saved) });
}

async function listSavedPosts(request, env) {
  const user = await requireUser(request, env);
  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 100) || 100));
  const rows = await all(
    env,
    `${POST_SELECT}
      AND p.id IN (SELECT post_id FROM saves WHERE user_id = ?)
      ORDER BY (SELECT s.created_at FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) DESC
      LIMIT ?`,
    ...postSelectParams(user.id), user.id, user.id, limit
  );
  return json({ posts: await mapPosts(request, env, rows, user.id) });
}

async function listComments(request, env, params) {
  const viewer = await currentUser(request, env);
  const url = new URL(request.url);
  const limitRaw = url.searchParams.get('limit');
  const paged = limitRaw !== null && limitRaw !== '';
  const empty = () => json(paged ? { comments: [], next_cursor: null } : []);
  const post = await assertCanViewPost(env, params.id, viewer?.id ?? null);
  if (Number(post.allow_comments ?? 1) === 0) return empty();
  const viewerId = viewer?.id ?? null;
  if (!paged) {
    const rows = await filterCommentRowsForViewer(env, viewerId, await commentRowsForPostIds(env, [params.id], viewerId));
    return json(rows.map((row) => mapCommentRow(request, env, row)));
  }
  const limit = Math.min(100, Math.max(1, Number(limitRaw) || 30));
  const cursorRaw = url.searchParams.get('cursor') ?? '';
  let cursor = null;
  if (cursorRaw) {
    try {
      const parsed = JSON.parse(atob(cursorRaw));
      if (parsed && typeof parsed.created_at === 'string' && typeof parsed.id === 'string') {
        cursor = { created_at: parsed.created_at, id: parsed.id };
      }
    } catch { cursor = null; }
  }
  const page = await commentPageRows(env, params.id, viewerId, { limit, cursor });
  const visibleRows = await filterCommentRowsForViewer(env, viewerId, page.rows);
  return json({
    comments: visibleRows.map((row) => mapCommentRow(request, env, row)),
    next_cursor: page.hasMore && page.last
      ? btoa(JSON.stringify({ created_at: page.last.created_at, id: page.last.id }))
      : null,
  });
}

/** POST or DELETE /api/comments/:id/pin — the post owner pins one top-level comment. */
async function pinComment(request, env, params) {
  const user = await requireUser(request, env);
  const comment = await one(env, 'SELECT id, post_id, parent_id, deleted_at FROM comments WHERE id = ?', params.id);
  if (!comment || comment.deleted_at) throw new HttpError(404, 'not_found', 'No such comment');
  if (comment.parent_id) throw new HttpError(400, 'invalid_pin', 'Only top-level comments can be pinned');
  const post = await one(env, 'SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL', comment.post_id);
  if (!post || post.user_id !== user.id) {
    throw new HttpError(403, 'forbidden', 'Only the post owner can pin comments');
  }
  const wanted = request.method !== 'DELETE';
  if (wanted) {
    await run(
      env,
      `INSERT INTO comment_pins (post_id, comment_id, pinned_by, created_at) VALUES (?,?,?,?)
       ON CONFLICT(post_id) DO UPDATE SET comment_id = excluded.comment_id, pinned_by = excluded.pinned_by, created_at = excluded.created_at`,
      comment.post_id,
      comment.id,
      user.id,
      now()
    );
  } else {
    await run(env, 'DELETE FROM comment_pins WHERE post_id = ? AND comment_id = ?', comment.post_id, comment.id);
  }
  return json({ pinned: wanted, comment_id: comment.id });
}

async function addComment(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const rawText = String(body.body ?? body.text ?? '');
  if (characterCount(rawText) > COMMENT_LIMIT) throw new HttpError(400, 'comment_too_long', 'Use up to 2,200 characters');
  const text = rawText.trim();
  if (!text) throw new HttpError(400, 'empty_comment', 'Write something first');
  const post = await assertCanViewPost(env, params.id, user.id);
  if (Number(post.allow_comments ?? 1) === 0) throw new HttpError(403, 'comments_disabled', 'Comments are turned off for this post');

  // Creator-controlled comment audience and hidden-word filters.
  const ownerSettings = await commentUserSettings(env, post.user_id);
  const postFilter = await postCommentFilter(env, post.user_id, params.id);
  const audience = await commentOwnerCanReceive(env, post.user_id, user.id, postFilter, ownerSettings);
  if (!audience.ok) throw new HttpError(403, audience.code, audience.message);

  // Temporary restriction from repeated or serious comment violations.
  const restriction = await activeCommentRestriction(env, user.id);
  if (restriction) throw commentRestrictedError(restriction);

  // Cheap abuse controls before any moderation work: flood and exact repeats.
  const recentCount = await one(env,
    'SELECT COUNT(*) AS count FROM comments WHERE user_id = ? AND created_at > ? AND deleted_at IS NULL',
    user.id, new Date(Date.now() - 5 * 60_000).toISOString());
  if (Number(recentCount?.count ?? 0) >= COMMENT_MOD_MAX_PER_5_MIN) {
    throw new HttpError(429, 'comment_rate_limited', 'You are commenting too fast. Wait a few minutes and try again.');
  }
  const storedText = text.slice(0, 2000);
  const duplicate = await one(env,
    'SELECT id FROM comments WHERE user_id = ? AND post_id = ? AND lower(trim(body)) = lower(trim(?)) AND created_at > ? AND deleted_at IS NULL LIMIT 1',
    user.id, params.id, storedText, new Date(Date.now() - 10 * 60_000).toISOString());
  if (duplicate) throw new HttpError(409, 'duplicate_comment', 'You already posted this comment.');

  // A reply is stored flat under its top-level comment, matching the app's
  // one-level thread model. A parent must be publicly visible on this post.
  const requestedParent = String(body.parent_id ?? body.parentId ?? body.reply_to_id ?? '').trim();
  let parentId = null;
  let parent = null;
  if (requestedParent) {
    parent = await one(env,
      "SELECT id, post_id, parent_id, user_id, body FROM comments WHERE id = ? AND deleted_at IS NULL AND COALESCE(moderation_status, 'visible') = 'visible'",
      requestedParent);
    if (!parent || parent.post_id !== params.id) {
      throw new HttpError(400, 'invalid_parent', 'The comment you replied to is no longer available');
    }
    parentId = parent.parent_id ?? parent.id;
  }

  // Fast local screen first, then contextual AI only when a signal needs it.
  const decision = await moderateCommentForWorker(env, {
    text: storedText,
    parentText: parent?.body ?? '',
  });
  let action = decision.recommendedAction;
  // Spam is held/quarantined rather than offered as an editable warning.
  if (decision.category === 'spam' && action === 'warn') action = 'hold';

  const id = crypto.randomUUID();
  const createdAt = now();
  const priorViolations = await countRecentCommentViolations(env, user.id);

  if (action === 'warn') {
    await recordCommentEvent(env, {
      commentId: null, userId: user.id, postId: params.id, action: 'warned',
      category: decision.category, severity: decision.severity, confidence: decision.confidence,
      provider: decision.provider, detected: decision.detected, confirmed: false,
      explanation: decision.explanation, signals: decision.signals, createdAt,
    });
    // First violation is a warning; a second within 30 days restricts commenting.
    if (priorViolations >= 1) {
      const restrictionNow = await createCommentRestriction(env, user.id, {
        hours: 24,
        reason: `Automated comment protection: repeated warning (${moderationCategoryLabel(decision.category)})`,
        category: decision.category, severity: decision.severity, postId: params.id,
      });
      throw commentRestrictedError(restrictionNow);
    }
    throw commentWarningError();
  }

  if (action === 'hold') {
    // Borderline or AI-unavailable content is stored but never made public.
    await insertCommentRecord(env, {
      id, postId: params.id, userId: user.id, body: storedText, parentId, createdAt,
      status: 'pending', decision, reason: decision.explanation,
    });
    await recordCommentEvent(env, {
      commentId: id, userId: user.id, postId: params.id, action: 'held',
      category: decision.category, severity: decision.severity, confidence: decision.confidence,
      provider: decision.provider, detected: decision.detected, confirmed: false,
      explanation: decision.explanation, signals: decision.signals, createdAt,
    });
    if (priorViolations >= 2) {
      const restrictionNow = await createCommentRestriction(env, user.id, {
        hours: 24,
        reason: `Automated comment protection: repeated held comments (${moderationCategoryLabel(decision.category)})`,
        category: decision.category, severity: decision.severity, commentId: id, postId: params.id,
      });
      throw commentRestrictedError(restrictionNow);
    }
    return json(commentPostRow(request, env, user, {
      id, postId: params.id, text: storedText, parentId, createdAt, moderationStatus: 'pending',
    }), 201);
  }

  if (action === 'block') {
    // Severe hate or credible threats: block from public view, keep the row
    // for moderator review, restrict temporarily and escalate repeat abuse.
    await insertCommentRecord(env, {
      id, postId: params.id, userId: user.id, body: storedText, parentId, createdAt,
      status: 'blocked', decision, reason: decision.explanation,
    });
    await recordCommentEvent(env, {
      commentId: id, userId: user.id, postId: params.id, action: 'blocked',
      category: decision.category, severity: decision.severity, confidence: decision.confidence,
      provider: decision.provider, detected: true,
      confirmed: Boolean(decision.confirmed || decision.severity === 'critical' || decision.severity === 'high'),
      explanation: decision.explanation, signals: decision.signals, createdAt,
    });
    const seriousPrior = await countRecentSeriousViolations(env, user.id);
    const hours = decision.severity === 'critical' ? 168 : 72;
    let restrictionNow = await createCommentRestriction(env, user.id, {
      hours,
      reason: `Automated comment protection: ${moderationCategoryLabel(decision.category)} (${decision.severity} severity)`,
      category: decision.category, severity: decision.severity, commentId: id, postId: params.id,
    });
    if (seriousPrior >= 2) {
      // Persistent serious abuse: extend the temporary restriction and flag
      // the account for moderator review. Never auto-ban permanently.
      const escalatedUntil = new Date(Date.now() + 30 * 86_400_000).toISOString();
      await run(env,
        "UPDATE moderation_enforcements SET expires_at = ?, reason = ? WHERE id = ? AND status = 'active'",
        escalatedUntil,
        `Automated comment protection: repeated serious violations; ${moderationCategoryLabel(decision.category)} (${decision.severity} severity); escalated for moderator review`,
        restrictionNow.id);
      await recordCommentEvent(env, {
        commentId: id, userId: user.id, postId: params.id, action: 'account_escalation',
        category: decision.category, severity: decision.severity, confidence: decision.confidence,
        provider: decision.provider, detected: true, confirmed: true,
        explanation: 'Repeated serious comment violations; temporary restriction extended for 30 days and account flagged for moderator review. No permanent ban was applied automatically.',
        signals: decision.signals, createdAt,
      });
      restrictionNow = { ...restrictionNow, expires_at: escalatedUntil };
    }
    throw commentBlockedError(Boolean(restrictionNow));
  }

  // Safe to publish, possibly hidden by creator filters / offensive-word filter.
  const hiddenByWord = containsHiddenWord(storedText, ownerSettings.keywords);
  const hiddenByOffensive = decision.offensive && postFilter.hideOffensive !== false && user.id !== post.user_id;
  const hidden = hiddenByWord || hiddenByOffensive;
  const status = hidden ? 'hidden' : 'visible';
  const hiddenReason = hiddenByWord
    ? 'Hidden by post comment filters'
    : hiddenByOffensive ? 'Hidden by the offensive-word filter' : decision.explanation;
  const storedDecision = hidden
    ? { ...decision, category: hiddenByWord ? 'hidden_word' : 'offensive_word', severity: 'low', confidence: 1, provider: 'filters' }
    : decision;
  await insertCommentRecord(env, {
    id, postId: params.id, userId: user.id, body: storedText, parentId, createdAt,
    status, decision: storedDecision, reason: hiddenReason,
  });
  if (hidden) {
    await recordCommentEvent(env, {
      commentId: id, userId: user.id, postId: params.id, action: 'hidden',
      category: storedDecision.category, severity: 'low', confidence: 1, provider: 'filters',
      detected: true, confirmed: false, explanation: hiddenReason, signals: decision.signals, createdAt,
    });
    return json(commentPostRow(request, env, user, {
      id, postId: params.id, text: storedText, parentId, createdAt, moderationStatus: 'hidden',
    }), 201);
  }

  await saveEngagement(env, user.id, params.id, 'comment');
  // A comment on the owner's post notifies the post owner once. A direct
  // reply also notifies the parent comment author, unless that person is the
  // post owner (the single comment notification already covers that action).
  await notify(request, env, post.user_id, user.id, 'comment', params.id, { target: 'comments', commentId: id });
  if (parent && parent.user_id !== post.user_id) {
    await notify(request, env, parent.user_id, user.id, 'comment_reply', params.id, { target: 'comments', commentId: id });
  }
  // The scheduler answers after grounding the reply in public post media and thread context.
  await queueAiCommentReply(env, { post: { id: params.id, user_id: post.user_id }, commentId: id, parent,
    userId: user.id, body: text, timestamp: createdAt }).catch((error) => {
    console.error('AI reply was not queued', error?.name ?? 'Error');
  });
  return json(commentPostRow(request, env, user, {
    id, postId: params.id, text: storedText, parentId, createdAt, moderationStatus: 'visible',
  }), 201);
}

/** DELETE /api/comments/:id — the author, post owner or staff can remove it. */
async function deleteComment(request, env, params) {
  const user = await requireUser(request, env);
  const comment = await one(env, 'SELECT id, post_id, user_id, parent_id, deleted_at FROM comments WHERE id = ?', params.id);
  if (!comment || comment.deleted_at) throw new HttpError(404, 'not_found', 'No such comment');
  const ownsComment = comment.user_id === user.id;
  const post = await one(env, 'SELECT user_id FROM posts WHERE id = ?', comment.post_id);
  const ownsPost = post?.user_id === user.id;
  const staff = !ownsComment && !ownsPost ? await isStaffAccount(env, user.email) : false;
  if (!ownsComment && !ownsPost && !staff) throw new HttpError(403, 'forbidden', 'That comment is not yours');
  const notice = await moderationRemovalNotice(request, staff, user, 'comment');
  const ts = now();
  if (notice) {
    const audit = moderationAuditReason(`Removed comment ${comment.id} on post ${comment.post_id}`, notice);
    const results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO notifications (id,user_id,actor_id,type,post_id,comment_id,moderation_reason,moderation_content_type,created_at)
        SELECT ?,user_id,?,'moderation_removed',NULL,?,?,?,? FROM comments WHERE id=? AND deleted_at IS NULL`)
        .bind(notice.id, notice.actorId, comment.id, notice.storedReason, 'comment', ts, comment.id),
      env.DB.prepare(`INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at)
        SELECT ?,?,user_id,'comment_deleted',?,? FROM comments WHERE id=? AND deleted_at IS NULL`)
        .bind(crypto.randomUUID(), notice.actorId, audit, ts, comment.id),
      env.DB.prepare('UPDATE comments SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').bind(ts, comment.id),
    ]);
    if (Number(results[2]?.meta?.changes ?? 0) !== 1) throw new HttpError(404, 'not_found', 'This comment was already removed.');
    inBackground(request, sendPush(env, comment.user_id, user.id, 'moderation_removed', null, { notificationId: notice.id }));
  } else {
    await run(env, 'UPDATE comments SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL', ts, comment.id);
  }
  // A deleted pinned comment (and its replies) leaves no pin behind.
  await run(env, 'DELETE FROM comment_pins WHERE comment_id = ? OR comment_id IN (SELECT id FROM comments WHERE parent_id = ?)', comment.id, comment.id).catch(() => {});
  return json({ deleted: true, id: comment.id });
}


/* -------------------------------------------------------------------------- */
/* AI content moderation                                                      */
/* -------------------------------------------------------------------------- */

async function inspectR2Media(env, key, fallbackType) {
  if (String(env.AI_MODERATION_ENABLED ?? '').toLowerCase() !== 'true') {
    return { enabled: false, decision: 'approved', category: 'not_scanned', score: 0, provider: 'sightengine' };
  }
  const object = await env.FILES.get(key);
  if (!object) throw new HttpError(400, 'invalid_media', 'Uploaded media is missing');
  const mimeType = object.httpMetadata?.contentType || fallbackType || 'application/octet-stream';
  // Uploaded videos are excluded from automatic moderation. Still images,
  // including a video's poster, continue through the image scanner.
  if (mimeType.toLowerCase().startsWith('video/')) {
    return { enabled: false, decision: 'approved', category: 'video_scan_excluded', score: 0, provider: 'sightengine' };
  }
  try {
    return await scanMediaWithSightengine(env, { bytes: await object.arrayBuffer(), mimeType, fileName: key.split('/').pop() || 'upload' });
  } catch (error) {
    if (String(env.AI_MODERATION_ENABLED ?? '').toLowerCase() !== 'true') {
      return { enabled: false, decision: 'approved', category: 'not_scanned', score: 0, provider: 'sightengine' };
    }
    console.error('AI moderation scan failed', {
      media: mimeType.startsWith('video/') ? 'video' : 'image',
      providerStatus: Number.isInteger(error?.providerStatus) ? error.providerStatus : null,
      providerCode: Number.isInteger(error?.providerCode) ? error.providerCode : null,
    });
    throw new HttpError(503, 'moderation_unavailable', 'Esogram could not complete the safety scan. Your content has not been published; please try again later.');
  }
}

function combineModerationResults(results) {
  const active = results.filter((result) => result?.enabled);
  if (!active.length) return { enabled: false, decision: 'approved', category: 'not_scanned', score: 0, provider: 'sightengine', evidence: null };
  const rank = { approved: 0, review: 1, blocked: 2 };
  const selected = active.reduce((best, item) => rank[item.decision] > rank[best.decision] ? item : best, active[0]);
  return { ...selected, score: Math.max(...active.map((item) => Number(item.score ?? 0))),
    evidence: { scans: active.map((item) => ({ category: item.category, score: item.score, scores: item.scores, provider_request_id: item.provider_request_id })) } };
}

async function saveAiModerationItem(env, input) {
  const result = input.result;
  if (!result?.enabled || result.decision === 'approved') return null;
  if (result.provider_request_id) {
    const existing = await one(env, 'SELECT id FROM ai_moderation_items WHERE provider_request_id=?', result.provider_request_id);
    if (existing) return existing.id;
  }
  const id = crypto.randomUUID(), createdAt = now();
  await run(env, 'INSERT OR IGNORE INTO ai_moderation_items (id,user_id,content_type,content_id,media_key,preview_key,media_type,status,category,score,provider,provider_request_id,evidence_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, input.userId, input.contentType, input.contentId, input.mediaKey, input.previewKey || input.mediaKey,
    input.mediaType, result.decision, result.category, Number(result.score ?? 0), result.provider || 'sightengine',
    result.provider_request_id || null, JSON.stringify(result.evidence ?? {}), createdAt);
  if (result.provider_request_id) {
    const stored = await one(env, 'SELECT id FROM ai_moderation_items WHERE provider_request_id=?', result.provider_request_id);
    if (stored && stored.id !== id) return stored.id;
  }
  return id;
}

async function moderationAiStatus(request, env) {
  await requireModerator(request, env);
  const enabled = String(env.AI_MODERATION_ENABLED ?? '').toLowerCase() === 'true';
  const configured = Boolean(env.SIGHTENGINE_API_USER && env.SIGHTENGINE_API_SECRET);
  return json({ provider: 'Sightengine', enabled, configured, active: enabled && configured,
    message: enabled && configured ? 'AI moderation is active.' : 'Add Sightengine API credentials and enable AI_MODERATION_ENABLED to activate scanning.' });
}

async function moderationAiQueue(request, env) {
  await requireModerator(request, env);
  const status = new URL(request.url).searchParams.get('status') || 'pending';
  const where = status === 'all' ? '' : status === 'pending' ? "WHERE i.status IN ('review','blocked') OR a.status='open'" : 'WHERE i.status = ?';
  const sql = 'SELECT i.*,u.username,u.email,a.id AS appeal_id,a.reason AS appeal_reason,a.status AS appeal_status ' +
    'FROM ai_moderation_items i JOIN users u ON u.id=i.user_id LEFT JOIN ai_moderation_appeals a ON a.item_id=i.id ' +
    where + " ORDER BY CASE WHEN a.status='open' THEN 0 ELSE 1 END, i.score DESC, i.created_at DESC LIMIT 200";
  return json({ items: await all(env, sql, ...(status === 'all' || status === 'pending' ? [] : [status])) });
}

async function moderationAiMedia(request, env, params) {
  await requireModerator(request, env);
  const item = await one(env, 'SELECT preview_key,media_key FROM ai_moderation_items WHERE id=?', params.id);
  if (!item) throw new HttpError(404, 'not_found', 'Moderation item not found');
  if (item.media_type === 'live') throw new HttpError(404, 'preview_unavailable', 'Live broadcast frames are not retained as preview files');
  const object = await env.FILES.get(item.preview_key || item.media_key);
  if (!object) throw new HttpError(404, 'not_found', 'Preview is no longer available');
  const headers = new Headers(CORS);
  object.writeHttpMetadata(headers);
  headers.set('cache-control', 'private, no-store');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(object.body, { headers });
}

async function reviewAiModerationItem(request, env, params) {
  const moderator = await requireModerator(request, env);
  const body = await request.json().catch(() => ({}));
  const action = String(body.action ?? ''), note = String(body.note ?? '').trim().slice(0, 1000);
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'invalid_action', 'Choose approve or reject');
  const item = await one(env, 'SELECT * FROM ai_moderation_items WHERE id=?', params.id);
  if (!item) throw new HttpError(404, 'not_found', 'Moderation item not found');
  const status = action === 'approve' ? 'approved' : 'rejected', ts = now();
  const auditId = crypto.randomUUID();
  const claimed = 'EXISTS (SELECT 1 FROM moderation_audit WHERE id=?)';
  const statements = [
    env.DB.prepare(`INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at)
      SELECT ?,?,i.user_id,?,?,? FROM ai_moderation_items i WHERE i.id=?
      AND (i.status IN ('review','blocked') OR EXISTS (
        SELECT 1 FROM ai_moderation_appeals a WHERE a.item_id=i.id AND a.status='open'
      ))`).bind(auditId, moderator.id, action === 'approve' ? 'ai_content_approved' : 'ai_content_rejected', note || item.category, ts, item.id),
    env.DB.prepare(`UPDATE ai_moderation_items SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE id=? AND ${claimed}`)
      .bind(status, moderator.id, ts, note || null, item.id, auditId),
  ];
  const contentTable = { post: 'posts', story: 'stories', reel: 'posts' }[item.content_type];
  if (contentTable) {
    statements.push(env.DB.prepare(`UPDATE ${contentTable} SET moderation_status=? WHERE id=? AND user_id=? AND ${claimed}`)
      .bind(action === 'approve' ? 'approved' : 'blocked', item.content_id, item.user_id, auditId));
  }
  statements.push(
    env.DB.prepare(`UPDATE ai_moderation_appeals SET status=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE item_id=? AND status='open' AND ${claimed}`)
      .bind(action === 'approve' ? 'accepted' : 'denied', moderator.id, ts, note || null, item.id, auditId),
  );
  const [review] = await env.DB.batch(statements);
  if (!review.meta?.changes) throw new HttpError(409, 'already_reviewed', 'This item has already been reviewed');
  if (item.content_type === 'live' && action === 'reject') {
    const live = await one(env, 'SELECT stream_uid,status FROM live_sessions WHERE id=?', item.content_id);
    if (live && live.status !== 'ended') {
      try { await streamApi(env, '/live_inputs/' + encodeURIComponent(live.stream_uid) + '/disable', 'POST'); } catch (error) { console.error('Could not stop rejected live broadcast', error); }
      await run(env, "UPDATE live_sessions SET status='ended',ended_at=COALESCE(ended_at,?) WHERE id=?", ts, item.content_id);
    }
  }
  if (item.content_type === 'post' && action === 'approve') await run(env, 'UPDATE notifications SET read_at=? WHERE type=? AND post_id=? AND read_at IS NULL', ts, 'ai_moderation', item.content_id);
  return json({ success: true, status });
}

async function createAiModerationAppeal(request, env, params) {
  const user = await requireUser(request, env), body = await request.json().catch(() => ({}));
  const reason = String(body.reason ?? '').trim().slice(0, 2000);
  if (reason.length < 10) throw new HttpError(400, 'appeal_too_short', 'Please explain why this decision should be reviewed (at least 10 characters).');
  const item = await one(env, 'SELECT id,status,user_id FROM ai_moderation_items WHERE id=? AND user_id=?', params.id, user.id);
  if (!item) throw new HttpError(404, 'not_found', 'Moderation decision not found');
  const id = crypto.randomUUID(), ts = now();
  const result = await run(env, `INSERT INTO ai_moderation_appeals (id,item_id,user_id,reason,status,created_at)
    SELECT ?,id,user_id,?,'open',? FROM ai_moderation_items WHERE id=? AND user_id=? AND status IN ('blocked','rejected')
    ON CONFLICT(item_id) DO NOTHING`, id, reason, ts, item.id, user.id);
  const appeal = await one(env, 'SELECT id,status,created_at FROM ai_moderation_appeals WHERE item_id=? AND user_id=?', item.id, user.id);
  if (!appeal) throw new HttpError(409, 'not_appealable', 'Only blocked or rejected content can be appealed');
  return json({ appeal }, result.meta?.changes ? 201 : 200);
}

async function listMyContentAppeals(request, env) {
  const user = await requireUser(request, env);
  const items = await all(env, `SELECT i.id, i.content_type, i.category, i.created_at,
    a.id AS appeal_id, a.status AS appeal_status, a.created_at AS appeal_created_at
    FROM ai_moderation_items i LEFT JOIN ai_moderation_appeals a ON a.item_id=i.id AND a.user_id=i.user_id
    WHERE i.user_id=? AND (i.status IN ('blocked','rejected') OR a.id IS NOT NULL)
    ORDER BY i.created_at DESC, i.id DESC`, user.id);
  return json({ items });
}

async function moderationAiAppeals(request, env) {
  await requireModerator(request, env);
  return json({ appeals: await all(env, 'SELECT a.*,u.username,u.email,i.content_type,i.content_id,i.category,i.score FROM ai_moderation_appeals a JOIN users u ON u.id=a.user_id JOIN ai_moderation_items i ON i.id=a.item_id ORDER BY a.created_at DESC LIMIT 200') });
}


async function hashModerationToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function startLiveStreamModeration(request, env, live) {
  if (String(env.AI_MODERATION_ENABLED ?? '').toLowerCase() !== 'true') return;
  if (!env.SIGHTENGINE_API_USER || !env.SIGHTENGINE_API_SECRET) {
    throw new HttpError(503, 'live_moderation_not_configured', 'AI safety monitoring is not configured for live broadcasts');
  }
  if (!live.playback_hls) throw new HttpError(503, 'live_moderation_no_hls', 'Live playback is not available for AI safety monitoring');
  const existing = await one(env, 'SELECT id,status FROM ai_live_moderation_jobs WHERE live_id=?', live.id);
  if (existing) {
    if (existing.status === 'failed') throw new HttpError(503, 'live_moderation_failed', 'AI safety monitoring failed to start');
    return;
  }

  const token = crypto.randomUUID() + crypto.randomUUID();
  const tokenHash = await hashModerationToken(token);
  const jobId = crypto.randomUUID(), ts = now();
  await run(env, 'INSERT INTO ai_live_moderation_jobs (id,live_id,owner_id,callback_token_hash,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
    jobId, live.id, live.owner_id, tokenHash, 'starting', ts, ts);

  const callbackUrl = originOf(request) + '/api/moderation/sightengine/live-callback?token=' + encodeURIComponent(token);
  const params = new URLSearchParams({
    stream_url: live.playback_hls,
    models: String(env.SIGHTENGINE_MODELS || 'nudity-2.1'),
    callback_url: callbackUrl,
    api_user: String(env.SIGHTENGINE_API_USER),
    api_secret: String(env.SIGHTENGINE_API_SECRET),
  });
  let response, payload;
  try {
    response = await fetch('https://api.sightengine.com/1.0/video/check.json?' + params.toString());
    payload = await response.json();
  } catch {
    await run(env, "UPDATE ai_live_moderation_jobs SET status='failed',updated_at=? WHERE id=?", now(), jobId);
    throw new HttpError(503, 'live_moderation_unavailable', 'AI safety monitoring could not connect to its provider');
  }
  if (!response.ok || payload?.status !== 'success' || !payload?.media?.id) {
    await run(env, "UPDATE ai_live_moderation_jobs SET status='failed',updated_at=? WHERE id=?", now(), jobId);
    throw new HttpError(503, 'live_moderation_unavailable', 'AI safety monitoring could not start');
  }
  await run(env, "UPDATE ai_live_moderation_jobs SET provider_media_id=?,status='started',updated_at=? WHERE id=? AND status='starting'",
    payload.media.id, now(), jobId);
}

async function sightengineLiveCallback(request, env) {
  const token = new URL(request.url).searchParams.get('token') || '';
  if (token.length < 48) throw new HttpError(401, 'invalid_callback', 'Invalid callback token');
  const tokenHash = await hashModerationToken(token);
  const job = await one(env, 'SELECT * FROM ai_live_moderation_jobs WHERE callback_token_hash=?', tokenHash);
  if (!job) throw new HttpError(401, 'invalid_callback', 'Unknown callback token');
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== 'object') throw new HttpError(400, 'invalid_callback', 'Invalid callback payload');
  const mediaId = payload.media?.id ? String(payload.media.id) : null;
  if (job.provider_media_id && mediaId && job.provider_media_id !== mediaId) {
    throw new HttpError(403, 'callback_media_mismatch', 'Callback media does not match the live job');
  }
  if (!job.provider_media_id && mediaId) {
    await run(env, 'UPDATE ai_live_moderation_jobs SET provider_media_id=? WHERE id=?', mediaId, job.id);
  }

  const frames = Array.isArray(payload.data?.frames) ? payload.data.frames : [];
  let stopBroadcast = false;
  for (const frame of frames) {
    const result = classifySightengineResult(frame);
    if (!result || result.decision === 'approved') continue;
    result.enabled = true;
    result.provider = 'sightengine';
    result.provider_request_id = String(mediaId || job.id) + ':' + String(frame.info?.id || frame.info?.position || 'frame') + ':' + result.category;
    result.evidence = { ...(result.evidence || {}), frame_position_ms: Number(frame.info?.position ?? 0), stream_status: String(payload.data?.status ?? 'ongoing') };
    await saveAiModerationItem(env, {
      userId: job.owner_id,
      contentType: 'live',
      contentId: job.live_id,
      mediaKey: 'live:' + job.live_id,
      previewKey: null,
      mediaType: 'live',
      result,
    });
    if (result.decision === 'blocked') stopBroadcast = true;
  }

  const ts = now();
  await run(env, 'UPDATE ai_live_moderation_jobs SET status=?,updated_at=?,last_event_at=? WHERE id=?',
    String(payload.data?.status || 'ongoing'), ts, ts, job.id);
  if (stopBroadcast) {
    const live = await one(env, 'SELECT stream_uid,status FROM live_sessions WHERE id=?', job.live_id);
    if (live && live.status !== 'ended') {
      try { await streamApi(env, '/live_inputs/' + encodeURIComponent(live.stream_uid) + '/disable', 'POST'); }
      catch (error) { console.error('Could not stop live after explicit-content alert', error); }
      await run(env, "UPDATE live_sessions SET status='ended',ended_at=COALESCE(ended_at,?) WHERE id=?", ts, job.live_id);
    }
  }
  return json({ received: true });
}

function postHashtags(caption, supplied = []) {
  const matches = Array.from(String(caption).matchAll(hashtagPattern), (match) => match[0].slice(1));
  const extra = Array.isArray(supplied) ? supplied : String(supplied || '').split(/[\s,]+/);
  const names = [...new Set([...matches, ...extra].map((tag) => String(tag).replace(/^#/, '').toLowerCase()).filter((tag) => /^[\p{L}\p{N}_]+$/u.test(tag)))];
  if (names.length > 5) throw new HttpError(400, 'too_many_hashtags', 'You can use up to 5 hashtags');
  return names;
}

async function captionMentionTargets(env, author, caption, requireAuthorVisibility = true) {
  const names = [...new Set(mentionsIn(caption))];
  const targets = [];
  for (const name of names) {
    if (name === String(author.username).toLowerCase()) continue;
    const existing = await one(env, 'SELECT id FROM users WHERE lower(username)=? AND deactivated_at IS NULL AND deletion_requested_at IS NULL', name);
    if (!existing) continue;
    const target = await storyMentionPermission(env, author.id, name);
    if (requireAuthorVisibility && Number(author.is_private ?? 0) && !(await one(env, 'SELECT 1 AS hit FROM follows WHERE follower_id=? AND following_id=?', target.id, author.id))) continue;
    targets.push(target);
  }
  return targets;
}

async function replayEditorPublish(request, env, id, userId) {
  const existing = await one(env, 'SELECT user_id,deleted_at,moderation_status,schedule_status,scheduled_at,caption,media_type,post_kind FROM posts WHERE id=?', id);
  if (!existing) return null;
  if (existing.user_id !== userId || existing.deleted_at || existing.schedule_status === 'cancelled') {
    throw new HttpError(409, 'publish_conflict', 'This draft cannot be posted again. Start a new draft.');
  }
  if (existing.moderation_status === 'blocked') {
    return json({ post: null, moderation: { id: null, status: 'blocked', category: 'unknown', score: 0 } }, 202);
  }
  if (existing.schedule_status === 'scheduled') {
    return json({ scheduled: true, scheduled_post: { id, scheduled_at: existing.scheduled_at, caption: existing.caption, media_type: existing.media_type, post_kind: existing.post_kind } }, 201);
  }
  return json(await postPayload(request, env, id, userId));
}

async function createPost(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const publishKey = body.publish_key;
  if (publishKey !== undefined && (typeof publishKey !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(publishKey))) {
    throw new HttpError(400, 'invalid_publish_key', 'Invalid post retry identifier.');
  }
  const id = publishKey ? `editor-${publishKey.toLowerCase()}` : crypto.randomUUID();
  if (publishKey) {
    const existing = await replayEditorPublish(request, env, id, user.id);
    if (existing) return existing;
  }
  const caption = String(body.caption ?? '');
  const issue = captionIssue(caption);
  if (issue) throw new HttpError(400, 'invalid_caption', issue);
  const locationId = String(body.location_id ?? '').trim();
  if (locationId && !(await one(env, 'SELECT id FROM locations WHERE id=?', locationId))) throw new HttpError(400, 'invalid_location', 'Choose an available place');
  const hashtags = postHashtags(caption, body.tags);
  const imageKey = String(body.image_key ?? '');
  if (!imageKey) throw new HttpError(400, 'missing_media', 'Upload media first');
  if (!imageKey.startsWith(`post/${user.id}/`) || !(await env.FILES.head(imageKey))) {
    throw new HttpError(400, 'invalid_media', 'Upload your post media before publishing');
  }
  const mediaType = body.media_type === 'video' ? 'video' : 'image';
  // Video posters are still scanned before allowing the post into any feed.
  const posterKey = String(body.poster_key ?? '');
  if (posterKey) {
    if (!posterKey.startsWith(`post/${user.id}/`) || !(await env.FILES.head(posterKey))) {
      throw new HttpError(400, 'invalid_poster', 'Upload the video poster before publishing');
    }
  }
  // A video with no poster is fine: the player shows its own first frame.
  // The Smart Media Engine also sends a 320 px thumbnail and a 1080 px preview,
  // and the numbers it measured. Both copies live in the same per-user folder
  // and must exist in R2 before the post is published.
  const thumbKey = String(body.thumb_key ?? '');
  const previewKey = String(body.preview_key ?? '');
  const lowKey = String(body.low_key ?? '');
  for (const [label, key] of [['thumb', thumbKey], ['preview', previewKey], ['low', lowKey]]) {
    if (!key) continue;
    if (!key.startsWith(`post/${user.id}/`) || !(await env.FILES.head(key))) {
      throw new HttpError(400, `invalid_${label}`, 'Upload the media variants before publishing');
    }
  }
  const extraSlides = Array.isArray(body.media) ? body.media.slice(0, 9) : [];
  const slides = await Promise.all(extraSlides.map(async (slide) => {
    const [key, poster, thumb, preview] = ['image_key', 'poster_key', 'thumb_key', 'preview_key']
      .map((field) => typeof slide?.[field] === 'string' ? slide[field].trim() : '');
    const keys = [key, poster, thumb, preview].filter(Boolean);
    if (!key || !(await Promise.all(keys.map(async (value) =>
      value.startsWith(`post/${user.id}/`) && Boolean(await env.FILES.head(value))
    ))).every(Boolean)) {
      throw new HttpError(400, 'invalid_media', 'Upload every carousel slide before publishing');
    }
    return { key, poster, thumb, preview, type: slide.media_type === 'video' ? 'video' : 'image' };
  }));
  const requestedPostKind = body.post_kind === 'reel' ? 'reel' : (body.post_kind === 'post' || body.post_kind === 'photo') ? 'photo' : '';
  const hasVideo = mediaType === 'video' || slides.some((slide) => slide.type === 'video');
  const hasPhoto = mediaType !== 'video' || slides.some((slide) => slide.type === 'image');
  // An explicit Reel publish stays in Reels even with mixed slides. Otherwise
  // pure videos are Reels and photos/mixed carousels are Grid photo posts.
  const postKind = requestedPostKind || (hasVideo && !hasPhoto ? 'reel' : 'photo');
  const rawMedia = body.media_metadata && typeof body.media_metadata === 'object' ? body.media_metadata : null;
  const safeNumber = (value, max) => {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? Math.min(Math.round(number), max) : null;
  };
  const safeText = (value, max) => {
    const text = String(value ?? '').trim();
    return text ? text.slice(0, max) : null;
  };
  const quality = rawMedia ? safeText(rawMedia.quality, 20) : null;
  const mediaMetadata = rawMedia
    ? {
        mimeType: safeText(rawMedia.optimized_mime_type, 80),
        originalBytes: safeNumber(rawMedia.original_bytes, 4 * 1024 * 1024 * 1024),
        optimizedBytes: safeNumber(rawMedia.optimized_bytes, 4 * 1024 * 1024 * 1024),
        originalWidth: safeNumber(rawMedia.original_width, 100000),
        originalHeight: safeNumber(rawMedia.original_height, 100000),
        optimizedWidth: safeNumber(rawMedia.optimized_width, 100000),
        optimizedHeight: safeNumber(rawMedia.optimized_height, 100000),
        durationMs: safeNumber(rawMedia.duration_ms, 86_400_000),
        frameRate: safeNumber(rawMedia.frame_rate, 1000),
        compressionFormat: safeText(rawMedia.format, 40),
      }
    : null;
  // The main file must really be in storage before a post is saved. A row
  // that points at a missing file is how broken reels were created.
  if (!(await env.FILES.head(imageKey))) throw new HttpError(400, 'invalid_media', 'Uploaded media is missing');
  const scans = [await inspectR2Media(env, imageKey, mediaType === 'video' ? 'video/mp4' : 'image/jpeg')];
  if (posterKey && posterKey !== imageKey) scans.push(await inspectR2Media(env, posterKey, 'image/jpeg'));
  for (const slide of slides) {
    scans.push(await inspectR2Media(env, slide.key, slide.type === 'video' ? 'video/mp4' : 'image/jpeg'));
    if (slide.type === 'video' && slide.poster) scans.push(await inspectR2Media(env, slide.poster, 'image/jpeg'));
  }
  const moderation = combineModerationResults(scans);
  // Three outcomes: clean, sensitive (shown behind a tap-to-view cover) and
  // blocked (never published). Borderline scores are no longer held back, so a
  // real photo is not lost, but other people see a warning first.
  const moderationStatus = moderation.decision === 'review' ? 'sensitive' : moderation.decision === 'blocked' ? 'blocked' : 'approved';
  // A photo can carry a soundtrack too: the feed plays it under the picture.
  const audio = body.audio && typeof body.audio === 'object' ? body.audio : null;
  const requestedAudioId = String(audio?.id ?? '').trim().slice(0, 128) || null;
  // Every video has an audio id. A video with no added track is its creator's
  // original audio, created here on first publish and owned by that creator.
  const audioTrackId = requestedAudioId || (mediaType === 'video' ? `orig_${id}` : null);
  const audioOriginal = !requestedAudioId || /^orig_|^audio-original-/.test(audioTrackId ?? '');
  const audioTitle = audioTrackId ? (audioOriginal ? 'Original audio' : String(audio?.name ?? 'Audio').trim().slice(0, 160) || 'Audio') : null;
  const audioArtist = audioTrackId ? (String(audio?.artist ?? '').trim().slice(0, 160) || user.username) : null;
  // Photo music clip: start time and duration in seconds (15 s at most).
  const audioStartAt = audioTrackId
    ? Math.max(0, Number(audio?.startAt ?? audio?.start_at ?? audio?.startTime ?? 0) || 0)
    : 0;
  const rawAudioDuration = Number(audio?.duration ?? audio?.audio_duration);
  const audioDuration = audioTrackId && Number.isFinite(rawAudioDuration) && rawAudioDuration > 0
    ? Math.max(1, Math.min(15, rawAudioDuration))
    : null;
  // Editor levels: 0 is a real value (muted), so only a missing field means 1.
  const level = (value) => {
    if (value === undefined || value === null || value === '') return 1;
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 1;
  };
  const videoVolume = level(body.video_volume ?? audio?.video_volume ?? audio?.videoVolume);
  const musicVolume = level(body.music_volume ?? audio?.music_volume ?? audio?.musicVolume);
  const musicMuted = body.music_muted === true || body.music_muted === 1 || body.music_muted === 'true' || body.music_muted === '1' || audio?.music_muted === true || audio?.musicMuted === true ? 1 : 0;
  let audioArtworkUrl = null;
  if (audioTrackId && audio?.artworkUrl) {
    try {
      const artwork = new URL(String(audio.artworkUrl));
      if (artwork.protocol === 'https:') audioArtworkUrl = artwork.toString().slice(0, 2048);
    } catch { /* Ignore malformed artwork URLs; the soundtrack itself remains usable. */ }
  }
  // Original Quality keeps the picked file itself as `image_key`, so that copy
  // is the original. Every other choice replaces it with the optimised file and
  // the original is not retained, which keeps R2 from doubling in size.
  const originalKey = quality === 'original' ? imageKey : null;
  // Who can see the post, and for a reel whether it also goes to the feed.
  const audience = String(body.audience ?? 'EVERYONE').toUpperCase();
  if (!POST_AUDIENCES.has(audience)) throw new HttpError(400, 'invalid_audience', 'Choose a valid audience');
  const hideFromFeed = body.hide_from_feed === true || body.hide_from_feed === 1 || body.hide_from_feed === 'true' ? 1 : 0;
  const allowDownloads = body.allow_downloads === false || body.allow_downloads === 0 || body.allow_downloads === 'false' ? 0 : 1;
  const allowComments = body.allow_comments === false || body.allow_comments === 0 || body.allow_comments === 'false' || body.allow_comments === '0' ? 0 : 1;
  const allowReuse = body.allow_reuse === true || body.allow_reuse === 1 || body.allow_reuse === 'true' || body.allow_reuse === '1' ? 1 : 0;
  const title = String(body.title ?? '').trim();
  if (characterCount(title) > 100 || /[\r\n]/.test(title)) throw new HttpError(400, 'invalid_title', 'Use a single line of up to 100 characters for the title');
  let linkUrl = null;
  if (body.link_url != null && body.link_url !== '') {
    try {
      if (typeof body.link_url !== 'string' || body.link_url.length > 2048) throw new Error();
      const url = new URL(body.link_url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) throw new Error();
      linkUrl = url.href;
    } catch { throw new HttpError(400, 'invalid_link', 'Enter a valid HTTP or HTTPS link'); }
  }
  const rawLinkedPostId = body.linked_post_id == null ? '' : String(body.linked_post_id).trim();
  if (rawLinkedPostId.length > 128) throw new HttpError(400, 'invalid_linked_post', 'Choose an available Esogram video');
  const linkedPostId = rawLinkedPostId || null;
  if (linkedPostId) {
    const target = await one(
      env,
      `SELECT p.id ${VISIBLE_POSTS} AND p.id = ? AND p.media_type = 'video'`,
      ...visiblePostParams(user.id), linkedPostId
    );
    if (!target) throw new HttpError(400, 'invalid_linked_post', 'Choose an available Esogram video');
  }
  const requestedDisclosure = String(body.content_disclosure ?? body.contentDisclosure ?? 'none').toLowerCase();
  if (!['none', 'own_brand', 'third_party'].includes(requestedDisclosure)) throw new HttpError(400, 'invalid_content_disclosure', 'Choose a valid content disclosure');
  const aiGenerated = body.ai_generated === true || body.ai_generated === 1 || body.ai_generated === 'true' || body.ai_generated === '1'
    || body.aiGenerated === true || body.aiGenerated === 1 || body.aiGenerated === 'true' ? 1 : 0;
  const requestedPreview = Number(body.subscriber_preview_seconds ?? body.subscriberPreviewSeconds ?? 0);
  const subscriberPreviewSeconds = Number.isFinite(requestedPreview) ? Math.max(0, Math.min(60, Math.round(requestedPreview * 10) / 10)) : 0;
  // Phase 2 editor data (drawing, filter, cover text, ...) is kept with the post.
  const editorDataJson = serializeEditorData(body.editor_data ?? body.editorData);
  const timestamp = now();
  let scheduledAt = null;
  if (body.scheduled_at != null && body.scheduled_at !== '') {
    const scheduledTime = new Date(String(body.scheduled_at)).getTime();
    if (!Number.isFinite(scheduledTime) || scheduledTime < Date.now() + 30_000 || scheduledTime > Date.now() + 75 * 24 * 60 * 60 * 1000) {
      throw new HttpError(400, 'invalid_schedule', 'Choose a time from now up to 75 days ahead');
    }
    scheduledAt = new Date(scheduledTime).toISOString();
  }
  const scheduleStatus = scheduledAt ? 'scheduled' : 'published';
  const storedModerationStatus = scheduledAt ? 'scheduled' : moderationStatus;
  const scheduledModerationStatus = scheduledAt ? moderationStatus : null;
  // One audio row per new sound or catalogue track. A reused original sound
  // already has its row (or resolves from the creator's post), so the first
  // creator stays the owner.
  const createsOriginalAudio = mediaType === 'video' && !requestedAudioId;
  const audioStatement = audioTrackId && (!audioOriginal || createsOriginalAudio)
    ? env.DB.prepare(
        `INSERT OR IGNORE INTO audios (id, owner_id, title, artist, artwork_url, is_original, source_post_id, source_key, duration, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        audioTrackId,
        user.id,
        audioTitle || 'Audio',
        audioArtist || user.username,
        audioArtworkUrl,
        audioOriginal ? 1 : 0,
        id,
        mediaType === 'video' ? imageKey : (posterKey || imageKey),
        audioDuration,
        timestamp
      )
    : null;
  const cover = env.DB.prepare(
    `INSERT INTO posts (id, user_id, image_key, poster_key, thumb_key, preview_key, low_key, original_key, media_type, post_kind,
                        mime_type, original_bytes, optimized_bytes, original_width, original_height,
                        optimized_width, optimized_height, duration_ms, frame_rate, compression_format, quality,
                        upload_status, caption, tags, audio_track_id, audio_title, audio_artist, audio_artwork_url,
                        audio_start_at, audio_duration, video_volume, music_volume, music_muted,
                        created_at, moderation_status, location_id, audience, hide_from_feed, allow_downloads,
                        allow_comments, allow_reuse, content_disclosure, ai_generated, subscriber_preview_seconds, editor_data, title, link_url, linked_post_id,
                        scheduled_at, schedule_status, scheduled_moderation_status)
     VALUES (${new Array(51).fill('?').join(',')})`,
  ).bind(
    id,
    user.id,
    imageKey,
    posterKey || null,
    thumbKey || null,
    previewKey || null,
    lowKey || null,
    originalKey,
    mediaType,
    postKind,
    mediaMetadata?.mimeType ?? null,
    mediaMetadata?.originalBytes ?? null,
    mediaMetadata?.optimizedBytes ?? null,
    mediaMetadata?.originalWidth ?? null,
    mediaMetadata?.originalHeight ?? null,
    mediaMetadata?.optimizedWidth ?? null,
    mediaMetadata?.optimizedHeight ?? null,
    mediaMetadata?.durationMs ?? null,
    mediaMetadata?.frameRate ?? null,
    mediaMetadata?.compressionFormat ?? null,
    quality,
    'ready',
    caption,
    hashtags.join(','),
    audioTrackId,
    audioTitle,
    audioArtist,
    audioArtworkUrl,
    audioStartAt,
    audioDuration,
    videoVolume,
    musicVolume,
    musicMuted,
    timestamp,
    storedModerationStatus,
    locationId || null,
    audience,
    hideFromFeed,
    allowDownloads,
    allowComments,
    allowReuse,
    requestedDisclosure,
    aiGenerated,
    subscriberPreviewSeconds,
    editorDataJson,
    title || null,
    linkUrl,
    linkedPostId,
    scheduledAt,
    scheduleStatus,
    scheduledModerationStatus
  );
  const inserts = slides.map((slide, index) => env.DB.prepare(
    `INSERT INTO post_media (id, post_id, position, image_key, media_type, poster_key, thumb_key, preview_key, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  ).bind(
    crypto.randomUUID(),
    id,
    index + 1,
    slide.key,
    slide.type,
    slide.poster || null,
    slide.thumb || null,
    slide.preview || null,
    timestamp
  ));
  // Resolve permissions before publishing so rejected tags cannot become a partial post.
  const requestedTags = Array.isArray(body.tagged_users) ? body.tagged_users : [];
  if (requestedTags.length > 50) throw new HttpError(400, 'too_many_tags', 'A post can tag at most 50 people');
  const tagRows = [];
  const seenTags = new Set();
  if (moderationStatus !== 'blocked') for (const requested of requestedTags) {
    const { target, status } = await tagPermission(env, user.id, requested?.user_id ?? requested?.userId ?? requested?.username);
    if (seenTags.has(target.id)) continue;
    seenTags.add(target.id);
    const x = Number(requested?.x), y = Number(requested?.y);
    const clamp = (n) => Number.isFinite(n) ? Math.max(0.08, Math.min(0.92, n)) : 0.5;
    const tagTime = Number(requested?.time);
    const time = Number.isFinite(tagTime) ? Math.max(0, tagTime) : 0;
    const track = Array.isArray(requested?.track)
      ? requested.track
          .filter((point) => point && Number.isFinite(Number(point.t)))
          .slice(0, 40)
          .map((point) => ({ t: Math.max(0, Number(point.t)), x: clamp(Number(point.x)), y: clamp(Number(point.y)) }))
      : [];
    tagRows.push({ id: crypto.randomUUID(), target, status, x: clamp(x), y: clamp(y), time, track });
  }
  // Tags are saved for approval, but a tag or caption mention never creates a
  // notification or a push under the rigid whitelist. The mention permission
  // check still runs so a blocked mention cannot be saved in a caption.
  if (moderationStatus !== 'blocked') await captionMentionTargets(env, user, caption);
  const tagStatements = tagRows.map((tag) => env.DB.prepare('INSERT INTO post_tags (id,post_id,user_id,tagged_by,x,y,status,created_at,tag_time,tag_track) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(tag.id,id,tag.target.id,user.id,tag.x,tag.y,tag.status,timestamp,tag.time,JSON.stringify(tag.track)));
  // The grid must never see a cover without its slides or tags.
  try {
    await env.DB.batch([cover, ...inserts, ...tagStatements, ...(audioStatement ? [audioStatement] : [])]);
  } catch (error) {
    // The primary key and D1 transaction prevent two simultaneous retries
    // from saving duplicate posts, slides, audio records or notifications.
    if (publishKey) {
      const existing = await replayEditorPublish(request, env, id, user.id);
      if (existing) return existing;
    }
    throw error;
  }
  const moderationId = await saveAiModerationItem(env, { userId: user.id, contentType: 'post', contentId: id, mediaKey: imageKey, previewKey: posterKey || imageKey, mediaType, result: moderation });
  // A blocked post is not published. A sensitive one is published and covered.
  if (moderationStatus === 'blocked') return json({ post: null, moderation: { id: moderationId, status: moderationStatus, category: moderation.category, score: moderation.score } }, 202);
  if (scheduledAt) {
    return json({ scheduled: true, scheduled_post: { id, scheduled_at: scheduledAt, caption, media_type: mediaType, post_kind: postKind, created_at: timestamp } }, 201);
  }
  // Understand the new reel with AI after the publish response is sent. Ranking
  // keeps working from metadata while this runs and after any provider failure.
  if (mediaType === 'video' && (env.OPENAI_API_KEY || env.AI)) {
    inBackground(request, analyzeReelContent(env, id));
  }
  const payload = await postPayload(request, env, id, user.id);
  if (moderationStatus === 'sensitive') {
    return json({ ...payload, moderation: { id: moderationId, status: moderationStatus, category: moderation.category, score: moderation.score } }, 201);
  }
  return json(payload, 201);
}

async function permanentlyDeletePostMedia(env, post, notice = null) {
  // Mark first: the media route immediately stops serving this post, including
  // while an R2 retry is pending. Keep the tombstone until every object is gone.
  await run(env, 'UPDATE posts SET deleted_at = COALESCE(deleted_at, ?), pinned_at = NULL WHERE id = ?', now(), post.id);

  // Every object the post owns: the file the feed plays, the video poster, the
  // 320 px thumbnail, the 1080 px preview and (Original Quality) the original
  // itself. A shared key is still deleted once, because the set removes repeats;
  // a key another live post still points at is left in place below.
  const slides = await all(
    env,
    'SELECT image_key, poster_key, thumb_key, preview_key FROM post_media WHERE post_id = ?',
    post.id
  );
  // AI character posts keep their own media keys and carousel list here.
  const aiPost = await one(
    env,
    'SELECT media_key, media_keys, poster_key, thumb_key, preview_key, low_key, thumb_keys, preview_keys FROM ai_character_posts WHERE id = ?',
    post.id
  );
  const aiKeys = [aiPost?.media_key, aiPost?.poster_key, aiPost?.thumb_key, aiPost?.preview_key, aiPost?.low_key];
  for (const field of ['media_keys', 'thumb_keys', 'preview_keys']) {
    try {
      const list = JSON.parse(aiPost?.[field] || '[]');
      if (Array.isArray(list)) aiKeys.push(...list);
    } catch { /* Older AI posts use single media keys only. */ }
  }
  const owned = [
    post.image_key,
    post.poster_key,
    post.thumb_key,
    post.preview_key,
    post.low_key,
    post.original_key,
    ...aiKeys,
    ...slides.flatMap((slide) => [slide.image_key, slide.poster_key, slide.thumb_key, slide.preview_key]),
  ].filter((key) => typeof key === 'string' && key.length > 0);
  const keys = [...new Set(owned)].filter(Boolean);
  if (keys.length) {
    const shared = await all(
      env,
      `SELECT value AS media_key FROM json_each(?) AS candidate WHERE
        EXISTS (SELECT 1 FROM posts p WHERE p.id <> ? AND p.deleted_at IS NULL AND candidate.value IN
          (p.image_key, p.poster_key, p.thumb_key, p.preview_key, p.low_key, p.original_key))
        OR EXISTS (SELECT 1 FROM post_media m JOIN posts p ON p.id = m.post_id
          WHERE p.id <> ? AND p.deleted_at IS NULL AND candidate.value IN
          (m.image_key, m.poster_key, m.thumb_key, m.preview_key))
        OR EXISTS (SELECT 1 FROM ai_character_posts a WHERE a.id <> ? AND (
          candidate.value IN (a.media_key, a.poster_key, a.thumb_key, a.preview_key, a.low_key)
          OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.media_keys) THEN a.media_keys ELSE '[]' END) j WHERE j.value = candidate.value)
          OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.thumb_keys) THEN a.thumb_keys ELSE '[]' END) j WHERE j.value = candidate.value)
          OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.preview_keys) THEN a.preview_keys ELSE '[]' END) j WHERE j.value = candidate.value)))
        OR EXISTS (SELECT 1 FROM ai_character_scheduled_posts a WHERE
          candidate.value IN (a.media_key, a.poster_key, a.thumb_key, a.preview_key, a.low_key)
          OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.media_keys) THEN a.media_keys ELSE '[]' END) j WHERE j.value = candidate.value)
          OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.thumb_keys) THEN a.thumb_keys ELSE '[]' END) j WHERE j.value = candidate.value)
          OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.preview_keys) THEN a.preview_keys ELSE '[]' END) j WHERE j.value = candidate.value))
        OR EXISTS (SELECT 1 FROM stories s WHERE candidate.value IN (s.media_key, s.poster_key))
        OR EXISTS (SELECT 1 FROM story_archive s WHERE s.media_key = candidate.value)
        OR EXISTS (SELECT 1 FROM story_highlights h WHERE h.cover_key = candidate.value)
        OR EXISTS (SELECT 1 FROM messages m WHERE candidate.value IN (m.media_key, m.story_thumb_key))
        OR EXISTS (SELECT 1 FROM users u WHERE u.avatar_key = candidate.value)
        OR EXISTS (SELECT 1 FROM ai_characters c WHERE c.avatar_key = candidate.value)
        OR EXISTS (SELECT 1 FROM ads a WHERE candidate.value IN (a.media_key, a.advertiser_avatar_key))`,
      JSON.stringify(keys),
      post.id,
      post.id,
      post.id
    );
    const sharedKeys = new Set(shared.map((row) => row.media_key));
    for (const key of sharedKeys) {
      const index = keys.indexOf(key);
      if (index >= 0) keys.splice(index, 1);
    }
  }

  // R2 delete is idempotent. If it fails, leave the tombstone so a retry can
  // finish cleanup; do not report a successful permanent deletion.
  if (keys.length) await env.FILES.delete(keys);

  // Remove dependent D1 rows only after R2 confirms deletion.
  await run(env, 'DELETE FROM likes WHERE post_id = ?', post.id);
  await run(env, 'DELETE FROM saves WHERE post_id = ?', post.id);
  await run(env, 'DELETE FROM comments WHERE post_id = ?', post.id);
  await run(env, 'DELETE FROM notifications WHERE post_id = ?', post.id);
  await run(env, "DELETE FROM ai_moderation_items WHERE content_type IN ('post','reel') AND content_id = ?", post.id);
  await run(env, "DELETE FROM platform_reports WHERE content_type IN ('post','reel') AND content_id = ?", post.id);
  await run(env, 'DELETE FROM post_media WHERE post_id = ?', post.id);
  await run(env, 'DELETE FROM reel_intelligence WHERE post_id = ?', post.id).catch(() => {});
  await run(env, 'DELETE FROM ai_character_replies WHERE post_id = ?', post.id).catch(() => {});
  await run(env, 'DELETE FROM ai_character_posts WHERE id = ?', post.id).catch(() => {});
  if (notice) {
    // The notice and audit entry must survive the deleted post and commit with
    // its removal. A failed batch leaves the tombstone available for retry.
    const results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO notifications (id,user_id,actor_id,type,post_id,moderation_reason,moderation_content_type,created_at)
        SELECT ?,p.user_id,?,'moderation_removed',NULL,?,?,? FROM posts p WHERE p.id=? AND p.user_id=?`)
        .bind(notice.id, notice.actorId, notice.storedReason, notice.contentType, now(), post.id, post.user_id),
      env.DB.prepare(`INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at)
        SELECT ?,?,p.user_id,?,?,? FROM posts p WHERE p.id=? AND p.user_id=?`)
        .bind(crypto.randomUUID(), notice.actorId, notice.contentType + '_deleted', moderationAuditReason('Removed ' + notice.contentType + ' ' + post.id, notice), now(), post.id, post.user_id),
      env.DB.prepare('DELETE FROM posts WHERE id = ? AND user_id = ?').bind(post.id, post.user_id),
    ]);
    if (Number(results[0]?.meta?.changes ?? 0) !== 1) throw new HttpError(404, 'not_found', 'This post was already removed.');
  } else {
    await run(env, 'DELETE FROM posts WHERE id = ?', post.id);
  }
}

async function moderationRemovalNotice(request, staff, user, contentType) {
  if (!staff) return null;
  const body = await request.json().catch(() => ({}));
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
  if (!reason || reason.length > 500) throw new HttpError(400, 'invalid_reason', 'Choose a reason of up to 500 characters.');
  if (reason === 'Other' && !note) throw new HttpError(400, 'invalid_note', 'Add a note when you choose Other.');
  return {
    id: crypto.randomUUID(),
    actorId: user.id,
    reason,
    note,
    storedReason: note ? `${reason}\n${note}` : reason,
    contentType,
  };
}

function moderationAuditReason(prefix, notice) {
  return `${prefix}: ${notice.reason}${notice.note ? `. ${notice.note}` : ''}`;
}

async function deletePost(request, env, params) {
  const user = await requireUser(request, env);
  // Include tombstones so a previous R2 failure can be safely retried.
  const post = await one(
    env,
    'SELECT id, user_id, image_key, poster_key, thumb_key, preview_key, low_key, original_key FROM posts WHERE id = ?',
    params.id
  );
  if (!post) throw new HttpError(404, 'not_found', 'No such post');
  // The author removes their own post. The administrator and every platform
  // moderator can remove any post, and the decision goes to the audit log.
  const ownsPost = post.user_id === user.id;
  const staff = ownsPost ? false : await isStaffAccount(env, user.email);
  if (!ownsPost && !staff) throw new HttpError(403, 'forbidden', 'That post is not yours');
  const notice = await moderationRemovalNotice(request, staff, user, 'post');
  try {
    await permanentlyDeletePostMedia(env, post, notice);
  } catch (cause) {
    if (cause instanceof HttpError) throw cause;
    console.error('Permanent post media deletion failed; tombstone retained for retry', {
      postId: post.id,
      error: String(cause?.message ?? cause),
    });
    throw new HttpError(503, 'media_delete_failed', 'The post is hidden, but removal is incomplete. Please retry deletion.');
  }
  if (notice) inBackground(request, sendPush(env, post.user_id, user.id, 'moderation_removed', null, { notificationId: notice.id }));
  return json({ deleted: true, permanent: true, media_deleted: true, id: params.id });
}

/** PATCH /api/posts/:id — the caption of your own post. Media never changes. */
async function updatePost(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const post = await one(
    env,
    'SELECT id, user_id FROM posts WHERE id = ? AND deleted_at IS NULL',
    params.id
  );
  if (!post) throw new HttpError(404, 'not_found', 'No such post');
  if (post.user_id !== user.id) throw new HttpError(403, 'forbidden', 'That post is not yours');
  const caption = String(body.caption ?? '');
  const issue = captionIssue(caption);
  if (issue) throw new HttpError(400, 'invalid_caption', issue);
  // The hashtag list follows the words, as it does on POST /api/posts.
  const tags = postHashtags(caption, body.tags).join(',');
  await run(env, 'UPDATE posts SET caption = ?, tags = ? WHERE id = ?', caption, tags, post.id);
  // Location and tagged people can change after sharing; media, music, cover,
  // audience and advanced settings stay locked.
  if (Object.prototype.hasOwnProperty.call(body, 'location_id')) {
    const locationId = String(body.location_id ?? '').trim();
    if (locationId) {
      const place = await one(env, 'SELECT id FROM locations WHERE id = ?', locationId);
      if (!place) throw new HttpError(404, 'not_found', 'No such place');
    }
    await run(env, 'UPDATE posts SET location_id = ? WHERE id = ?', locationId || null, post.id);
  }
  if (Array.isArray(body.tagged_users)) {
    const requestedTags = body.tagged_users;
    if (requestedTags.length > 50) throw new HttpError(400, 'too_many_tags', 'A post can tag at most 50 people');
    const timestamp = now();
    await run(env, 'DELETE FROM post_tags WHERE post_id = ?', post.id);
    const seenTags = new Set();
    for (const requested of requestedTags) {
      const { target, status } = await tagPermission(env, user.id, requested?.user_id ?? requested?.userId ?? requested?.username);
      if (seenTags.has(target.id)) continue;
      seenTags.add(target.id);
      const x = Number(requested?.x), y = Number(requested?.y);
      const clamp = (n) => Number.isFinite(n) ? Math.max(0.08, Math.min(0.92, n)) : 0.5;
      const tagTime = Number(requested?.time);
      const time = Number.isFinite(tagTime) ? Math.max(0, tagTime) : 0;
      const track = Array.isArray(requested?.track)
        ? requested.track
            .filter((point) => point && Number.isFinite(Number(point.t)))
            .slice(0, 40)
            .map((point) => ({ t: Math.max(0, Number(point.t)), x: clamp(Number(point.x)), y: clamp(Number(point.y)) }))
        : [];
      const tagId = crypto.randomUUID();
      await run(
        env,
        'INSERT INTO post_tags (id,post_id,user_id,tagged_by,x,y,status,created_at,tag_time,tag_track) VALUES (?,?,?,?,?,?,?,?,?,?)',
        tagId, post.id, target.id, user.id, clamp(x), clamp(y), status, timestamp, time, JSON.stringify(track)
      );
    }
  }
  return json(await postPayload(request, env, post.id, user.id));
}

/**
 * POST /api/posts/:id/pin — pin or unpin your own public post on your profile.
 * At most three posts stay pinned; the newest pin comes first.
 */
async function setPostPinned(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const pinned = !(body?.pinned === false || body?.pinned === 0 || body?.pinned === 'false' || body?.pinned === '0');
  const post = await one(
    env,
    "SELECT id, user_id, COALESCE(audience, 'EVERYONE') AS audience, pinned_at FROM posts WHERE id = ? AND deleted_at IS NULL",
    params.id
  );
  if (!post) throw new HttpError(404, 'not_found', 'No such post');
  if (post.user_id !== user.id) throw new HttpError(403, 'forbidden', 'That post is not yours');
  // Drop stale pins left by deleted or private posts before counting.
  await run(
    env,
    "UPDATE posts SET pinned_at = NULL WHERE user_id = ? AND pinned_at IS NOT NULL AND (deleted_at IS NOT NULL OR COALESCE(audience, 'EVERYONE') <> 'EVERYONE')",
    user.id
  ).catch(() => {});
  if (!pinned) {
    await run(env, 'UPDATE posts SET pinned_at = NULL WHERE id = ? AND user_id = ?', post.id, user.id);
    return json({ pinned: false, pinned_at: null });
  }
  if (post.audience !== 'EVERYONE') {
    throw new HttpError(400, 'private_post', 'Only public posts can be pinned to your profile.');
  }
  const owner = await one(env, 'SELECT is_private FROM users WHERE id = ?', user.id);
  if (Number(owner?.is_private ?? 0) === 1) {
    throw new HttpError(400, 'private_account', 'Make your account public before pinning posts.');
  }
  // Count and write in one SQL statement so concurrent requests cannot both
  // take the last slot. The timestamp is also allocated inside that write.
  const stamp = new Date().toISOString();
  await run(env, `UPDATE posts SET pinned_at = CASE
      WHEN COALESCE((SELECT MAX(pinned_at) FROM posts WHERE user_id = ?), '') >= ?
      THEN strftime('%Y-%m-%dT%H:%M:%fZ', (SELECT MAX(pinned_at) FROM posts WHERE user_id = ?), '+0.001 seconds')
      ELSE ? END
    WHERE id = ? AND user_id = ? AND pinned_at IS NULL AND deleted_at IS NULL
      AND COALESCE(audience, 'EVERYONE') = 'EVERYONE'
      AND EXISTS (SELECT 1 FROM users WHERE id = ? AND COALESCE(is_private, 0) = 0)
      AND (SELECT COUNT(*) FROM posts WHERE user_id = ? AND pinned_at IS NOT NULL
        AND deleted_at IS NULL AND COALESCE(audience, 'EVERYONE') = 'EVERYONE') < 3`,
    user.id, stamp, user.id, stamp, post.id, user.id, user.id, user.id);
  // Another request may have pinned this same post; report the current state.
  const current = await one(env,
    "SELECT COALESCE(audience, 'EVERYONE') AS audience, pinned_at FROM posts WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
    post.id, user.id);
  if (!current) throw new HttpError(404, 'not_found', 'No such post');
  if (current.audience !== 'EVERYONE') throw new HttpError(400, 'private_post', 'Only public posts can be pinned to your profile.');
  const currentOwner = await one(env, 'SELECT is_private FROM users WHERE id = ?', user.id);
  if (Number(currentOwner?.is_private ?? 0) === 1) throw new HttpError(400, 'private_account', 'Make your account public before pinning posts.');
  if (current.pinned_at) return json({ pinned: true, pinned_at: current.pinned_at });
  const count = await one(env,
    "SELECT COUNT(*) AS total FROM posts WHERE user_id = ? AND pinned_at IS NOT NULL AND deleted_at IS NULL AND COALESCE(audience, 'EVERYONE') = 'EVERYONE'",
    user.id);
  if (Number(count?.total ?? 0) >= 3) throw new HttpError(409, 'pin_limit', 'You can pin up to 3 posts. Unpin one first.');
  throw new HttpError(409, 'pin_state_changed', 'The post changed. Please try again.');
}

/** PATCH /api/posts/:id/privacy — save privacy choices on your own post at once. */
async function updatePostPrivacy(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const post = await one(env, 'SELECT id, user_id FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!post) throw new HttpError(404, 'not_found', 'No such post');
  if (post.user_id !== user.id) throw new HttpError(403, 'forbidden', 'That post is not yours');
  const sets = [];
  const values = [];
  if (Object.prototype.hasOwnProperty.call(body, 'audience')) {
    const audience = String(body.audience ?? 'EVERYONE').toUpperCase();
    if (!POST_AUDIENCES.has(audience)) throw new HttpError(400, 'invalid_audience', 'Choose a valid audience');
    sets.push('audience = ?'); values.push(audience);
    // A post that is no longer public leaves the pinned list at once.
    if (audience !== 'EVERYONE') sets.push('pinned_at = NULL');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'allow_comments')) {
    const value = body.allow_comments;
    sets.push('allow_comments = ?');
    values.push(value === false || value === 0 || value === 'false' || value === '0' ? 0 : 1);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'allow_reuse')) {
    const value = body.allow_reuse;
    sets.push('allow_reuse = ?');
    values.push(value === true || value === 1 || value === 'true' || value === '1' ? 1 : 0);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'content_disclosure')) {
    const value = String(body.content_disclosure ?? 'none').toLowerCase();
    if (!['none', 'own_brand', 'third_party'].includes(value)) throw new HttpError(400, 'invalid_content_disclosure', 'Choose a valid content disclosure');
    sets.push('content_disclosure = ?'); values.push(value);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'ai_generated')) {
    const value = body.ai_generated;
    sets.push('ai_generated = ?');
    values.push(value === true || value === 1 || value === 'true' || value === '1' ? 1 : 0);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'subscriber_preview_seconds')) {
    const value = Number(body.subscriber_preview_seconds);
    sets.push('subscriber_preview_seconds = ?');
    values.push(Number.isFinite(value) ? Math.max(0, Math.min(60, Math.round(value * 10) / 10)) : 0);
  }
  if (!sets.length) return json(await postPayload(request, env, post.id, user.id));
  await run(env, `UPDATE posts SET ${sets.join(', ')} WHERE id = ?`, ...values, post.id);
  return json(await postPayload(request, env, post.id, user.id));
}

/** POST /api/posts/:id/reuse — duet, stitch, sticker and add-to-Story gate. */
async function reusePost(request, env, params) {
  const user = await requireUser(request, env);
  const post = await assertCanViewPost(env, params.id, user.id);
  if (Number(post.allow_reuse ?? 0) !== 1) {
    throw new HttpError(403, 'reuse_disabled', 'The author does not allow reuse of this post');
  }
  return json({ allowed: true });
}


async function explore(request, env) {
  const viewer = await currentUser(request, env);
  const limit = Math.min(Number(new URL(request.url).searchParams.get('limit') ?? 30), 60);
  const rows = await all(
    env,
    `${POST_SELECT} AND (? IS NULL OR p.user_id != ?) ORDER BY like_count DESC, p.created_at DESC LIMIT ?`,
    ...postSelectParams(viewer?.id),
    viewer?.id ?? null,
    viewer?.id ?? '',
    Math.max(limit, 90)
  );
  if (!viewer) return json(await mapPosts(request, env, rows.slice(0, limit), null));
  const profile = await getRankingProfile(env, viewer.id);
  const enriched = await addRankingSignals(env, viewer.id, rows);
  const ranked = profile.coldStart ? rankColdStartExplore(enriched, profile, { limit }) : rankExploreRows(enriched, profile, { limit });
  const mapped = await mapPosts(request, env, ranked, viewer.id);
  return json(mapped);
}

function cleanHashtag(value) {
  const tag = String(value ?? '').replace(/^#/, '').toLowerCase();
  if (!tag || tag.length > 100 || !/^[\p{L}\p{N}_]+$/u.test(tag)) throw new HttpError(400, 'invalid_hashtag', 'Choose a valid hashtag');
  return tag;
}

async function hashtagSuggestions(request, env) {
  const viewer = await currentUser(request, env), viewerId = viewer?.id ?? '';
  const query = (new URL(request.url).searchParams.get('q') ?? '').replace(/^#/, '').toLowerCase();
  if (query.length > 100 || (query && !/^[\p{L}\p{N}_]+$/u.test(query))) return json({ hashtags:[] });
  const rows = await all(env, `WITH RECURSIVE visible(id,tags) AS (
      SELECT p.id,lower(COALESCE(p.tags,'')) ${VISIBLE_POSTS}
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocked_id=? AND b.blocker_id=p.user_id))
    ), split(post_id,rest,tag) AS (
      SELECT id,tags || ',', '' FROM visible
      UNION ALL SELECT post_id,substr(rest,instr(rest,',')+1),trim(substr(rest,1,instr(rest,',')-1)) FROM split WHERE rest != ''
    ) SELECT tag AS name,COUNT(DISTINCT post_id) AS postsCount FROM split WHERE tag != '' AND instr(tag,?) > 0 GROUP BY tag ORDER BY postsCount DESC,tag LIMIT 20`,
    ...visiblePostParams(viewerId),viewerId,viewerId,query);
  return json({ hashtags: rows.map((row) => ({ name:row.name, postsCount:Number(row.postsCount) })) });
}

async function hashtagFeed(request, env, params) {
  const viewer = await currentUser(request, env), viewerId = viewer?.id ?? '';
  const tag = cleanHashtag(params.tag);
  const filter = ` AND instr(',' || lower(COALESCE(p.tags,'')) || ',', ',' || ? || ',') > 0
    AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocked_id=? AND b.blocker_id=p.user_id))`;
  const order = new URL(request.url).searchParams.get('sort') === 'top' ? 'like_count DESC, p.created_at DESC' : 'p.created_at DESC';
  const rows = await all(env, `${POST_SELECT}${filter} ORDER BY ${order} LIMIT 60`,     ...postSelectParams(viewerId),tag,viewerId,viewerId);
  const total = await one(env, `SELECT COUNT(*) AS total ${VISIBLE_POSTS}${filter}`, ...visiblePostParams(viewerId),tag,viewerId,viewerId);
  const setting = viewer ? await one(env, "SELECT value FROM user_settings WHERE user_id=? AND key='followedHashtags'", viewer.id) : null;
  const muted = viewer ? await one(env, "SELECT value FROM user_settings WHERE user_id=? AND key='mutedHashtags'", viewer.id) : null;
  const followers = await hashtagFollowerCount(env, tag);
  return json({ tag, count:Number(total?.total ?? 0), followers, following:parseStoryList(setting?.value).includes(tag), muted:parseStoryList(muted?.value).includes(tag), posts:await mapPosts(request,env,rows,viewerId) });
}

async function hashtagFollowerCount(env, tag) {
  const row = await one(env, `SELECT COUNT(DISTINCT user_settings.user_id) AS total FROM user_settings, json_each(CASE WHEN json_valid(user_settings.value) THEN user_settings.value ELSE '[]' END) WHERE user_settings.key='followedHashtags' AND json_each.value=?`, tag);
  return Number(row?.total ?? 0);
}

async function updateHashtagList(request, env, params, key) {
  const user = await requireUser(request, env), tag = cleanHashtag(params.tag), timestamp = now();
  const add = request.method === 'POST';
  await run(env, `INSERT INTO user_settings (user_id,key,value,updated_at) VALUES (?,?,CASE WHEN ? THEN json_array(?) ELSE '[]' END,?)
    ON CONFLICT(user_id,key) DO UPDATE SET value=(SELECT json_group_array(value) FROM (
      SELECT value FROM json_each(CASE WHEN json_valid(user_settings.value) THEN user_settings.value ELSE '[]' END) WHERE value != ?
      UNION SELECT ? WHERE ?)), updated_at=excluded.updated_at`, user.id,key,add ? 1 : 0,tag,timestamp,tag,tag,add ? 1 : 0);
  return json({ [key === 'followedHashtags' ? 'following' : 'muted']:add });
}

async function followHashtag(request, env, params) { return updateHashtagList(request,env,params,'followedHashtags'); }
async function muteHashtag(request, env, params) { return updateHashtagList(request,env,params,'mutedHashtags'); }

async function followedHashtags(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(env, "SELECT key,value FROM user_settings WHERE user_id=? AND key IN ('followedHashtags','mutedHashtags')", user.id);
  const settings = Object.fromEntries(rows.map((row) => [row.key, parseStoryList(row.value)]));
  const tags = (settings.followedHashtags ?? []).filter((tag) => typeof tag === 'string');
  const items = await Promise.all(tags.map(async (tag) => {
    const response = await hashtagFeed(new Request(`${originOf(request)}/api/hashtags/${encodeURIComponent(tag)}`, { headers:request.headers }), env, { tag });
    const info = await response.json();
    return { name:tag, postsCount:info.count, followersCount:info.followers, isMuted:(settings.mutedHashtags ?? []).includes(tag) };
  }));
  return json({ items });
}


/* Dedicated discovery endpoints preserve the existing /api/explore and /api/search contracts. */
const DISCOVER_VISIBILITY = `
  u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
  AND COALESCE(p.moderation_status, 'approved') = 'approved'
  AND p.deleted_at IS NULL
  AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
       OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
  AND NOT EXISTS (SELECT 1 FROM user_blocks b
    WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
       OR (b.blocker_id = u.id AND b.blocked_id = ?))`;

function discoverViewerArgs(viewer) {
  const id = viewer?.id ?? '';
  return [id, id, id, id];
}

async function discoverExplore(request, env) {
  const viewer = await currentUser(request, env);
  const id = viewer?.id ?? '';
  const rows = await all(env, `${POST_SELECT}
    AND ${DISCOVER_VISIBILITY}
    AND COALESCE(u.is_private, 0) = 0
    AND p.user_id != ?
    AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id)
    ORDER BY like_count DESC, p.created_at DESC, p.id DESC LIMIT 90`,
    ...postSelectParams(viewer?.id), ...discoverViewerArgs(viewer), id, id);
  if (!viewer) return json({ posts: await mapPosts(request, env, rows.slice(0, 30), null) });
  const profile = await getRankingProfile(env, viewer.id);
  const enriched = await addRankingSignals(env, viewer.id, rows);
  const ranked = profile.coldStart ? rankColdStartExplore(enriched, profile, { limit: 30 }) : rankExploreRows(enriched, profile, { limit: 30 });
  const mapped = await mapPosts(request, env, ranked, viewer.id);
  return json({ posts: mapped });
}

async function discoverSearch(request, env) {
  const viewer = await currentUser(request, env);
  const id = viewer?.id ?? '';
  const raw = (new URL(request.url).searchParams.get('q') ?? '').trim();
  const query = raw.replace(/^#+/, '').trim().toLowerCase().slice(0, 64);
  if (!query) return json({ users: [], hashtags: [] });
  const users = raw.startsWith('#') ? [] : await all(env, `
    SELECT u.id, u.username, u.display_name, u.avatar_key, u.is_verified, u.is_private, u.created_at
    FROM users u
    WHERE u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
      AND (instr(lower(u.username), ?) > 0 OR instr(lower(COALESCE(u.display_name, '')), ?) > 0)
      AND NOT EXISTS (SELECT 1 FROM user_blocks b
        WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
           OR (b.blocker_id = u.id AND b.blocked_id = ?))
    ORDER BY lower(u.username) LIMIT 10`, query, query, id, id);
  const tags = await all(env, `
    WITH RECURSIVE visible(id, tags) AS (
      SELECT p.id, p.tags FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.tags IS NOT NULL AND ${DISCOVER_VISIBILITY} AND ${POST_AUDIENCE_VISIBILITY}
    ), parts(id, tag, rest) AS (
      SELECT id, '', replace(replace(replace(COALESCE(tags, ''), char(10), ','), char(9), ','), ' ', ',') || ',' FROM visible
      UNION ALL
      SELECT id, trim(substr(rest, 1, instr(rest, ',') - 1)),
             substr(rest, instr(rest, ',') + 1)
      FROM parts WHERE rest != ''
    ), normalized AS (
      SELECT DISTINCT id, lower(ltrim(tag, '#')) AS name FROM parts WHERE tag != ''
    )
    SELECT name, COUNT(*) AS post_count FROM normalized
    WHERE name != '' AND substr(name, 1, length(?)) = ?
    GROUP BY name ORDER BY post_count DESC, name ASC LIMIT 10`,
    ...discoverViewerArgs(viewer),     ...audienceParams(viewer?.id), query, query);
  return json({
    users: users.map((row) => mapUser(request, row)),
    hashtags: tags.map((row) => ({ name: row.name, postsCount: Number(row.post_count), categories: [] })),
  });
}

async function discoverHashtag(request, env, params) {
  const viewer = await currentUser(request, env);
  const id = viewer?.id ?? '';
  let decoded;
  try { decoded = decodeURIComponent(String(params.tag ?? '')); } catch { throw new HttpError(400, 'invalid_hashtag', 'Invalid hashtag'); }
  const tag = decoded.replace(/^#+/, '').trim().toLowerCase();
  if (!tag || tag.length > 64 || tag.includes(',')) throw new HttpError(400, 'invalid_hashtag', 'Invalid hashtag');
  const tab = new URL(request.url).searchParams.get('tab') ?? 'top';
  if (!['top', 'recent', 'reels'].includes(tab)) throw new HttpError(400, 'invalid_tab', 'Invalid hashtag feed');
  const reelFilter = tab === 'reels' ? " AND p.media_type = 'video'" : '';
  const order = tab === 'top' ? 'like_count DESC, p.created_at DESC, p.id DESC' : 'p.created_at DESC, p.id DESC';
  const rows = await all(env, `
    WITH RECURSIVE parts(id, tag, rest) AS (
      SELECT p.id, '', replace(replace(replace(COALESCE(p.tags, ''), char(10), ','), char(9), ','), ' ', ',') || ',' FROM posts p WHERE p.tags IS NOT NULL
      UNION ALL
      SELECT id, trim(substr(rest, 1, instr(rest, ',') - 1)),
             substr(rest, instr(rest, ',') + 1)
      FROM parts WHERE rest != ''
    )
    ${POST_SELECT}
      AND ${DISCOVER_VISIBILITY}
      AND p.id IN (SELECT id FROM parts WHERE lower(ltrim(tag, '#')) = ?)
      ${reelFilter}
      ORDER BY ${order} LIMIT 30`,
    ...postSelectParams(viewer?.id), ...discoverViewerArgs(viewer), tag);
  return json({ posts: await mapPosts(request, env, rows, viewer?.id ?? null) });
}

async function discoverLocation(request, env, params) {
  const viewer = await currentUser(request, env);
  const id = viewer?.id ?? '';
  let locationId;
  try { locationId = decodeURIComponent(String(params.id ?? '')); } catch { throw new HttpError(400, 'invalid_location', 'Invalid location'); }
  if (!locationId || locationId.length > 200) throw new HttpError(400, 'invalid_location', 'Invalid location');
  const rows = await all(env, `${POST_SELECT} AND ${DISCOVER_VISIBILITY}
    AND COALESCE((SELECT is_private FROM users WHERE id=p.user_id),0)=0
    AND p.location_id = ? ORDER BY p.created_at DESC, p.id DESC LIMIT 30`,
    ...postSelectParams(viewer?.id), ...discoverViewerArgs(viewer), locationId);
  return json({ posts: await mapPosts(request, env, rows, viewer?.id ?? null) });
}

async function search(request, env) {
  const viewer = await currentUser(request, env);
  const query = (new URL(request.url).searchParams.get('q') ?? '').trim().replace(/^#/, '');
  if (!query) return json({ users: [], hashtags: [], posts: [] });
  const like = `%${query.toLowerCase()}%`;

  const users = await all(
    env,
    `SELECT * FROM users WHERE lower(username) LIKE ? OR lower(COALESCE(display_name, '')) LIKE ? LIMIT 20`,
    like,
    like
  );
  const postRows = await all(
    env,
    `${POST_SELECT} AND (lower(COALESCE(p.tags,'')) LIKE ? OR lower(COALESCE(p.caption,'')) LIKE ?)
     ORDER BY p.created_at DESC LIMIT 30`,
    ...postSelectParams(viewer?.id),
    like,
    like
  );
  const tagRows = await all(
    env,
    `SELECT p.tags FROM posts p JOIN users u ON u.id = p.user_id
       WHERE p.tags IS NOT NULL AND lower(p.tags) LIKE ?
         AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
           OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
       LIMIT 200`,
    like,
    viewer?.id ?? '',
    viewer?.id ?? ''
  );
  const hashtags = [
    ...new Set(
      tagRows
        .flatMap((row) => String(row.tags).split(/[\s,]+/))
        .map((tag) => tag.replace(/^#/, '').toLowerCase())
        .filter((tag) => tag && tag.includes(query.toLowerCase()))
    ),
  ].slice(0, 20);

  return json({
    users: users.map((user) => mapUser(request, user)),
    hashtags,
    posts: await mapPosts(request, env, postRows, viewer?.id ?? null),
  });
}

async function suggestions(request, env) {
  const viewer = await currentUser(request, env);
  const users = await all(
    env,
    `SELECT u.*, (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers
       FROM users u WHERE (? IS NULL OR u.id != ? AND u.id NOT IN (SELECT following_id FROM follows WHERE follower_id = ?))
       ORDER BY followers DESC LIMIT 10`,
    viewer?.id ?? null,
    viewer?.id ?? '',
    viewer?.id ?? ''
  );
  const tagRows = await all(
    env,
    `SELECT p.tags FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.tags IS NOT NULL AND p.created_at > ?
          AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
            OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
        LIMIT 300`,
    new Date(Date.now() - 30 * 86_400_000).toISOString(),
    viewer?.id ?? '',
    viewer?.id ?? ''
  );
  const counts = new Map();
  for (const row of tagRows) {
    for (const tag of String(row.tags).split(/[\s,]+/)) {
      const clean = tag.replace(/^#/, '').toLowerCase();
      if (clean) counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  const hashtags = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag]) => tag);
  return json({ users: users.map((user) => mapUser(request, user)), hashtags });
}

function parseStoryList(value) {
  try {
    const parsed = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const STORY_MEDIA_TYPES = new Set(['IMAGE', 'VIDEO', 'TEXT', 'BOOMERANG']);
const STORY_AUDIENCES = new Set(['EVERYONE', 'CLOSE_FRIENDS', 'HIDE']);
// A post or reel is public, for followers only, or for the Close Friends list.
const POST_AUDIENCES = new Set(['EVERYONE', 'FRIENDS', 'SUBSCRIBERS', 'ONLY_ME', 'FOLLOWERS_ONLY', 'CLOSE_FRIENDS']);

function mapStoryRow(request, row, viewerId, extras = {}) {
  const mine = viewerId === row.user_id;
  const replyPrivacy = storyReplyPrivacy(row.reply_privacy);
  return {
    id: row.id,
    user_id: row.user_id,
    username: row.username,
    avatar_url: mediaUrl(request, row.avatar_key),
    is_verified: Number(row.is_verified ?? 0),
    media_type: row.media_type ?? 'IMAGE',
    media_url: row.media_key ? mediaUrl(request, row.media_key) : null,
    thumbnail_url: row.poster_key ? mediaUrl(request, row.poster_key) : null,
    duration: Number(row.duration ?? 5),
    filter_id: row.filter_id ?? null,
    filter_intensity: Number(row.filter_intensity ?? 1),
    photo_scale: row.photo_scale ?? null,
    photo_x: row.photo_x ?? null,
    photo_y: row.photo_y ?? null,
    video_volume: Number(row.video_volume ?? 1),
    music_volume: Number(row.music_volume ?? 1),
    music_muted: Number(row.music_muted ?? 0) === 1,
    music: row.music_track_id
      ? {
          trackId: row.music_track_id,
          startAt: Number(row.music_start_at ?? 0),
          duration: row.music_duration === null || row.music_duration === undefined ? null : Number(row.music_duration),
          title: row.music_title ?? null,
          artist: row.music_artist ?? null,
          coverUrl: row.music_cover_url ?? null,
          fromDatabase: Number(row.music_from_database ?? 0) === 1,
        }
      : null,
    background_color: row.background_color ?? '#000000',
    audience: row.audience ?? 'EVERYONE',
    visibility_verified: true,
    reply_privacy: replyPrivacy,
    can_reply: !mine && (replyPrivacy === 'everyone' || (replyPrivacy === 'followers' && Boolean(extras.ownerFollowsViewer))),
    stickers: parseStoryList(row.stickers),
    text_layers: parseStoryList(row.text_layers),
    drawings: parseStoryList(row.drawings),
    link_url: row.link_url ?? null,
    caption: row.caption ?? null,
    is_highlighted: Boolean(row.is_highlighted),
    highlight_id: row.highlight_id ?? null,
    created_at: row.created_at,
    expires_at: row.expires_at,
    seen: Boolean(row.seen),
    is_mine: mine,
    original_username: row.original_username ?? null,
    can_reshare: !mine && Boolean(row.allow_reshare) && Boolean(row.is_mentioned) && !row.shared_story_id,
    reaction_count: Number(row.reaction_count ?? 0),
    my_reaction: row.my_reaction ?? null,
    poll_votes: extras.pollVotes ?? [],
    my_poll_option: extras.myVote ?? null,
    answers_count: Number(row.answers_count ?? 0),
    viewer_count: mine ? Number(row.viewer_count ?? 0) : null,
  };
}

async function storyFeedRows(request, env) {
  const viewer = await currentUser(request, env);
  const viewerId = viewer?.id ?? '';
  const nowMs = now();
  const activeSince = new Date(Date.parse(nowMs) - 86_400_000).toISOString();
  const rows = await all(
    env,
    `SELECT s.*, u.username, u.avatar_key, u.is_verified, ${STORY_REPLY_PRIVACY_SQL} AS reply_privacy,
            EXISTS(SELECT 1 FROM story_mentions sm WHERE sm.story_id=s.id AND sm.user_id=?) AS is_mentioned,
            (SELECT original_owner.username FROM stories original JOIN users original_owner ON original_owner.id=original.user_id WHERE original.id=s.shared_story_id) AS original_username,
            EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = ?) AS seen,
            (SELECT COUNT(*) FROM story_reactions r WHERE r.story_id = s.id) AS reaction_count,
            (SELECT r.emoji FROM story_reactions r WHERE r.story_id = s.id AND r.user_id = ? LIMIT 1) AS my_reaction,
            (SELECT COUNT(*) FROM story_question_answers q WHERE q.story_id = s.id) AS answers_count,
            (SELECT COUNT(*) FROM story_views v2 WHERE v2.story_id = s.id) AS viewer_count
       FROM stories s JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > ?
        AND s.created_at > ?
        AND COALESCE(s.moderation_status, 'approved') = 'approved'
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND ${STORY_VISIBILITY}
      ORDER BY lower(u.username) ASC, s.created_at ASC, s.id ASC LIMIT 200`,
    viewerId,
    viewerId,
    viewerId,
    nowMs,
    activeSince,
    ...storyVisibilityParams(viewer)
  );
  if (!rows.length) return { viewerId, stories: [] };
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map(() => '?').join(',');
  const pollRows = await all(
    env,
    `SELECT story_id, option_index, COUNT(*) AS total FROM story_poll_votes
      WHERE story_id IN (${placeholders}) GROUP BY story_id, option_index`,
    ...ids
  );
  const myVoteRows = viewerId
    ? await all(
        env,
        `SELECT story_id, option_index FROM story_poll_votes WHERE user_id = ? AND story_id IN (${placeholders})`,
        viewerId,
        ...ids
      )
    : [];
  const votesBy = {};
  for (const row of pollRows) {
    votesBy[row.story_id] = votesBy[row.story_id] ?? [];
    votesBy[row.story_id].push({ option: Number(row.option_index), total: Number(row.total) });
  }
  const myVote = {};
  for (const row of myVoteRows) myVote[row.story_id] = Number(row.option_index);
  const ownerFollowsViewer = new Set();
  if (viewerId) {
    const follows = await all(env, 'SELECT follower_id FROM follows WHERE following_id = ?', viewerId);
    for (const follow of follows) ownerFollowsViewer.add(follow.follower_id);
  }
  const stories = rows
    .map((row) =>
      mapStoryRow(request, row, viewerId, {
        pollVotes: votesBy[row.id] ?? [],
        myVote: myVote[row.id],
        ownerFollowsViewer: ownerFollowsViewer.has(row.user_id),
      })
    )
    .sort((a, b) => {
      const userOrder = String(a.username).toLowerCase().localeCompare(String(b.username).toLowerCase());
      if (userOrder !== 0) return userOrder;
      const timeOrder = Date.parse(a.created_at) - Date.parse(b.created_at);
      if (Number.isFinite(timeOrder) && timeOrder !== 0) return timeOrder;
      return String(a.id).localeCompare(String(b.id));
    });
  return { viewerId, stories };
}

async function listStories(request, env) {
  const { stories } = await storyFeedRows(request, env);
  return json(stories);
}

async function storyFeed(request, env) {
  const { stories } = await storyFeedRows(request, env);
  const byUsername = {};
  for (const story of stories) {
    byUsername[story.username] = byUsername[story.username] ?? [];
    byUsername[story.username].push(story);
  }
  return json({ stories, by_username: byUsername });
}

async function storyMentionPermission(env, actorId, username) {
  const name = String(username ?? '').trim().replace(/^@/, '').toLowerCase();
  const target = await one(env, 'SELECT id,username FROM users WHERE lower(username)=? AND deactivated_at IS NULL AND deletion_requested_at IS NULL', name);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  if (target.id === actorId) throw new HttpError(400, 'invalid_mention', 'Choose another account');
  if (await one(env, 'SELECT 1 AS hit FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)', target.id,actorId,actorId,target.id)) throw new HttpError(403, 'mention_forbidden', 'You cannot mention this person');
  const row = await one(env, "SELECT value FROM user_settings WHERE user_id=? AND key='mentionsFrom'", target.id);
  let setting = 'everyone';
  try { if (row) setting = JSON.parse(row.value); } catch {}
  if (setting === 'off') throw new HttpError(403, 'mention_forbidden', 'This person does not allow mentions');
  if (setting === 'followers' && !(await one(env, 'SELECT 1 AS hit FROM follows WHERE follower_id=? AND following_id=?', target.id, actorId))) throw new HttpError(403, 'mention_forbidden', 'Only people this person follows can mention them');
  return target;
}

async function checkStoryMention(request, env, params) {
  const user = await requireUser(request, env);
  await storyMentionPermission(env, user.id, params.username);
  return json({ allowed: true });
}

async function storyMentionVisible(env, author, audience, target) {
  if (audience === 'HIDE') return false;
  if (Number(author.is_private ?? 0) && !(await one(env, 'SELECT 1 AS hit FROM follows WHERE follower_id=? AND following_id=?', target.id, author.id))) return false;
  const rows = await all(env, "SELECT key,value FROM user_settings WHERE user_id=? AND key IN ('closeFriends','hideStoryFrom')", author.id);
  const values = {};
  for (const row of rows) { try { values[row.key] = JSON.parse(row.value); } catch {} }
  const contains = (key) => Array.isArray(values[key]) && values[key].some((value) => String(value).toLowerCase() === target.username.toLowerCase());
  return !contains('hideStoryFrom') && (audience !== 'CLOSE_FRIENDS' || contains('closeFriends'));
}

async function storyById(request, env, params) {
  const viewer = await requireUser(request, env);
  await assertCanViewStory(env, params.id, viewer);
  const row = await one(env, `SELECT s.*,u.username,u.avatar_key,u.is_verified,${STORY_REPLY_PRIVACY_SQL} AS reply_privacy,EXISTS(SELECT 1 FROM story_mentions sm WHERE sm.story_id=s.id AND sm.user_id=?) AS is_mentioned,(SELECT ou.username FROM stories os JOIN users ou ON ou.id=os.user_id WHERE os.id=s.shared_story_id) AS original_username FROM stories s JOIN users u ON u.id=s.user_id WHERE s.id=?`, viewer.id, params.id);
  const ownerFollowsViewer = Boolean(row && await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', row.user_id, viewer.id));
  return json(mapStoryRow(request, row, viewer.id, { ownerFollowsViewer }));
}

async function reshareStory(request, env, params) {
  const user = await requireUser(request, env);
  await assertCanViewStory(env, params.id, user);
  const original = await one(env, 'SELECT * FROM stories WHERE id=?', params.id);
  if (!original || original.user_id === user.id || original.shared_story_id || !Number(original.allow_reshare ?? 0)) throw new HttpError(403, 'reshare_unavailable', 'This story cannot be reshared');
  if (!(await one(env, 'SELECT 1 AS hit FROM story_mentions WHERE story_id=? AND user_id=?', params.id,user.id))) throw new HttpError(403, 'not_mentioned', 'Only someone mentioned in this story can reshare it');
  const setting = await one(env, "SELECT value FROM user_settings WHERE user_id=? AND key='storyAllowSharing'", original.user_id);
  try { if (setting && JSON.parse(setting.value) === false) throw new HttpError(403, 'reshare_unavailable', 'The original creator turned off sharing'); }
  catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(403, 'reshare_unavailable', 'This story cannot be reshared'); }
  const copied = [];
  const copy = async (key) => {
    if (!key) return '';
    if (!key.startsWith(`story/${original.user_id}/`)) throw new HttpError(400, 'invalid_media', 'Story media is unavailable');
    const object = await env.FILES.get(key);
    if (!object) throw new HttpError(404, 'not_found', 'Story media is unavailable');
    const suffix = key.split('.').pop()?.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'bin';
    const destination = `story/${user.id}/${crypto.randomUUID()}.${suffix}`;
    await env.FILES.put(destination, object.body, { httpMetadata:object.httpMetadata });
    copied.push(destination);
    return destination;
  };
  const id = crypto.randomUUID(), createdAt = now();
  try {
    const mediaKey = await copy(original.media_key);
    const posterKey = await copy(original.poster_key);
    await run(env, `INSERT INTO stories (id,user_id,media_key,media_type,poster_key,duration,filter_id,filter_intensity,music_track_id,music_start_at,music_duration,music_title,music_artist,music_cover_url,music_from_database,background_color,audience,stickers,text_layers,drawings,link_url,caption,created_at,expires_at,moderation_status,save_to_archive,photo_scale,shared_story_id,allow_reshare,photo_x,photo_y)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id,user.id,mediaKey,original.media_type,posterKey || null,original.duration,original.filter_id,original.filter_intensity,original.music_track_id,original.music_start_at,original.music_duration ?? null,original.music_title,original.music_artist,original.music_cover_url,Number(original.music_from_database ?? 0) === 1 ? 1 : 0,original.background_color,'EVERYONE',original.stickers,original.text_layers,original.drawings,original.link_url,original.caption,createdAt,new Date(Date.now()+86_400_000).toISOString(),'approved',0,original.photo_scale,original.id,0,original.photo_x ?? null,original.photo_y ?? null);
  } catch (error) {
    await Promise.all(copied.map((key) => env.FILES.delete(key).catch(() => {})));
    throw error;
  }
  return json({ id },201);
}

// Archive shares are new, independent stories. Copy the media so deleting
// either story does not break the other; retain the original audience.
async function reshareArchivedStory(request, env, params) {
  const user = await requireUser(request, env);
  const original = await one(env, `SELECT * FROM stories WHERE id=? AND user_id=? AND expires_at<=?
    AND save_to_archive=1 AND COALESCE(moderation_status,'approved')='approved'`, params.id, user.id, now());
  if (!original) throw new HttpError(404, 'not_found', 'Archived story is unavailable');
  if (original.shared_story_id) throw new HttpError(403, 'reshare_unavailable', 'A story shared from another person cannot be re-shared from the archive');
  const copied = [];
  const copy = async (key) => {
    if (!key) return '';
    if (!key.startsWith(`story/${user.id}/`)) throw new HttpError(400, 'invalid_media', 'Story media is unavailable');
    const object = await env.FILES.get(key);
    if (!object) throw new HttpError(404, 'not_found', 'Story media is unavailable');
    const suffix = key.split('.').pop()?.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'bin';
    const destination = `story/${user.id}/${crypto.randomUUID()}.${suffix}`;
    await env.FILES.put(destination, object.body, { httpMetadata: object.httpMetadata });
    copied.push(destination);
    return destination;
  };
  const id = crypto.randomUUID(), createdAt = now();
  try {
    const mediaKey = await copy(original.media_key);
    const posterKey = await copy(original.poster_key);
    await run(env, `INSERT INTO stories (id,user_id,media_key,media_type,poster_key,duration,filter_id,filter_intensity,music_track_id,music_start_at,music_duration,music_title,music_artist,music_cover_url,music_from_database,background_color,audience,stickers,text_layers,drawings,link_url,caption,created_at,expires_at,moderation_status,save_to_archive,photo_scale,allow_reshare,photo_x,photo_y)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id,user.id,mediaKey,original.media_type,posterKey || null,original.duration,original.filter_id,original.filter_intensity,original.music_track_id,original.music_start_at,original.music_duration ?? null,original.music_title,original.music_artist,original.music_cover_url,Number(original.music_from_database ?? 0) === 1 ? 1 : 0,original.background_color,original.audience,original.stickers,original.text_layers,original.drawings,original.link_url,original.caption,createdAt,new Date(Date.now()+86_400_000).toISOString(),'approved',original.save_to_archive,original.photo_scale,0,original.photo_x ?? null,original.photo_y ?? null);
  } catch (error) {
    await Promise.all(copied.map((key) => env.FILES.delete(key).catch(() => {})));
    throw error;
  }
  return json({ id }, 201);
}

async function createStory(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const mediaType = String(body.media_type ?? body.mediaType ?? 'IMAGE').toUpperCase();
  if (!STORY_MEDIA_TYPES.has(mediaType)) throw new HttpError(400, 'invalid_media_type', 'Choose a valid story type');
  const mediaKey = String(body.media_key ?? '').trim();
  const stickers = Array.isArray(body.stickers) ? body.stickers : [];
  const textLayers = Array.isArray(body.text_layers) ? body.text_layers : Array.isArray(body.texts) ? body.texts : [];
  const drawings = Array.isArray(body.drawings) ? JSON.stringify(body.drawings) : '[]';
  if (drawings.length > 500000) throw new HttpError(413, 'drawing_too_large', 'The drawing is too large to share');
  // Keep legacy text-only Story payloads; the current composer sends overlays.
  const caption = String(body.caption ?? body.text ?? '') || null;
  if ([caption ?? '', ...textLayers.map((layer) => String(layer?.text ?? ''))].some((text) => characterCount(text) > STORY_TEXT_LIMIT)) {
    throw new HttpError(400, 'story_text_too_long', 'Use up to 2,200 characters per text box');
  }
  if (mediaType !== 'TEXT') {
    if (!mediaKey) throw new HttpError(400, 'missing_media', 'Upload media first');
    if (!mediaKey.startsWith(`story/${user.id}/`) || !(await env.FILES.head(mediaKey))) {
      throw new HttpError(400, 'invalid_media', 'Upload your story media before publishing');
    }
  } else if (!caption && !stickers.length && !textLayers.length) {
    throw new HttpError(400, 'empty_story', 'Add text or a sticker to the story');
  }
  const audience = String(body.audience ?? 'EVERYONE').toUpperCase();
  if (!STORY_AUDIENCES.has(audience)) throw new HttpError(400, 'invalid_audience', 'Choose a valid audience');
  const mentionStickers = stickers.filter((sticker) => sticker?.type === 'mention');
  const mentionText = [caption ?? '', ...textLayers.map((layer) => typeof layer?.text === 'string' ? layer.text : ''),
    ...(Array.isArray(body.mention_usernames) ? body.mention_usernames.map((name) => `@${String(name)}`) : [])].join(' ');
  const distinctMentions = new Set([...mentionsIn(mentionText), ...mentionStickers.map((sticker) => String(sticker.username ?? '').replace(/^@/, '').toLowerCase()).filter(Boolean)]);
  if (distinctMentions.size > 20) throw new HttpError(400, 'too_many_mentions', 'A story can mention at most 20 people');
  const mentions = [];
  const seen = new Set();
  for (const sticker of mentionStickers) {
    const target = await storyMentionPermission(env, user.id, sticker.username);
    if (seen.has(target.id)) continue;
    if (!(await storyMentionVisible(env, user, audience, target))) throw new HttpError(403, 'mention_not_visible', `@${target.username} cannot view this story with its current audience`);
    seen.add(target.id);
    mentions.push(target);
  }
  const textMentions = await captionMentionTargets(env, user, mentionText);
  for (const target of textMentions) {
    if (seen.has(target.id)) continue;
    if (!(await storyMentionVisible(env, user, audience, target))) throw new HttpError(403, 'mention_not_visible', `@${target.username} cannot view this story with its current audience`);
    seen.add(target.id);
    mentions.push(target);
  }
  if (mentions.length > 20) throw new HttpError(400, 'too_many_mentions', 'A story can mention at most 20 people');
  const id = crypto.randomUUID();
  const createdAt = now();
  let moderationStatus = 'approved';
  let moderation = null;
  if (mediaKey) {
    const object = await env.FILES.get(mediaKey);
    const mimeType = object?.httpMetadata?.contentType || 'image/jpeg';
    moderation = await inspectR2Media(env, mediaKey, mimeType);
    moderationStatus = moderation.decision === 'review' ? 'review' : moderation.decision === 'blocked' ? 'blocked' : 'approved';
  }
  const music = body.music && typeof body.music === 'object' ? body.music : {};
  // Editor levels: 0 is a real value (muted), so only a missing field means 1.
  const level = (value) => {
    if (value === undefined || value === null || value === '') return 1;
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 1;
  };
  const sharingSetting = await one(env, "SELECT value FROM user_settings WHERE user_id=? AND key='storyAllowSharing'", user.id);
  let sharingAllowed = body.allow_reshare === true;
  try { if (sharingSetting && JSON.parse(sharingSetting.value) === false) sharingAllowed = false; } catch { sharingAllowed = false; }
  const posterKey = String(body.poster_key ?? body.posterKey ?? '').trim() || null;
  if (posterKey) {
    if (!posterKey.startsWith(`story/${user.id}/`) || !(await env.FILES.head(posterKey))) {
      throw new HttpError(400, 'invalid_poster', 'Upload the video poster before publishing');
    }
  }
  const link = String(body.link_url ?? body.linkUrl ?? '').trim().slice(0, 500) || null;
  const musicTrackId = String(music.trackId ?? music.track_id ?? '').slice(0, 120) || null;
  const databaseMusic = (music.fromDatabase === true || music.from_database === true) && Boolean(musicTrackId);
  const photoDatabaseMusic = databaseMusic && mediaType === 'IMAGE';
  const rawMusicDuration = Number(music.duration ?? music.music_duration);
  const musicCap = photoDatabaseMusic ? 30 : 15;
  const musicDuration = musicTrackId && Number.isFinite(rawMusicDuration) && rawMusicDuration > 0
    ? Math.max(1, Math.min(musicCap, rawMusicDuration))
    : null;
  const durationCap = mediaType === 'VIDEO' || mediaType === 'BOOMERANG' ? 60 : photoDatabaseMusic ? 30 : 15;
  const insert = env.DB.prepare(
    `INSERT INTO stories (id, user_id, media_key, media_type, poster_key, duration, filter_id, filter_intensity,
       music_track_id, music_start_at, music_duration, music_title, music_artist, music_cover_url, music_from_database, background_color, audience,
       stickers, text_layers, drawings, link_url, caption, created_at, expires_at, moderation_status, save_to_archive, photo_scale, allow_reshare,
       video_volume, music_volume, music_muted, photo_x, photo_y)
     VALUES (${new Array(33).fill('?').join(',')})`,
  ).bind(
    id,
    user.id,
    mediaKey,
    mediaType,
    posterKey,
    Math.max(1, Math.min(durationCap, Number(body.duration ?? 5) || 5)),
    String(body.filter_id ?? body.filterId ?? '').slice(0, 40) || null,
    Number(body.filter_intensity ?? body.filterIntensity ?? 1) || 1,
    musicTrackId,
    Number(music.startAt ?? music.start_at ?? 0) || 0,
    musicDuration,
    String(music.title ?? '').slice(0, 120) || null,
    String(music.artist ?? '').slice(0, 120) || null,
    String(music.coverUrl ?? music.cover_url ?? '').slice(0, 500) || null,
    databaseMusic ? 1 : 0,
    String(body.background_color ?? body.background ?? '#000000').slice(0, 20),
    audience,
    JSON.stringify(stickers).slice(0, 20000),
    JSON.stringify(textLayers).slice(0, 20000),
    drawings,
    link,
    caption,
    createdAt,
    new Date(new Date(createdAt).getTime() + 86_400_000).toISOString(),
    moderationStatus,
    body.save_to_archive === false ? 0 : 1,
    mediaType === 'IMAGE' && typeof body.photo_scale === 'number' && Number.isFinite(body.photo_scale)
      ? Math.max(0.5, Math.min(4, body.photo_scale)) : null,
    sharingAllowed ? 1 : 0,
    level(body.video_volume ?? body.videoVolume),
    level(body.music_volume ?? body.musicVolume),
    body.music_muted === true || body.music_muted === 1 || body.music_muted === 'true' || body.music_muted === '1' || body.musicMuted === true || music.muted === true ? 1 : 0,
    mediaType === 'IMAGE' && Number.isFinite(body.photo_x) ? Math.max(-1, Math.min(1, body.photo_x)) : null,
    mediaType === 'IMAGE' && Number.isFinite(body.photo_y) ? Math.max(-1, Math.min(1, body.photo_y)) : null
  );
  const statements = [insert];
  for (const target of mentions) {
    statements.push(env.DB.prepare('INSERT INTO story_mentions (story_id,user_id) VALUES (?,?)').bind(id,target.id));
    if (moderationStatus !== 'approved') continue;
    let thread = await one(env, `SELECT t.id FROM threads t JOIN thread_members a ON a.thread_id=t.id AND a.user_id=? JOIN thread_members b ON b.thread_id=t.id AND b.user_id=? WHERE (SELECT COUNT(*) FROM thread_members m WHERE m.thread_id=t.id)=2 LIMIT 1`, user.id,target.id);
    if (!thread) {
      thread = { id: crypto.randomUUID() };
      statements.push(env.DB.prepare('INSERT INTO threads (id,created_at) VALUES (?,?)').bind(thread.id,createdAt));
      statements.push(env.DB.prepare('INSERT INTO thread_members (thread_id,user_id) VALUES (?,?)').bind(thread.id,user.id));
      statements.push(env.DB.prepare('INSERT INTO thread_members (thread_id,user_id) VALUES (?,?)').bind(thread.id,target.id));
      if (!(await one(env, 'SELECT 1 AS hit FROM follows WHERE follower_id=? AND following_id=?', target.id,user.id))) {
        statements.push(env.DB.prepare('INSERT OR IGNORE INTO message_requests (id,thread_id,from_id,to_id,text,status,created_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),thread.id,user.id,target.id,null,'pending',createdAt));
      }
    }
    statements.push(env.DB.prepare('INSERT INTO messages (id,thread_id,sender_id,body,kind,story_id,created_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),thread.id,user.id,`@${user.username} mentioned you in their story`, 'story_mention',id,createdAt));
  }
  if (statements.length === 1) await insert.run();
  else await env.DB.batch(statements);
  let moderationId = null;
  if (moderation) {
    moderationId = await saveAiModerationItem(env, {
      userId: user.id,
      contentType: 'story',
      contentId: id,
      mediaKey,
      previewKey: mediaKey,
      mediaType: String(mediaKey).endsWith('.mp4') ? 'video' : 'image',
      result: moderation,
    });
  }
  if (moderationStatus !== 'approved') {
    return json(
      { id, moderation: { id: moderationId, status: moderationStatus, category: moderation.category, score: moderation.score } },
      202
    );
  }
  const row = await one(env, 'SELECT * FROM stories WHERE id = ?', id);
  return json({ id, story: mapStoryRow(request, { ...row, username: user.username, avatar_key: user.avatar_key }, user.id) }, 201);
}

async function storyMediaKeysStillUsed(env, keys, deletedStoryIds) {
  if (!keys.length) return new Set();
  const storyPlaceholders = deletedStoryIds.map(() => '?').join(',');
  const rows = await all(env,
    `SELECT value AS media_key FROM json_each(?) AS candidate WHERE
      EXISTS (SELECT 1 FROM posts p WHERE p.deleted_at IS NULL AND candidate.value IN
        (p.image_key, p.poster_key, p.thumb_key, p.preview_key, p.low_key, p.original_key))
      OR EXISTS (SELECT 1 FROM post_media m JOIN posts p ON p.id = m.post_id AND p.deleted_at IS NULL
        WHERE candidate.value IN (m.image_key, m.poster_key, m.thumb_key, m.preview_key))
      OR EXISTS (SELECT 1 FROM ai_character_posts a WHERE
        candidate.value IN (a.media_key, a.poster_key, a.thumb_key, a.preview_key, a.low_key)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.media_keys) THEN a.media_keys ELSE '[]' END) j WHERE j.value = candidate.value)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.thumb_keys) THEN a.thumb_keys ELSE '[]' END) j WHERE j.value = candidate.value)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.preview_keys) THEN a.preview_keys ELSE '[]' END) j WHERE j.value = candidate.value))
      OR EXISTS (SELECT 1 FROM ai_character_scheduled_posts a WHERE
        candidate.value IN (a.media_key, a.poster_key, a.thumb_key, a.preview_key, a.low_key)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.media_keys) THEN a.media_keys ELSE '[]' END) j WHERE j.value = candidate.value)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.thumb_keys) THEN a.thumb_keys ELSE '[]' END) j WHERE j.value = candidate.value)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(a.preview_keys) THEN a.preview_keys ELSE '[]' END) j WHERE j.value = candidate.value))
      OR EXISTS (SELECT 1 FROM stories s WHERE s.id NOT IN (${storyPlaceholders})
        AND candidate.value IN (s.media_key, s.poster_key))
      OR EXISTS (SELECT 1 FROM story_archive a WHERE a.story_id NOT IN (${storyPlaceholders}) AND a.media_key = candidate.value)
      OR EXISTS (SELECT 1 FROM story_highlights h WHERE h.cover_key = candidate.value
        AND EXISTS (SELECT 1 FROM story_highlight_items hi WHERE hi.highlight_id = h.id AND hi.story_id NOT IN (${storyPlaceholders})))
      OR EXISTS (SELECT 1 FROM messages m WHERE candidate.value = m.media_key)
      OR EXISTS (SELECT 1 FROM users u WHERE u.avatar_key = candidate.value)
      OR EXISTS (SELECT 1 FROM ai_characters c WHERE c.avatar_key = candidate.value)
      OR EXISTS (SELECT 1 FROM ads a WHERE candidate.value IN (a.media_key, a.advertiser_avatar_key))`,
    JSON.stringify(keys), ...deletedStoryIds, ...deletedStoryIds
  );
  return new Set(rows.map((row) => row.media_key));
}

/**
 * Permanently remove owned stories, their R2 files and every dependent row.
 * R2 deletion runs first: if storage fails, the database rows stay so a retry
 * can finish the job and the archive never reports a fake success.
 */
async function deleteStoriesRigid(env, userId, ids, notice = null) {
  const wanted = [...new Set((ids ?? []).map(String).filter(Boolean))];
  if (!wanted.length) return { deleted: 0, ids: [], media_deleted: true };
  // D1 allows at most 100 bound parameters per statement. Delete in small
  // chunks so a user with many expired Stories still cleans up.
  if (wanted.length > 20 && !notice) {
    const result = { deleted: 0, ids: [], media_deleted: true };
    for (let index = 0; index < wanted.length; index += 20) {
      const part = await deleteStoriesRigid(env, userId, wanted.slice(index, index + 20));
      result.deleted += part.deleted;
      result.ids.push(...part.ids);
    }
    return result;
  }
  const placeholders = wanted.map(() => '?').join(',');
  const owned = await all(env,
    `SELECT id, media_key, poster_key FROM stories WHERE user_id = ? AND id IN (${placeholders})`,
    userId, ...wanted
  );
  if (!owned.length) return { deleted: 0, ids: [], media_deleted: true };
  const deletedIds = owned.map((row) => row.id);
  const idPlaceholders = deletedIds.map(() => '?').join(',');
  // Highlights whose last items are in this delete lose their cover file too.
  const emptiedHighlights = await all(env,
    `SELECT h.id, h.cover_key FROM story_highlights h
      WHERE h.user_id=? AND h.cover_key IS NOT NULL
        AND EXISTS (SELECT 1 FROM story_highlight_items hi WHERE hi.highlight_id=h.id AND hi.story_id IN (${idPlaceholders}))
        AND NOT EXISTS (SELECT 1 FROM story_highlight_items hi WHERE hi.highlight_id=h.id AND hi.story_id NOT IN (${idPlaceholders}))`,
    userId, ...deletedIds, ...deletedIds
  );
  const allKeys = [...new Set([
    ...owned.flatMap((row) => [row.media_key, row.poster_key]),
    ...emptiedHighlights.map((row) => row.cover_key),
  ].filter(Boolean))];
  // A Story fallback used to share its R2 key with an AI character post. Keep
  // any key that a post or another live row still uses before deleting.
  let keys = allKeys;
  if (allKeys.length) {
    try {
      const stillUsed = await storyMediaKeysStillUsed(env, allKeys, deletedIds);
      keys = allKeys.filter((key) => !stillUsed.has(key));
    } catch { keys = []; }
  }
  for (const key of keys) await env.FILES.delete(key);
  const keyPlaceholders = allKeys.map(() => '?').join(',');
  const statements = [];
  if (notice) {
    // A staff removal notifies the owner and is written to the audit log in
    // the same batch as the story delete, so neither can land alone.
    statements.push(
      env.DB.prepare(`INSERT INTO notifications (id,user_id,actor_id,type,post_id,story_id,moderation_reason,moderation_content_type,created_at)
        SELECT ?,?,?,'moderation_removed',NULL,NULL,?,?,? FROM stories WHERE user_id=? AND id IN (${idPlaceholders}) LIMIT 1`)
        .bind(notice.id, userId, notice.actorId, notice.storedReason, 'story', now(), userId, ...deletedIds),
      env.DB.prepare(`INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at)
        SELECT ?,?,?,'story_deleted',?,? FROM stories WHERE user_id=? AND id IN (${idPlaceholders}) LIMIT 1`)
        .bind(crypto.randomUUID(), notice.actorId, userId, moderationAuditReason('Removed story ' + deletedIds.join(','), notice), now(), userId, ...deletedIds)
    );
  }
  statements.push(
    env.DB.prepare(`DELETE FROM story_highlight_items WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM story_archive WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM story_views WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM story_reactions WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM story_poll_votes WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM story_question_answers WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM story_mentions WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM story_reply_ai WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM notifications WHERE story_id IN (${idPlaceholders})`).bind(...deletedIds),
    env.DB.prepare(`DELETE FROM stories WHERE user_id = ? AND id IN (${idPlaceholders})`).bind(userId, ...deletedIds),
  );
  if (allKeys.length) {
    statements.push(env.DB.prepare(`UPDATE story_highlights SET cover_key = NULL WHERE user_id = ? AND cover_key IN (${keyPlaceholders})`).bind(userId, ...allKeys));
  }
  for (const highlight of emptiedHighlights) {
    statements.push(env.DB.prepare('DELETE FROM story_highlights WHERE id = ?').bind(highlight.id));
  }
  statements.push(env.DB.prepare(`DELETE FROM story_highlights WHERE user_id = ? AND NOT EXISTS (
    SELECT 1 FROM story_highlight_items hi WHERE hi.highlight_id = story_highlights.id)`).bind(userId));
  statements.push(env.DB.prepare('UPDATE stories SET is_highlighted = CASE WHEN highlight_id IS NULL THEN 0 ELSE 1 END WHERE user_id = ?').bind(userId));
  await env.DB.batch(statements);
  return { deleted: deletedIds.length, ids: deletedIds, media_deleted: true };
}

async function deleteStory(request, env, params) {
  const user = await requireUser(request, env);
  const story = await one(env, 'SELECT user_id FROM stories WHERE id = ?', params.id);
  if (!story) throw new HttpError(404, 'not_found', 'No such story');
  // The owner removes their own story. The administrator and every platform
  // moderator can remove any story, including AI character stories.
  const ownsStory = story.user_id === user.id;
  const staff = ownsStory ? false : await isStaffAccount(env, user.email);
  if (!ownsStory && !staff) throw new HttpError(403, 'forbidden', 'That story is not yours');
  const notice = await moderationRemovalNotice(request, staff, user, 'story');
  const result = await deleteStoriesRigid(env, story.user_id, [params.id], notice);
  if (!result.deleted) throw new HttpError(404, 'not_found', 'No such story');
  if (notice) inBackground(request, sendPush(env, story.user_id, user.id, 'moderation_removed', null, { notificationId: notice.id }));
  return json({ deleted: true, media_deleted: true, id: params.id });
}

/** Owner only: permanently delete every expired story saved in the archive. */
async function deleteStoryArchive(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(env, `SELECT id FROM stories
    WHERE user_id = ? AND expires_at <= ? AND save_to_archive = 1
      AND COALESCE(moderation_status, 'approved') = 'approved'`, user.id, now());
  const result = await deleteStoriesRigid(env, user.id, rows.map((row) => row.id));
  return json({ deleted: result.deleted, ids: result.ids, media_deleted: true });
}

/** Owner only: attach a generated poster to an existing archived video. */
async function setStoryPoster(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const posterKey = String(body.poster_key ?? body.posterKey ?? '').trim();
  const story = await one(env, 'SELECT user_id, media_type FROM stories WHERE id = ?', params.id);
  if (!story) throw new HttpError(404, 'not_found', 'No such story');
  if (story.user_id !== user.id) throw new HttpError(403, 'forbidden', 'That story is not yours');
  if (!['VIDEO', 'BOOMERANG'].includes(String(story.media_type || '').toUpperCase())) {
    throw new HttpError(400, 'not_video', 'Only video stories have a poster');
  }
  if (!posterKey || !posterKey.startsWith(`story/${user.id}/`) || !(await env.FILES.head(posterKey))) {
    throw new HttpError(400, 'invalid_poster', 'Upload the video poster first');
  }
  await run(env, 'UPDATE stories SET poster_key = ? WHERE id = ? AND user_id = ?', posterKey, params.id, user.id);
  return json({ ok: true, id: params.id, poster_key: posterKey, thumbnail_url: mediaUrl(request, posterKey) });
}

async function markStorySeen(request, env, params) {
  const user = await requireUser(request, env);
  const story = await assertCanViewStory(env, params.id, user);
  if (story.user_id === user.id) return json({ seen: true });
  await run(
    env,
    'INSERT INTO story_views (story_id, viewer_id, seen_at) VALUES (?,?,?) ON CONFLICT(story_id, viewer_id) DO UPDATE SET seen_at = excluded.seen_at',
    params.id,
    user.id,
    now()
  );
  return json({ seen: true });
}

async function storiesByUser(request, env, params) {
  const viewer = await currentUser(request, env);
  const user = await userByUsername(env, params.username);
  if (!user) throw new HttpError(404, 'not_found', 'No such profile');
  const viewerId = viewer?.id ?? '';
  const rows = await all(
    env,
    `SELECT s.*, u.username, u.avatar_key, ${STORY_REPLY_PRIVACY_SQL} AS reply_privacy,
            EXISTS(SELECT 1 FROM story_mentions sm WHERE sm.story_id=s.id AND sm.user_id=?) AS is_mentioned,
            (SELECT ou.username FROM stories os JOIN users ou ON ou.id=os.user_id WHERE os.id=s.shared_story_id) AS original_username,
            EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = ?) AS seen,
            (SELECT COUNT(*) FROM story_reactions r WHERE r.story_id = s.id) AS reaction_count,
            (SELECT r.emoji FROM story_reactions r WHERE r.story_id = s.id AND r.user_id = ? LIMIT 1) AS my_reaction,
            (SELECT COUNT(*) FROM story_question_answers q WHERE q.story_id = s.id) AS answers_count,
            (SELECT COUNT(*) FROM story_views v2 WHERE v2.story_id = s.id) AS viewer_count
       FROM stories s JOIN users u ON u.id = s.user_id
      WHERE s.user_id = ? AND s.expires_at > ?
        AND COALESCE(s.moderation_status, 'approved') = 'approved'
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND ${STORY_VISIBILITY}
      ORDER BY s.created_at ASC LIMIT 60`,
    viewerId,
    viewerId,
    viewerId,
    user.id,
    now(),
    ...storyVisibilityParams(viewer)
  );
  const ownerFollowsViewer = Boolean(viewerId && viewerId !== user.id && await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', user.id, viewerId));
  return json(rows.map((row) => mapStoryRow(request, row, viewerId, { ownerFollowsViewer })));
}

/** Owner only: who watched this story, newest first. */
async function storyViewers(request, env, params) {
  const user = await requireUser(request, env);
  const story = await one(env, 'SELECT user_id FROM stories WHERE id = ?', params.id);
  if (!story) throw new HttpError(404, 'not_found', 'No such story');
  if (story.user_id !== user.id) throw new HttpError(403, 'forbidden', 'Only the owner can see viewers');
  const rows = await all(
    env,
    `SELECT u.id, u.username, u.display_name, u.avatar_key, v.seen_at
       FROM story_views v JOIN users u ON u.id = v.viewer_id
      WHERE v.story_id = ? ORDER BY v.seen_at DESC LIMIT 200`,
    params.id
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      username: row.username,
      display_name: row.display_name ?? row.username,
      avatar_url: mediaUrl(request, row.avatar_key),
      seen_at: row.seen_at,
      is_close_friend: false,
    }))
  );
}

/** Owner only: who liked this story, newest first. */
async function storyLikes(request, env, params) {
  const user = await requireUser(request, env);
  const story = await one(env, 'SELECT user_id FROM stories WHERE id = ?', params.id);
  if (!story) throw new HttpError(404, 'not_found', 'No such story');
  if (story.user_id !== user.id) throw new HttpError(403, 'forbidden', 'Only the owner can see likes');
  const rows = await all(
    env,
    `SELECT u.id, u.username, u.display_name, u.avatar_key, r.emoji, r.created_at
       FROM story_reactions r JOIN users u ON u.id = r.user_id
      WHERE r.story_id = ? ORDER BY r.created_at DESC LIMIT 200`,
    params.id
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      username: row.username,
      display_name: row.display_name ?? row.username,
      avatar_url: mediaUrl(request, row.avatar_key),
      emoji: row.emoji,
      reacted_at: row.created_at,
    }))
  );
}

/** The one private two-person thread between these accounts, if it exists. */
async function directThreadBetween(env, userId, peerId) {
  return one(
    env,
    `SELECT t.id FROM threads t
       JOIN thread_members a ON a.thread_id = t.id AND a.user_id = ?
       JOIN thread_members b ON b.thread_id = t.id AND b.user_id = ?
      WHERE (SELECT COUNT(*) FROM thread_members m WHERE m.thread_id=t.id)=2 LIMIT 1`,
    userId,
    peerId
  );
}

/**
 * Deliver one story reply or heart reaction as a private DM to the story owner.
 * It never writes a public comment. The owner gets a story_reply notification
 * with the thread so the push and the in-app row open the same conversation.
 * A repeated client reply id returns the original DM instead of sending twice.
 */
async function deliverStoryMessage(request, env, story, user, text, createdAt, kind = 'story_reply', options = {}) {
  const action = options.action === 'like' ? 'like' : 'reply';
  const highlightId = options.highlightId ? String(options.highlightId) : null;
  const thumbKey = options.thumbKey ? String(options.thumbKey) : null;
  const clientMessageId = String(options.clientMessageId ?? '').trim();
  const messageId = clientMessageId
    ? await sha256Hex(JSON.stringify([user.id, story.id, 'story', clientMessageId]))
    : crypto.randomUUID();
  if (clientMessageId) {
    const existing = await one(env, 'SELECT id, thread_id FROM messages WHERE id = ?', messageId);
    if (existing) return { threadId: existing.thread_id ?? '', messageId: existing.id, duplicate: true };
  }
  let thread = await directThreadBetween(env, user.id, story.user_id);
  const statements = [];
  if (!thread) {
    thread = { id: crypto.randomUUID() };
    statements.push(env.DB.prepare('INSERT INTO threads (id, created_at) VALUES (?,?)').bind(thread.id, createdAt));
    statements.push(env.DB.prepare('INSERT INTO thread_members (thread_id, user_id) VALUES (?,?)').bind(thread.id, user.id));
    statements.push(env.DB.prepare('INSERT INTO thread_members (thread_id, user_id) VALUES (?,?)').bind(thread.id, story.user_id));
    if (!(await one(env, 'SELECT 1 AS hit FROM follows WHERE follower_id=? AND following_id=?', story.user_id, user.id))) {
      statements.push(env.DB.prepare('INSERT OR IGNORE INTO message_requests (id,thread_id,from_id,to_id,text,status,created_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(), thread.id, user.id, story.user_id, text, 'pending', createdAt));
    }
  }
  statements.push(env.DB.prepare('INSERT INTO messages (id, thread_id, sender_id, body, kind, story_id, story_action, story_highlight_id, story_thumb_key, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(messageId, thread.id, user.id, text, kind, story.id, action, highlightId, thumbKey, createdAt));
  await env.DB.batch(statements);
  const notificationType = action === 'like' ? 'story_like' : 'story_reply';
  await notify(request, env, story.user_id, user.id, notificationType, null, { threadId: thread.id, storyId: story.id });
  return { threadId: thread.id, messageId, duplicate: false };
}

/** An AI character row exists for story owners that are AI characters. */
async function aiCharacterForUser(env, userId) {
  try {
    const character = await one(env, 'SELECT id, handle, name, bio FROM ai_characters WHERE id = ?', userId);
    if (character) return character;
  } catch { /* Older databases or fixtures may not have ai_characters yet. */ }
  try {
    const user = await one(env, 'SELECT id, username, display_name, bio, is_ai FROM users WHERE id = ?', userId);
    if (user && Number(user.is_ai) === 1) {
      return { id: user.id, handle: user.username, name: user.display_name || user.username, bio: user.bio || '' };
    }
  } catch { /* users.is_ai arrives with the AI character migration. */ }
  return null;
}

/** Story content the AI character must mention in its reply. */
function storyPromptContext(story) {
  let stickers = [];
  try { stickers = Array.isArray(story.stickers) ? story.stickers : JSON.parse(story.stickers || '[]'); } catch { stickers = []; }
  const kind = String(story.media_type || 'IMAGE').toUpperCase();
  const lines = [kind === 'VIDEO' || kind === 'BOOMERANG' ? 'Your story is a video.' : kind === 'TEXT' ? 'Your story is a text story.' : 'Your story is a photo.'];
  if (story.caption) lines.push(`Story caption: ${String(story.caption).slice(0, 300)}`);
  const question = (Array.isArray(stickers) ? stickers : []).find((item) => item && item.type === 'question' && typeof item.question === 'string');
  if (question) lines.push(`Question sticker on the story: ${question.question.slice(0, 200)}`);
  return lines.join('\n');
}

/**
 * An AI character answers a story reply or heart reaction once, in the same
 * private thread. The story_reply_ai row claims the user's message first, so a
 * retry or a second event for the same message never creates a second answer.
 */
async function queueAiStoryReply(request, env, story, viewer, { messageId, threadId, text, reaction = false }) {
  const character = await aiCharacterForUser(env, story.user_id);
  if (!character) return false;
  let claim = null;
  try {
    claim = await run(
      env,
      'INSERT OR IGNORE INTO story_reply_ai (message_id, story_id, character_id, created_at) VALUES (?,?,?,?)',
      messageId, story.id, character.id, now()
    );
  } catch { return false; }
  if (!claim || Number(claim.meta?.changes ?? 0) === 0) return false;
  inBackground(request, (async () => {
    try {
      const name = character.name || character.handle;
      const system = `You are ${name} (@${character.handle}), a character on Esogram. Bio: ${character.bio || 'A creator on Esogram.'} A viewer ${reaction ? 'reacted to your story' : 'replied to your story'} in a private message. Answer in character, in the first person, as a direct message. Mention the actual content of your story and respond to what the viewer sent. Be warm, specific and brief. Plain text only: no links, no hashtags, no markup. Never use a generic greeting. Keep it under 200 characters.`;
      const prompt = JSON.stringify({
        task: reaction ? 'Reply in character to the heart reaction on your story.' : 'Reply in character to the message about your story.',
        story: storyPromptContext(story),
        viewer_message: text,
        ...(reaction ? { viewer_reaction: '❤️' } : null),
        rule: 'One short reply that references the story content and the viewer message.',
      });
      const reply = String(await openaiText(env, system, prompt, 120)).replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!reply) throw new Error('empty AI reply');
      const replyId = crypto.randomUUID();
      const createdAt = now();
      await env.DB.batch([
        env.DB.prepare('INSERT INTO messages (id, thread_id, sender_id, body, created_at, kind, duration_ms) VALUES (?,?,?,?,?,?,?)')
          .bind(replyId, threadId, character.id, reply, createdAt, 'text', 0),
        env.DB.prepare("UPDATE story_reply_ai SET status = 'done', reply_message_id = ?, completed_at = ? WHERE message_id = ?")
          .bind(replyId, createdAt, messageId),
      ]);
      await notify(request, env, viewer.id, character.id, 'message', null, { threadId });
    } catch {
      // The viewer's reply is saved; a failed character reply must not lose it.
      await run(env, "UPDATE story_reply_ai SET status = 'failed', completed_at = ? WHERE message_id = ?", now(), messageId).catch(() => {});
    }
  })());
  return true;
}

async function reactStory(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const story = await assertCanViewStory(env, params.id, user);
  const emoji = String(body.emoji ?? '❤️').slice(0, 8);
  const liked = body.liked !== false;
  const isOwn = story.user_id === user.id;
  if (liked && !isOwn) {
    const access = await storyReplyAccess(env, story, user);
    if (!access.allowed) throw storyReplyDenied(access);
  }
  let added = false;
  if (!liked) {
    await run(env, 'DELETE FROM story_reactions WHERE story_id = ? AND user_id = ?', params.id, user.id);
  } else {
    const result = await run(
      env,
      'INSERT OR IGNORE INTO story_reactions (id, story_id, user_id, emoji, created_at) VALUES (?,?,?,?,?)',
      crypto.randomUUID(),
      params.id,
      user.id,
      emoji,
      now()
    );
    added = Number(result?.meta?.changes ?? 0) > 0;
    if (!isOwn) {
      await run(env, 'INSERT OR IGNORE INTO story_views (story_id, viewer_id, seen_at) VALUES (?,?,?)', params.id, user.id, now());
    }
  }
  let threadId = '';
  let aiReplying = false;
  if (liked && added && !isOwn) {
    const storyRow = await one(env, 'SELECT id, user_id, caption, media_type, media_key, poster_key, stickers, highlight_id FROM stories WHERE id = ?', params.id);
    const row = storyRow ?? { ...story, id: params.id, caption: null, media_type: 'IMAGE', stickers: '[]' };
    const thumbKey = row.poster_key || (row.media_type === 'IMAGE' ? row.media_key : null) || null;
    const delivered = await deliverStoryMessage(request, env, row, user, emoji, now(), 'story_reply', {
      action: 'like', highlightId: row.highlight_id ?? null, thumbKey,
    });
    threadId = delivered.threadId;
    aiReplying = await queueAiStoryReply(request, env, row, user, {
      messageId: delivered.messageId, threadId, text: emoji, reaction: true,
    });
  }
  const total = await one(env, 'SELECT COUNT(*) AS total FROM story_reactions WHERE story_id = ?', params.id);
  return json({
    ok: true,
    reaction_count: Number(total?.total ?? 0),
    thread_id: threadId || null,
    ai_replying: aiReplying,
  });
}

async function storyReply(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text ?? '').trim().slice(0, 1000);
  const clientReplyId = String(body.client_reply_id ?? body.clientReplyId ?? '').trim();
  if (clientReplyId && !/^[a-zA-Z0-9_-]{8,100}$/.test(clientReplyId)) {
    throw new HttpError(400, 'invalid_message_id', 'Invalid client message ID');
  }
  if (!text) throw new HttpError(400, 'empty_reply', 'Write a reply first');
  const story = await assertCanViewStory(env, params.id, user);
  if (story.user_id === user.id) throw new HttpError(400, 'own_story', 'Reply to someone else');
  const access = await storyReplyAccess(env, story, user);
  if (!access.allowed) throw storyReplyDenied(access);
  const storyRow = await one(env, 'SELECT id, user_id, caption, media_type, media_key, poster_key, stickers, highlight_id FROM stories WHERE id = ?', params.id);
  const row = storyRow ?? { ...story, id: params.id, caption: null, media_type: 'IMAGE', stickers: '[]' };
  const thumbKey = row.poster_key || (row.media_type === 'IMAGE' ? row.media_key : null) || null;
  const delivered = await deliverStoryMessage(request, env, row, user, text, now(), 'story_reply', {
    action: 'reply', highlightId: row.highlight_id ?? null, thumbKey, clientMessageId: clientReplyId,
  });
  const aiReplying = delivered.duplicate ? false : await queueAiStoryReply(request, env, row, user, {
    messageId: delivered.messageId, threadId: delivered.threadId, text,
  });
  return json({
    ok: true,
    thread_id: delivered.threadId,
    message_id: delivered.messageId,
    ai_replying: aiReplying,
    duplicate: Boolean(delivered.duplicate),
  });
}

async function storyPollVote(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  await assertCanViewStory(env, params.id, user);
  const option = Number(body.optionIndex ?? body.option_index ?? body.optionId ?? body.option_id);
  if (!Number.isInteger(option) || option < 0 || option > 1) {
    throw new HttpError(400, 'invalid_option', 'Choose one of the two answers');
  }
  await run(
    env,
    'INSERT INTO story_poll_votes (story_id, user_id, option_index, created_at) VALUES (?,?,?,?) ON CONFLICT(story_id, user_id) DO UPDATE SET option_index = excluded.option_index, created_at = excluded.created_at',
    params.id,
    user.id,
    option,
    now()
  );
  const rows = await all(
    env,
    'SELECT option_index, COUNT(*) AS total FROM story_poll_votes WHERE story_id = ? GROUP BY option_index',
    params.id
  );
  return json({
    ok: true,
    my_option: option,
    votes: rows.map((row) => ({ option: Number(row.option_index), total: Number(row.total) })),
  });
}

/** Quiz and slider reuse the poll row; the sticker checks the answer itself. */
async function storyQuiz(request, env, params) {
  return storyPollVote(request, env, params);
}

async function storyQuestionAnswer(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text ?? body.answer ?? '').trim().slice(0, 500);
  if (!text) throw new HttpError(400, 'empty_answer', 'Write an answer first');
  await assertCanViewStory(env, params.id, user);
  await run(
    env,
    'INSERT INTO story_question_answers (id, story_id, user_id, answer, created_at) VALUES (?,?,?,?,?)',
    crypto.randomUUID(),
    params.id,
    user.id,
    text,
    now()
  );
  return json({ ok: true });
}

async function storySlider(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const value = Math.max(0, Math.min(100, Number(body.value ?? 50) || 0));
  await assertCanViewStory(env, params.id, user);
  await run(
    env,
    'INSERT INTO story_question_answers (id, story_id, user_id, answer, created_at) VALUES (?,?,?,?,?)',
    crypto.randomUUID(),
    params.id,
    user.id,
    `slider:${value}`,
    now()
  );
  return json({ ok: true, value });
}

async function listStoryArchive(request, env) {
  const user = await requireUser(request, env);
  const includeActive = new URL(request.url).searchParams.get('include_active') === '1';
  const rows = await all(env, `SELECT * FROM stories WHERE user_id = ?
    AND COALESCE(moderation_status, 'approved') = 'approved'
    AND ((expires_at <= ? AND save_to_archive = 1) OR (expires_at > ? AND ? = 1))
    ORDER BY created_at DESC, id DESC`, user.id, now(), now(), includeActive ? 1 : 0);
  return json({ stories: rows.map((row) => mapStoryRow(request, { ...row, username: user.username }, user.id)) });
}

async function listRequestedStoryArchive(request, env) {
  const user = await requireUser(request, env);
  const requested = new URL(request.url).searchParams.get('userId');
  if (requested && requested !== user.id) throw new HttpError(403, 'forbidden', 'Only the owner can see this archive');
  return listStoryArchive(request, env);
}

// Keep canonical rows for existing highlight and protected-media references.
// This private index records expiry without copying R2 media or widening access.
async function archiveExpiredStories(env) {
  const timestamp = now();
  return run(env, `INSERT OR IGNORE INTO story_archive (story_id,user_id,media_key,created_at,archived_at,is_archived)
    SELECT s.id,s.user_id,s.media_key,s.created_at,?,1 FROM stories s
    WHERE s.expires_at<=? AND s.save_to_archive=1 AND COALESCE(s.moderation_status,'approved')='approved'
      AND NOT EXISTS (SELECT 1 FROM story_archive a WHERE a.story_id=s.id)
    ORDER BY s.expires_at LIMIT 500`, timestamp, timestamp);
}

// A story that was never archived is ephemeral: it lives until its 24h
// expires_at, then the row and its R2 media are removed. The loop clears the
// whole backlog in one tick, not only the first 100 rows.
async function pruneExpiredStories(env) {
  for (let round = 0; round < 20; round += 1) {
    const rows = await all(env, `SELECT user_id, id FROM stories
      WHERE expires_at<=?
        AND (COALESCE(save_to_archive, 0)!=1 OR user_id IN (SELECT id FROM ai_characters))
      ORDER BY expires_at LIMIT 100`, now());
    if (!rows.length) break;
    const byUser = new Map();
    for (const row of rows) {
      if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
      byUser.get(row.user_id).push(row.id);
    }
    let failed = false;
    for (const [userId, ids] of byUser) {
      try {
        await deleteStoriesRigid(env, userId, ids);
      } catch { failed = true; /* Best effort: the next tick retries. */ }
    }
    if (failed || rows.length < 100) break;
  }
  await pruneUnreferencedStoryMedia(env).catch(() => {});
}

// Wipe old story files from R2 when no live story, highlight or archive row
// points at them anymore. Fresh uploads stay untouched so an upload in
// progress is never removed.
async function pruneUnreferencedStoryMedia(env) {
  if (typeof env.FILES?.list !== 'function' || typeof env.FILES?.delete !== 'function') return;
  const usedRows = await all(env, `SELECT media_key AS key FROM stories WHERE media_key IS NOT NULL
    UNION SELECT poster_key AS key FROM stories WHERE poster_key IS NOT NULL
    UNION SELECT cover_key AS key FROM story_highlights WHERE cover_key IS NOT NULL
    UNION SELECT media_key AS key FROM story_archive WHERE media_key IS NOT NULL`);
  const used = new Set(usedRows.map((row) => row.key).filter(Boolean));
  const nowMs = Date.now();
  let deleted = 0;
  for (const prefix of ['ai-character/stories/', 'story/']) {
    let cursor;
    for (let page = 0; page < 10 && deleted < 500; page += 1) {
      const listed = await env.FILES.list({ prefix, cursor, limit: 1000 });
      for (const object of listed.objects ?? []) {
        const key = String(object.key ?? '');
        if (!key || used.has(key)) continue;
        const uploaded = object.uploaded ? new Date(object.uploaded).getTime() : 0;
        // Keep anything under 26h old: a live story upload or cleanup retry.
        if (!(uploaded > 0) || nowMs - uploaded < 26 * 60 * 60 * 1000) continue;
        await env.FILES.delete(key).catch(() => {});
        deleted += 1;
        if (deleted >= 500) break;
      }
      if (deleted >= 500 || !listed.truncated || !listed.cursor) break;
      cursor = listed.cursor;
    }
  }
}

// Remove AI highlight cover files whose highlight row is gone. Expired AI
// stories are deleted every tick; this removes covers they leave behind.
async function pruneOrphanAiHighlightCovers(env) {
  if (typeof env.FILES?.list !== 'function' || typeof env.FILES?.delete !== 'function') return;
  const rows = await all(env, 'SELECT DISTINCT cover_key FROM story_highlights WHERE cover_key IS NOT NULL');
  const used = new Set(rows.map((row) => row.cover_key));
  const orphans = [];
  let cursor;
  for (let page = 0; page < 10; page += 1) {
    const listed = await env.FILES.list({ prefix: 'ai-character/highlights/', cursor, limit: 1000 });
    for (const object of listed.objects ?? []) {
      if (String(object.key).endsWith('-cover') && !used.has(object.key)) orphans.push(object.key);
    }
    if (!listed.truncated || !listed.cursor) break;
    cursor = listed.cursor;
  }
  for (const key of orphans.slice(0, 200)) {
    await env.FILES.delete(key).catch(() => {});
  }
}

async function createHighlight(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const title = String(body.title ?? '').trim().slice(0, 60);
  if (!title) throw new HttpError(400, 'missing_title', 'Give the highlight a name');
  const ids = body.storyIds ?? body.story_ids;
  const storyIds = Array.isArray(ids) ? [...new Set(ids.map(String))] : [];
  if (!storyIds.length || storyIds.length > 50) throw new HttpError(400, 'invalid_stories', 'Pick 1 to 50 stories');
  const placeholders = storyIds.map(() => '?').join(',');
  const owned = await all(env, `SELECT id, media_key, poster_key, media_type FROM stories
    WHERE user_id = ? AND id IN (${placeholders}) AND (expires_at > ? OR save_to_archive = 1)
      AND COALESCE(moderation_status, 'approved') = 'approved'`, user.id, ...storyIds, now());
  if (owned.length !== storyIds.length) throw new HttpError(400, 'invalid_stories', 'Select your own available stories');
  const coverStory = body.coverStoryId == null ? null : owned.find((story) => story.id === body.coverStoryId);
  if (body.coverStoryId != null && !coverStory) throw new HttpError(400, 'invalid_cover', 'Choose a cover from the selected stories');
  const coverKey = coverStory ? (coverStory.poster_key || (coverStory.media_type === 'IMAGE' ? coverStory.media_key : null)) : body.coverKey ?? null;
  if (coverKey !== null && !owned.some((story) => story.poster_key === coverKey || story.media_key === coverKey)) {
    throw new HttpError(400, 'invalid_cover', 'Choose a cover from the selected stories');
  }
  const id = crypto.randomUUID();
  const createdAt = now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO story_highlights (id, user_id, title, cover_key, created_at) VALUES (?,?,?,?,?)')
      .bind(id, user.id, title, coverKey, createdAt),
    ...storyIds.map((storyId) => env.DB.prepare(
      'INSERT INTO story_highlight_items (highlight_id, story_id, created_at) VALUES (?,?,?)'
    ).bind(id, storyId, createdAt)),
    env.DB.prepare(`UPDATE stories SET is_highlighted = 1, highlight_id = COALESCE(highlight_id, ?)
      WHERE user_id = ? AND id IN (${placeholders})`).bind(id, user.id, ...storyIds),
  ]);
  return json({ id, title, story_ids: storyIds }, 201);
}

async function visibleHighlightStories(env, highlight, viewer) {
  return all(env, `SELECT s.*, u.username, u.avatar_key, u.is_verified
    FROM story_highlight_items hi JOIN stories s ON s.id = hi.story_id
    JOIN users u ON u.id = s.user_id
    WHERE hi.highlight_id = ? AND s.user_id = ? AND COALESCE(s.moderation_status, 'approved') = 'approved'
      AND COALESCE(hi.status, 'active') = 'active'
      AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL AND ${STORY_VISIBILITY}
    ORDER BY CASE WHEN hi.source_position IS NULL THEN 1 ELSE 0 END, hi.source_position ASC, s.created_at, s.id`,
  highlight.id, highlight.user_id, ...storyVisibilityParams(viewer));
}

async function listHighlights(request, env, params) {
  const user = await userByUsername(env, params.userId);
  if (!user) throw new HttpError(404, 'not_found', 'No such profile');
  const viewer = await currentUser(request, env);
  const rows = await all(env, `SELECT * FROM story_highlights WHERE user_id = ? AND COALESCE(paused, 0) = 0
    ORDER BY CASE WHEN source_position IS NULL THEN 1 ELSE 0 END, source_position ASC, created_at DESC, id DESC LIMIT 50`, user.id);
  const highlights = [];
  for (const row of rows) {
    const items = await visibleHighlightStories(env, row, viewer);
    if (!items.length) continue;
    const coverKeys = items.map((item) => item.poster_key || (item.media_type === 'IMAGE' ? item.media_key : null));
    const coverKey = row.cover_key ? row.cover_key : (coverKeys.find(Boolean) ?? null);
    highlights.push({ id: row.id, title: row.title, cover_url: mediaUrl(request, coverKey),
      cover_key: coverKey, created_at: row.created_at, story_ids: items.map((item) => item.id) });
  }
  return json({ highlights });
}

async function getHighlight(request, env, params) {
  const viewer = await currentUser(request, env);
  const row = await one(env, `SELECT h.*, u.username FROM story_highlights h JOIN users u ON u.id = h.user_id
    WHERE h.id = ? AND u.username = ? AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL`,
    params.id, params.userId);
  if (!row) throw new HttpError(404, 'not_found', 'No such highlight');
  const items = await visibleHighlightStories(env, row, viewer);
  if (!items.length && viewer?.id !== row.user_id) throw new HttpError(404, 'not_found', 'No such highlight');
  return json({ id: row.id, title: row.title, stories: items.map((item) => mapStoryRow(request, item, viewer?.id)) });
}

async function updateHighlight(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const existing = await one(env, 'SELECT * FROM story_highlights WHERE id = ? AND user_id = ?', params.id, user.id);
  if (!existing) throw new HttpError(404, 'not_found', 'No such highlight');
  const title = String(body.title ?? existing.title).trim().slice(0, 60);
  if (!title) throw new HttpError(400, 'missing_title', 'Give the highlight a name');
  if (body.storyIds === undefined && body.coverStoryId === undefined) {
    await run(env, 'UPDATE story_highlights SET title = ? WHERE id = ? AND user_id = ?', title, params.id, user.id);
    return json({ id: params.id, title });
  }
  const ids = body.storyIds ?? (await all(env, 'SELECT story_id FROM story_highlight_items WHERE highlight_id = ?', params.id)).map((row) => row.story_id);
  const storyIds = Array.isArray(ids) ? [...new Set(ids.map(String))] : [];
  if (!storyIds.length || storyIds.length > 50) throw new HttpError(400, 'invalid_stories', 'Pick 1 to 50 stories');
  const placeholders = storyIds.map(() => '?').join(',');
  const owned = await all(env, `SELECT id, media_key, poster_key, media_type FROM stories WHERE user_id = ?
    AND id IN (${placeholders}) AND (expires_at > ? OR save_to_archive = 1)
    AND COALESCE(moderation_status, 'approved') = 'approved'`, user.id, ...storyIds, now());
  if (owned.length !== storyIds.length) throw new HttpError(400, 'invalid_stories', 'Select your own available stories');
  const coverStory = body.coverStoryId == null ? null : owned.find((story) => story.id === body.coverStoryId);
  if (body.coverStoryId != null && !coverStory) throw new HttpError(400, 'invalid_cover', 'Choose a cover from the selected stories');
  const coverKey = coverStory ? (coverStory.poster_key || (coverStory.media_type === 'IMAGE' ? coverStory.media_key : null)) :
    owned.some((story) => story.poster_key === existing.cover_key || story.media_key === existing.cover_key) ? existing.cover_key : null;
  const createdAt = now();
  await env.DB.batch([
    env.DB.prepare('UPDATE story_highlights SET title = ?, cover_key = ? WHERE id = ? AND user_id = ?').bind(title, coverKey, params.id, user.id),
    env.DB.prepare('DELETE FROM story_highlight_items WHERE highlight_id = ?').bind(params.id),
    ...storyIds.map((id) => env.DB.prepare('INSERT INTO story_highlight_items (highlight_id, story_id, created_at) VALUES (?,?,?)').bind(params.id, id, createdAt)),
    env.DB.prepare(`UPDATE stories SET highlight_id = (SELECT hi.highlight_id FROM story_highlight_items hi JOIN story_highlights h ON h.id = hi.highlight_id WHERE hi.story_id = stories.id AND h.user_id = stories.user_id LIMIT 1) WHERE user_id = ?`).bind(user.id),
    env.DB.prepare('UPDATE stories SET is_highlighted = CASE WHEN highlight_id IS NULL THEN 0 ELSE 1 END WHERE user_id = ?').bind(user.id),
  ]);
  return json({ id: params.id, title });
}

async function deleteHighlight(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT id FROM story_highlights WHERE id = ? AND user_id = ?', params.id, user.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such highlight');
  await env.DB.batch([
    env.DB.prepare(`UPDATE stories SET highlight_id = (
      SELECT hi.highlight_id FROM story_highlight_items hi JOIN story_highlights h ON h.id = hi.highlight_id
      WHERE hi.story_id = stories.id AND hi.highlight_id != ? AND h.user_id = stories.user_id LIMIT 1)
      WHERE user_id = ? AND highlight_id = ?`).bind(params.id, user.id, params.id),
    env.DB.prepare('UPDATE stories SET is_highlighted = 0 WHERE user_id = ? AND highlight_id IS NULL AND is_highlighted = 1').bind(user.id),
    env.DB.prepare('DELETE FROM story_highlight_items WHERE highlight_id = ?').bind(params.id),
    env.DB.prepare('DELETE FROM story_highlights WHERE id = ? AND user_id = ?').bind(params.id, user.id),
  ]);
  return json({ deleted: true });
}

async function notifications(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT n.*, u.username AS actor_username, u.avatar_key AS actor_avatar, NULL AS post_thumbnail
       FROM notifications n LEFT JOIN users u ON u.id = n.actor_id LEFT JOIN posts p ON p.id=n.post_id
      WHERE n.user_id = ? AND lower(n.type) IN
        ('like','like_reel','reel_like','comment','comment_reply','comment_like','follow',
         'message','message_request_accepted','story_like','story_reply','moderation_removed')
        AND (u.id IS NOT NULL OR n.type = 'moderation_removed')
      ORDER BY n.created_at DESC LIMIT 50`,
    user.id
  );
  return json(
    await Promise.all(rows.map(async (row) => {
      let story = null;
      if (row.type === 'story_mention' && row.story_id) {
        try {
          await assertCanViewStory(env, row.story_id, user);
          story = await one(env, 'SELECT id,media_key,poster_key,media_type FROM stories WHERE id=?', row.story_id);
        } catch { /* Expired or inaccessible stories have no link or thumbnail. */ }
      }
      return {
      id: row.id,
      type: row.type,
      post_id: row.post_id,
      comment_id: row.comment_id ?? null,
      story_id: story?.id ?? null,
      thread_id: row.thread_id ?? null,
      moderation_reason: row.type === 'moderation_removed' ? row.moderation_reason : null,
      moderation_content_type: row.type === 'moderation_removed' ? row.moderation_content_type : null,
      post_thumbnail: mediaUrl(request, story ? (story.poster_key || (story.media_type === 'IMAGE' ? story.media_key : null)) : row.post_thumbnail),
      created_at: row.created_at,
      read_at: row.read_at,
      actor: {
        id: row.actor_id,
        username: row.actor_username,
        avatar_url: mediaUrl(request, row.actor_avatar),
      },
      };
    }))
  );
}

async function markNotificationsRead(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids : [];
  if (ids.length === 0) {
    await run(env, 'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), user.id);
  } else {
    const placeholders = ids.map(() => '?').join(',');
    await run(
      env,
      `UPDATE notifications SET read_at = ? WHERE user_id = ? AND id IN (${placeholders})`,
      now(),
      user.id,
      ...ids
    );
  }
  return json({ ok: true });
}

async function markOneNotificationRead(request, env, params) {
  const user = await requireUser(request, env);
  await run(
    env,
    'UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?',
    now(),
    params.id,
    user.id
  );
  return json({ ok: true });
}

async function deleteNotification(request, env, params) {
  const user = await requireUser(request, env);
  await run(env, 'DELETE FROM notifications WHERE id = ? AND user_id = ?', params.id, user.id);
  return json({ ok: true });
}

async function listThreads(request, env) {
  const user = await requireUser(request, env);
  const limit = Math.max(1, Math.min(50, Math.trunc(Number(new URL(request.url).searchParams.get('limit')) || 50)));
  // An archived chat leaves the inbox for its own screen, so this list skips it.
  const rows = await all(
    env,
    `WITH visible_messages AS (
       SELECT m.* FROM messages m
        WHERE m.thread_id IN (SELECT thread_id FROM thread_members WHERE user_id = ?)
          AND NOT EXISTS (SELECT 1 FROM message_deletions md WHERE md.message_id = m.id AND md.user_id = ?)
     )
     SELECT t.id, t.created_at,
            (SELECT body FROM visible_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_body,
            (SELECT kind FROM visible_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_kind,
            (SELECT story_id FROM visible_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_story_id,
            (SELECT story_action FROM visible_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_story_action,
            (SELECT story_highlight_id FROM visible_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_story_highlight_id,
            (SELECT u2.username FROM visible_messages m JOIN users u2 ON u2.id = m.sender_id WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_sender,
            (SELECT created_at FROM visible_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_at,
            (SELECT u.username FROM thread_members tm JOIN users u ON u.id = tm.user_id
              WHERE tm.thread_id = t.id AND tm.user_id != ? LIMIT 1) AS peer_username,
            (SELECT u.avatar_key FROM thread_members tm JOIN users u ON u.id = tm.user_id
              WHERE tm.thread_id = t.id AND tm.user_id != ? LIMIT 1) AS peer_avatar,
            (SELECT COUNT(*) FROM visible_messages m WHERE m.thread_id = t.id AND m.sender_id != ?
              AND NOT EXISTS (SELECT 1 FROM message_reads mr WHERE mr.message_id = m.id AND mr.user_id = ?)
              AND NOT EXISTS (SELECT 1 FROM private_message_reads mr WHERE mr.message_id = m.id AND mr.user_id = ?)) AS unread_count,
            pf.pinned, pf.muted, pf.muted_until, pf.theme_id, pf.wallpaper_id, pf.quick_emoji,
            (SELECT r.status FROM message_requests r WHERE r.thread_id = t.id AND (r.to_id = ? OR r.from_id = ?) ORDER BY r.created_at DESC LIMIT 1) AS request_status,
            (SELECT r.id FROM message_requests r WHERE r.thread_id = t.id AND (r.to_id = ? OR r.from_id = ?) ORDER BY r.created_at DESC LIMIT 1) AS request_id,
            (SELECT r.from_id FROM message_requests r WHERE r.thread_id = t.id AND (r.to_id = ? OR r.from_id = ?) ORDER BY r.created_at DESC LIMIT 1) AS request_from_id,
            (SELECT r.to_id FROM message_requests r WHERE r.thread_id = t.id AND (r.to_id = ? OR r.from_id = ?) ORDER BY r.created_at DESC LIMIT 1) AS request_to_id
       FROM threads t
       LEFT JOIN thread_prefs pf ON pf.thread_id = t.id AND pf.user_id = ?
      WHERE t.id IN (SELECT thread_id FROM thread_members WHERE user_id = ?)
        AND COALESCE(pf.archived, 0) = 0
        AND NOT EXISTS (
          SELECT 1 FROM thread_deletions td
           WHERE td.thread_id = t.id AND td.user_id = ?
             AND COALESCE((SELECT MAX(m.created_at) FROM visible_messages m WHERE m.thread_id = t.id), t.created_at) <= td.deleted_at
        )
      ORDER BY COALESCE(last_at, t.created_at) DESC LIMIT ?`,
    user.id, user.id,
    user.id, user.id, user.id, user.id, user.id,
    user.id, user.id, user.id, user.id, user.id, user.id,
    user.id, user.id,
    user.id, user.id, user.id,
    limit
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      created_at: row.created_at,
      unread_count: Number(row.unread_count ?? 0),
      last_message: row.last_body,
      last_kind: row.last_kind ?? null,
      last_story_id: row.last_story_id ?? null,
      last_story_action: row.last_story_action ?? null,
      last_story_highlight_id: row.last_story_highlight_id ?? null,
      last_sender: row.last_sender ?? null,
      last_message_at: row.last_at,
      pinned: Boolean(Number(row.pinned ?? 0)),
      muted: Boolean(Number(row.muted ?? 0)),
      muted_until: row.muted_until ?? null,
      theme_id: row.theme_id ?? null,
      wallpaper_id: row.wallpaper_id ?? null,
      quick_emoji: row.quick_emoji ?? null,
      request: row.request_id && row.request_status
        ? { id: row.request_id, status: row.request_status, from_id: row.request_from_id ?? null, to_id: row.request_to_id ?? null }
        : null,
      peer: {
        username: row.peer_username,
        avatar_url: mediaUrl(request, row.peer_avatar),
      },
    }))
  );
}

async function deleteThreadMessage(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const row = await one(env, 'SELECT id, sender_id FROM messages WHERE id = ? AND thread_id = ?', params.messageId, params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such message');
  const scope = new URL(request.url).searchParams.get('scope');
  if (scope === 'everyone') {
    if (row.sender_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the sender can unsend this message');
    const timestamp = now();
    await env.DB.batch([
      env.DB.prepare('UPDATE voice_messages SET deleted_at = ? WHERE id = ?').bind(timestamp, row.id),
      env.DB.prepare('DELETE FROM message_reads WHERE message_id = ?').bind(row.id),
      env.DB.prepare('DELETE FROM private_message_reads WHERE message_id = ?').bind(row.id),
      env.DB.prepare('DELETE FROM message_deletions WHERE message_id = ?').bind(row.id),
      env.DB.prepare('DELETE FROM messages WHERE id = ? AND sender_id = ?').bind(row.id, user.id),
    ]);
  } else {
    await run(env, 'INSERT OR IGNORE INTO message_deletions (message_id, user_id, created_at) VALUES (?, ?, ?)', row.id, user.id, now());
  }
  return json({ deleted: true, id: row.id });
}

async function clearThreadMessages(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  await run(env,
    `INSERT OR IGNORE INTO message_deletions (message_id, user_id, created_at)
     SELECT id, ?, ? FROM messages WHERE thread_id = ?`,
    user.id, now(), params.id);
  return json({ cleared: true });
}

async function deleteThread(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const timestamp = now();
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO message_deletions (message_id, user_id, created_at)
      SELECT id, ?, ? FROM messages WHERE thread_id = ?`).bind(user.id, timestamp, params.id),
    env.DB.prepare(`INSERT INTO thread_deletions (thread_id, user_id, deleted_at) VALUES (?, ?, ?)
      ON CONFLICT(thread_id, user_id) DO UPDATE SET deleted_at = excluded.deleted_at`).bind(params.id, user.id, timestamp),
    env.DB.prepare('DELETE FROM message_requests WHERE thread_id = ? AND to_id = ?').bind(params.id, user.id),
  ]);
  return json({ deleted: true, id: params.id });
}

async function ensureThreadMember(env, threadId, userId) {
  const member = await one(
    env,
    'SELECT 1 AS ok FROM thread_members WHERE thread_id = ? AND user_id = ?',
    threadId,
    userId
  );
  if (!member) throw new HttpError(403, 'not_a_member', 'You are not in this thread');
}

async function ensureThreadUnblocked(env, threadId, userId) {
  const blocked = await one(env, `SELECT 1 AS hit FROM thread_members peer JOIN user_blocks b
    ON ((b.blocker_id=peer.user_id AND b.blocked_id=?) OR (b.blocked_id=peer.user_id AND b.blocker_id=?))
    WHERE peer.thread_id=? AND peer.user_id!=? LIMIT 1`, userId, userId, threadId, userId);
  if (blocked) throw new HttpError(403, 'message_unavailable', 'This conversation is unavailable');
}

async function threadMessages(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const limit = Math.max(1, Math.min(200, Math.trunc(Number(new URL(request.url).searchParams.get('limit')) || 200)));
  const rows = await all(
    env,
    `SELECT m.id, m.sender_id, u.username, m.body, m.media_key, m.created_at, m.kind, m.duration_ms, m.story_id,
       m.story_action, m.story_highlight_id, m.story_thumb_key,
       EXISTS(SELECT 1 FROM message_reads mr LEFT JOIN user_settings pref ON pref.user_id=mr.user_id AND pref.key='readReceipts'
         WHERE mr.message_id=m.id AND mr.user_id!=m.sender_id AND COALESCE(pref.value,'true')='true') AS seen
       FROM (SELECT * FROM messages WHERE thread_id = ?
             AND NOT EXISTS (SELECT 1 FROM message_deletions md WHERE md.message_id = messages.id AND md.user_id = ?)
             ORDER BY created_at DESC, id DESC LIMIT ?) m
       JOIN users u ON u.id = m.sender_id ORDER BY m.created_at ASC, m.id ASC`,
    params.id,
    user.id,
    limit
  );
  return json(
    await Promise.all(rows.map(async (row) => {
      const kind = row.kind ?? 'text';
      const storyCard = ['story_mention', 'story_reply'].includes(kind) && Boolean(row.story_id);
      let source = null;
      let active = false;
      let highlightActive = false;
      if (storyCard) {
        source = await one(env,
          `SELECT s.id,s.user_id,s.media_key,s.poster_key,s.media_type,s.caption,s.highlight_id,s.is_highlighted,
                  u.username AS owner_username
             FROM stories s JOIN users u ON u.id=s.user_id WHERE s.id=?`,
          row.story_id
        ).catch(() => null);
        if (source) {
          try {
            await assertCanViewStory(env, row.story_id, user);
            active = true;
          } catch { /* The source story expired or its audience changed. */ }
        }
        const highlightId = row.story_highlight_id || source?.highlight_id || null;
        if (highlightId && source) {
          const highlight = await one(env,
            `SELECT 1 AS ok FROM story_highlight_items hi JOIN story_highlights h ON h.id=hi.highlight_id
              WHERE hi.story_id=? AND hi.highlight_id=? AND h.user_id=? LIMIT 1`,
            row.story_id, highlightId, source.user_id
          ).catch(() => null);
          highlightActive = Boolean(highlight);
        }
      }
      const thumbKey = source
        ? (source.poster_key || (source.media_type === 'IMAGE' ? source.media_key : null))
        : row.story_thumb_key ?? null;
      const action = row.story_action || (kind === 'story_reply'
        ? (String(row.body ?? '').trim() === '❤️' ? 'like' : 'reply')
        : null);
      const unavailable = storyCard && !active && !highlightActive;
      return {
      id: row.id,
      sender_id: row.sender_id,
      username: row.username,
      body: row.body,
      media_url: mediaUrl(request, row.media_key),
      created_at: row.created_at,
      kind,
      story_id: active || highlightActive ? (source?.id ?? row.story_id) : null,
      story_thumbnail: source && (active || highlightActive) ? mediaUrl(request, thumbKey) : null,
      story_caption: source?.caption ?? null,
      story_reply: kind === 'story_reply',
      story_like: action === 'like',
      story_action: action,
      story_highlight_id: row.story_highlight_id || source?.highlight_id || null,
      story_owner: source?.owner_username ?? null,
      story_media_type: source?.media_type ?? null,
      story_video: source ? ['VIDEO', 'BOOMERANG'].includes(String(source.media_type || '').toUpperCase()) : false,
      story_unavailable: unavailable,
      duration_ms: Number(row.duration_ms ?? 0),
      is_mine: row.sender_id === user.id,
      seen: row.sender_id === user.id && Boolean(row.seen),
      };
    }))
  );
}

/** GET /api/threads/:id/typing — an AI character writing its story reply. */
async function threadTyping(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const cutoff = new Date(Date.now() - 30_000).toISOString();
  let rows = [];
  try {
    rows = await all(
      env,
      `SELECT u.username FROM story_reply_ai sa
         JOIN messages m ON m.id = sa.message_id
         JOIN users u ON u.id = sa.character_id
        WHERE m.thread_id = ? AND sa.status = 'pending' AND sa.created_at > ?
        ORDER BY sa.created_at DESC LIMIT 5`,
      params.id,
      cutoff
    );
  } catch { rows = []; }
  return json({ typing: rows.map((row) => row.username) });
}

async function markThreadRead(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.messageIds) ? [...new Set(body.messageIds.filter((id) => typeof id === 'string'))].slice(0, 200) : [];
  if (!ids.length) return json({ ok: true });
  const setting = await one(env, "SELECT value FROM user_settings WHERE user_id=? AND key='readReceipts'", user.id);
  const messageIds = JSON.stringify(ids);
  const readAt = now();
  const mark = setting && setting.value !== 'true'
    ? env.DB.prepare(`INSERT OR IGNORE INTO private_message_reads (message_id,user_id)
        SELECT id,? FROM messages WHERE thread_id=? AND sender_id!=? AND id IN (SELECT value FROM json_each(?))`)
      .bind(user.id, params.id, user.id, messageIds)
    : env.DB.prepare(`INSERT OR IGNORE INTO message_reads (message_id,user_id,read_at)
        SELECT id,?,? FROM messages WHERE thread_id=? AND sender_id!=? AND id IN (SELECT value FROM json_each(?))
        AND NOT EXISTS (SELECT 1 FROM private_message_reads mr WHERE mr.message_id=messages.id AND mr.user_id=?)`)
      .bind(user.id, readAt, params.id, user.id, messageIds, user.id);
  await env.DB.batch([
    mark,
    env.DB.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND thread_id = ? AND read_at IS NULL
      AND type IN ('message','story_reply','story_like') AND NOT EXISTS (
        SELECT 1 FROM messages m WHERE m.thread_id = ? AND m.sender_id != ?
          AND NOT EXISTS (SELECT 1 FROM message_reads mr WHERE mr.message_id = m.id AND mr.user_id = ?)
          AND NOT EXISTS (SELECT 1 FROM private_message_reads mr WHERE mr.message_id = m.id AND mr.user_id = ?))`)
      .bind(readAt, user.id, params.id, params.id, user.id, user.id, user.id),
  ]);
  return json({ ok: true });
}

async function sendMessage(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  await ensureThreadUnblocked(env, params.id, user.id);
  const body = await request.json().catch(() => ({}));
  const text = String(body.body ?? '').trim();
  // Only a share explicitly initiated from the feed/reel UI is a send signal.
  // Never inspect ordinary chat messages or store the recipient in ranking.
  const shared = body.shared_post;
  const sharedPostId = typeof shared?.id === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(shared.id) &&
    ['post', 'reel'].includes(shared.kind) && text === `https://esogram.com/${shared.kind}/${encodeURIComponent(shared.id)}`
    ? shared.id : null;
  const mediaKey = String(body.media_key ?? body.mediaKey ?? '').trim();
  const kind = ['text', 'photo', 'video'].includes(body.kind) ? String(body.kind) : 'text';
  const duration = Math.max(0, Math.min(60 * 60 * 1000, Math.round(Number(body.duration_ms ?? 0) || 0)));
  const clientMessageId = String(body.client_message_id ?? '').trim();
  if (clientMessageId && !/^[a-zA-Z0-9_-]{8,100}$/.test(clientMessageId)) {
    throw new HttpError(400, 'invalid_message_id', 'Invalid client message ID');
  }
  if (!text && !mediaKey) throw new HttpError(400, 'empty_message', 'Write something or attach media first');
  if (mediaKey && (!mediaKey.startsWith(`message/${user.id}/`) || !(await env.FILES.head(mediaKey)))) {
    throw new HttpError(400, 'invalid_media', 'Message attachments must be uploaded by the sender');
  }
  if (kind === 'text' && !text) throw new HttpError(400, 'missing_text', 'Text message is empty');
  if (kind !== 'text' && !mediaKey) throw new HttpError(400, 'missing_media', 'Upload the attachment first');
  const mediaObject = mediaKey ? await env.FILES.head(mediaKey) : null;
  if (mediaObject && (kind === 'photo' ? !/^image\//.test(mediaObject.httpMetadata?.contentType ?? '') : kind === 'video' ? !/^video\//.test(mediaObject.httpMetadata?.contentType ?? '') : false)) {
    throw new HttpError(415, 'media_kind_mismatch', 'The attachment type does not match the message');
  }
  const id = clientMessageId
    ? await sha256Hex(JSON.stringify([user.id, params.id, clientMessageId]))
    : crypto.randomUUID();
  const existing = clientMessageId ? await one(env, 'SELECT * FROM messages WHERE id = ?', id) : null;
  if (existing) {
    if (existing.thread_id !== params.id || existing.sender_id !== user.id) {
      throw new HttpError(409, 'message_id_conflict', 'This message ID is already in use');
    }
    if (mediaKey && existing.media_key !== mediaKey) await env.FILES.delete(mediaKey).catch(() => {});
    return json({
      id, body: existing.body, media_url: existing.media_key ? mediaUrl(request, existing.media_key) : null,
      kind: existing.kind, duration_ms: existing.duration_ms, created_at: existing.created_at,
    });
  }
  if (sharedPostId) await assertCanViewPost(env, sharedPostId, user.id);
  const createdAt = now();
  const inserted = await run(
    env,
    `INSERT INTO messages (id, thread_id, sender_id, body, media_key, created_at, kind, duration_ms)
     SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (
       SELECT 1 FROM thread_members peer JOIN user_blocks b
       ON ((b.blocker_id=peer.user_id AND b.blocked_id=?) OR (b.blocked_id=peer.user_id AND b.blocker_id=?))
       WHERE peer.thread_id=? AND peer.user_id!=?)`,
    id, params.id, user.id, text.slice(0, 4000) || null, mediaKey || null, createdAt, kind, duration,
    user.id, user.id, params.id, user.id
  );
  if (!inserted.meta?.changes) throw new HttpError(403, 'message_unavailable', 'This conversation is unavailable');
  // The receiver replying accepts the request: the sender already started the chat.
  await run(
    env,
    "UPDATE message_requests SET status = 'accepted', decided_at = ? WHERE thread_id = ? AND to_id = ? AND status = 'pending'",
    createdAt, params.id, user.id
  );
  if (sharedPostId) await saveEngagement(env, user.id, sharedPostId, 'send');
  const recipient = await one(
    env,
    'SELECT user_id FROM thread_members WHERE thread_id = ? AND user_id != ? LIMIT 1',
    params.id,
    user.id
  );
  if (recipient) {
    await notify(request, env, recipient.user_id, user.id, 'message', null, { threadId: params.id });
    // An AI account answers a direct message in character, after the response.
    const peer = await one(env, 'SELECT id, username, display_name, bio, is_ai FROM users WHERE id = ?', recipient.user_id);
    if (peer && Number(peer.is_ai) === 1 && kind === 'text' && text) {
      inBackground(request, (async () => {
        try {
          const system = `You are ${peer.display_name || peer.username} (@${peer.username}), a character on Esogram. Bio: ${peer.bio || 'A creator on Esogram.'} Reply to the direct message in character. Plain text only: no links or markup. Keep it under 200 characters.`;
          const reply = String(await openaiText(env, system, JSON.stringify({ message: text }), 120)).replace(/\s+/g, ' ').trim().slice(0, 300);
          if (!reply) return;
          const answeredAt = now();
          await run(env, 'INSERT INTO messages (id, thread_id, sender_id, body, created_at, kind, duration_ms) VALUES (?,?,?,?,?,?,?)',
            crypto.randomUUID(), params.id, peer.id, reply, answeredAt, 'text', 0);
          // The character's reply accepts the request the user already started.
          await run(env, "UPDATE message_requests SET status = 'accepted', decided_at = ? WHERE thread_id = ? AND to_id = ? AND status = 'pending'",
            answeredAt, params.id, peer.id);
          await notify(request, env, user.id, peer.id, 'message', null, { threadId: params.id });
        } catch (error) {
          // The chat message is already saved; the AI reply is extra.
          console.error('AI character reply failed', String(error?.message ?? error));
        }
      })());
    }
  }
  return json({ id, body: text, media_url: mediaKey ? mediaUrl(request, mediaKey) : null, kind, duration_ms: duration, created_at: createdAt }, 201);
}

async function createThread(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const peerId = String(body.user_id ?? '');
  if (!peerId || peerId === user.id) throw new HttpError(400, 'invalid_peer', 'Pick someone else');
  const peer = await one(env, 'SELECT id FROM users WHERE id = ?', peerId);
  if (!peer) throw new HttpError(404, 'not_found', 'No such user');
  const blocked = await one(env, 'SELECT 1 AS hit FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)', user.id, peerId, peerId, user.id);
  if (blocked) throw new HttpError(403, 'message_unavailable', 'This conversation is unavailable');
  const existing = await one(
    env,
    `SELECT t.id FROM threads t
      JOIN thread_members a ON a.thread_id = t.id AND a.user_id = ?
      JOIN thread_members b ON b.thread_id = t.id AND b.user_id = ? LIMIT 1`,
    user.id,
    peerId
  );
  if (existing) return json({ id: existing.id });
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO threads (id, created_at) VALUES (?,?)').bind(id, now()),
    env.DB.prepare('INSERT INTO thread_members (thread_id, user_id) VALUES (?,?)').bind(id, user.id),
    env.DB.prepare('INSERT INTO thread_members (thread_id, user_id) VALUES (?,?)').bind(id, peerId),
  ]);
  // A chat with someone who does not follow you waits in Message requests.
  const peerFollowsYou = await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', peerId, user.id);
  if (!peerFollowsYou) {
    await run(
      env,
      'INSERT OR IGNORE INTO message_requests (id, thread_id, from_id, to_id, text, status, created_at) VALUES (?,?,?,?,?,?,?)',
      crypto.randomUUID(),
      id,
      user.id,
      peerId,
      null,
      'pending',
      now()
    );
  }
  return json({ id }, 201);
}

async function upload(request, env) {
  const user = await requireUser(request, env);
  const form = await request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') {
    throw new HttpError(400, 'missing_file', 'No file in the request');
  }
  const kind = String(form.get('kind') ?? 'post');
  if (!['post', 'story', 'avatar', 'message', 'ai-character', 'ai-scheduled'].includes(kind)) {
    throw new HttpError(400, 'invalid_kind', 'Unknown upload kind');
  }
  // AI Character Studio media lives in its own public (or scheduled, private)
  // namespace, so only studio staff may upload there.
  if (kind === 'ai-character' || kind === 'ai-scheduled') {
    await requireAiCharacterAdmin(request, env);
  }
  const type = file.type || 'application/octet-stream';
  // HEIC arrives only when the device could not convert it to WebP.
  const isImage = /^image\/(jpeg|png|webp|gif|heic|heif)$/.test(type);
  const isVideo = /^video\/(mp4|quicktime|webm)$/.test(type);
  const isAudio = kind === 'message' && /^audio\/(mpeg|mp4|m4a|aac|wav|webm|ogg|3gpp)$/.test(type);
  if (!isImage && !isVideo && !isAudio) {
    throw new HttpError(415, 'unsupported_type', 'Unsupported message attachment type');
  }
  const bytes = await file.arrayBuffer();
  const max = isAudio ? 25 * 1024 * 1024 : isVideo ? MAX_VIDEO_UPLOAD_BYTES : 8 * 1024 * 1024;
  if (bytes.byteLength > max) throw new HttpError(413, 'too_large', 'File is too big');

  const subtype = (type.split('/')[1] ?? 'bin')
    .replace('jpeg', 'jpg').replace('quicktime', 'mov')
    .replace('mpeg', 'mp3').replace('3gpp', '3gp');
  // audio/mp4 is an M4A container; video/mp4 must remain .mp4.
  const ext = isAudio && subtype === 'mp4' ? 'm4a' : subtype;
  const key = `${kind}/${user.id}/${crypto.randomUUID()}.${ext}`;
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
  return json({ key, url: mediaUrl(request, key, env), size: bytes.byteLength }, 201);
}

async function setAvatar(request, env) {
  const user = await requireUser(request, env);
  const form = await request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') {
    throw new HttpError(400, 'missing_file', 'No file in the request');
  }
  const type = file.type || 'image/jpeg';
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) throw new HttpError(415, 'unsupported_type', 'JPEG, PNG, WebP and GIF images only');
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > 8 * 1024 * 1024) throw new HttpError(413, 'too_large', 'File is too big');
  const key = `avatar/${user.id}/${crypto.randomUUID()}.${type.split('/')[1] ?? 'jpg'}`;
  const previousKey = user.avatar_key && user.avatar_key !== key ? String(user.avatar_key) : null;
  await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });

  // Publish the new key only after the new object exists. If D1 cannot commit,
  // remove the unreferenced upload and leave the previous profile untouched.
  try {
    await run(env, 'UPDATE users SET avatar_key = ? WHERE id = ?', key, user.id);
  } catch (error) {
    await env.FILES.delete(key).catch((cleanupError) =>
      console.error('new avatar rollback cleanup failed', String(cleanupError?.message ?? cleanupError))
    );
    throw error;
  }

  // Old avatar objects are private to this account. Never allow a profile
  // update to delete a key outside this user's avatar namespace.
  if (previousKey && previousKey.startsWith(`avatar/${user.id}/`)) {
    try {
      await env.FILES.delete(previousKey);
      // R2 delete is idempotent; verify the old object is actually gone before
      // reporting the profile-photo replacement as successful.
      if (await env.FILES.head(previousKey)) {
        throw new Error('R2 still returns the previous avatar after deletion');
      }
    } catch (error) {
      // Keep the profile and storage in sync on a failed cleanup: restore the
      // old pointer, then remove the newly uploaded object. The client can retry.
      await run(env, 'UPDATE users SET avatar_key = ? WHERE id = ?', previousKey, user.id).catch((rollbackError) =>
        console.error('avatar pointer rollback failed', String(rollbackError?.message ?? rollbackError))
      );
      await env.FILES.delete(key).catch((cleanupError) =>
        console.error('replacement avatar rollback cleanup failed', String(cleanupError?.message ?? cleanupError))
      );
      console.error('old avatar deletion failed', String(error?.message ?? error));
      throw new HttpError(502, 'avatar_cleanup_failed', 'The previous profile photo could not be deleted. Please try again.');
    }
  }

  return json({
    avatar_key: key,
    avatar_url: `${originOf(request)}/media/${key}`,
    previous_avatar_deleted: Boolean(previousKey && previousKey.startsWith(`avatar/${user.id}/`)),
  });
}

async function serveMedia(request, env, params) {
  const key = String(params.key ?? '');
  const parts = key.split('/');
  const kind = parts[0];
  const ownerId = parts[1];
  if (!['avatar', 'post', 'story', 'message', 'ai', 'ai-character', 'ai-scheduled'].includes(kind) || !ownerId) {
    return new Response('Not found', { status: 404, headers: CORS });
  }
  if (kind === 'ai-scheduled') {
    // Scheduled uploads are private until their active character publishes
    // them. Check all carousel slides as well as the first photo.
    const visible = await one(env, `SELECT 1 AS ok WHERE EXISTS (
      SELECT 1 FROM ai_character_posts p JOIN ai_characters c ON c.id=p.character_id AND c.active=1
      WHERE p.media_key=? OR p.poster_key=? OR p.thumb_key=? OR p.preview_key=? OR p.low_key=?
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(p.media_keys) THEN p.media_keys ELSE '[]' END) item WHERE item.value=?)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(p.thumb_keys) THEN p.thumb_keys ELSE '[]' END) item WHERE item.value=?)
        OR EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(p.preview_keys) THEN p.preview_keys ELSE '[]' END) item WHERE item.value=?)
    )`, key, key, key, key, key, key, key, key);
    if (!visible) return new Response('Not found', { status: 404, headers: CORS });
  } else if (kind === 'ai' || kind === 'ai-character') {
    // A random key, like an avatar. The app draws the image with a plain <Image>,
    // which sends no Authorization header.
  } else if (kind === 'post') {
    // One row also says whether the author is private. A public post needs no
    // viewer lookup, so a video player's many byte-range requests skip the
    // token check and the extra queries and the first frame arrives sooner.
    const post = await one(
      env,
      "SELECT p.id, p.user_id, COALESCE(p.audience, 'EVERYONE') AS audience, COALESCE(u.is_private, 0) AS author_private FROM posts p JOIN users u ON u.id = p.user_id WHERE (p.image_key = ? OR p.poster_key = ? OR p.thumb_key = ? OR p.preview_key = ? OR p.low_key = ?) AND p.deleted_at IS NULL AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')",
      key,
      key,
      key,
      key,
      key
    ) ?? await one(
      env,
      `SELECT p.id, p.user_id, COALESCE(p.audience, 'EVERYONE') AS audience, COALESCE(u.is_private, 0) AS author_private
       FROM post_media m JOIN posts p ON p.id = m.post_id JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ? AND (m.image_key = ? OR m.poster_key = ? OR m.thumb_key = ? OR m.preview_key = ?)
       AND p.deleted_at IS NULL AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')`,
      ownerId, key, key, key, key
    );
    if (post) {
      if (post.user_id !== ownerId) return new Response('Not found', { status: 404, headers: CORS });
      if (Number(post.author_private) === 1 || post.audience !== 'EVERYONE') {
        const viewer = await currentUser(request, env);
        if (!viewer || !(await one(env, `SELECT p.id ${VISIBLE_POSTS} AND p.id = ?`, ...visiblePostParams(viewer.id), post.id))) {
          return new Response('Not found', { status: 404, headers: CORS });
        }
      }
    } else {
      // Admin advert media and logos are uploaded under post/<admin id>/ without
      // a post row. Serve them only when a platform advert references the key.
      const ad = await one(
        env,
        "SELECT id FROM ads WHERE source='PLATFORM' AND advertiser_id=? AND (media_key=? OR advertiser_avatar_key=?) LIMIT 1",
        ownerId, key, key
      );
      if (!ad) return new Response('Not found', { status: 404, headers: CORS });
    }
  } else if (kind === 'story') {
    const viewer = await currentUser(request, env);
    const story = await one(env, `SELECT s.user_id FROM stories s JOIN users u ON u.id = s.user_id
      WHERE (s.media_key = ? OR s.poster_key = ?) AND s.user_id = ?
        AND (s.expires_at > ? OR (s.user_id = ? AND s.save_to_archive = 1) OR EXISTS (
          SELECT 1 FROM story_highlight_items hi JOIN story_highlights h ON h.id = hi.highlight_id
          WHERE hi.story_id = s.id AND h.user_id = s.user_id))
        AND COALESCE(s.moderation_status, 'approved') = 'approved'
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL AND ${STORY_VISIBILITY}`,
      key, key, ownerId, now(), viewer?.id ?? '', ...storyVisibilityParams(viewer));
    if (!story || story.user_id !== ownerId) {
      return new Response('Not found', { status: 404, headers: CORS });
    }
  } else if (kind === 'message') {
    const viewer = await currentUser(request, env);
    if (!viewer) return new Response('Not found', { status: 404, headers: CORS });
    const allowed = await one(env,
      `SELECT 1 AS ok FROM messages m JOIN thread_members tm ON tm.thread_id = m.thread_id
       WHERE m.media_key = ? AND tm.user_id = ? LIMIT 1`, key, viewer.id);
    if (!allowed) return new Response('Not found', { status: 404, headers: CORS });
  }
  // Video and audio players read a file in byte ranges: they ask for the start,
  // then for the rest while it plays. Without a 206 answer the player waits for
  // the whole file before the first frame, and a seek restarts the download.
  const range = parseByteRange(request.headers.get('range'));
  let object;
  try {
    object = await env.FILES.get(key, range ? { range } : undefined);
  } catch {
    // R2 throws when the range starts past the end of the file. The head call
    // gives the size for the required Content-Range answer.
    const size = await env.FILES.head(key).then((head) => head?.size).catch(() => undefined);
    if (size === undefined) return new Response('Not found', { status: 404, headers: CORS });
    return new Response('Range not satisfiable', {
      status: 416,
      headers: { ...CORS, 'accept-ranges': 'bytes', 'content-range': `bytes */${size}` },
    });
  }
  if (!object) return new Response('Not found', { status: 404, headers: CORS });
  const headers = new Headers(CORS);
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('accept-ranges', 'bytes');
  // A post file never changes under its key, so the phone may keep it for an
  // hour; a story or a message stays private, with no stored copy.
  headers.set(
    'cache-control',
    kind === 'avatar' ? 'public, max-age=86400'
      : kind === 'ai-character' ? 'public, max-age=31536000, immutable'
        : kind === 'post' || kind === 'ai-scheduled' ? 'private, max-age=3600'
          : 'private, no-store'
  );
  // HEAD asks for the headers only: a player probes the size before it streams.
  let body = request.method === 'HEAD' ? null : object.body;
  if (kind === 'ai-character') {
    console.log('ai-character media', JSON.stringify({
      method: request.method,
      range: request.headers.get('range'),
      size: object.size,
      pieceLength: object.range?.length ?? null,
      contentType: object.httpMetadata?.contentType ?? null,
    }));
  }
  // AI character files are small. Read them fully before answering so no
  // storage stream is left running after the response goes out.
  if (body && kind === 'ai-character' && object.size <= 15 * 1024 * 1024) {
    body = await object.arrayBuffer();
  }
  // `range` also describes a full read, so the 206 answer needs a real request
  // range as well.
  if (range && object.range) {
    const offset = Number(object.range.offset) || 0;
    const length = Number(object.range.length) || Math.max(0, object.size - offset);
    headers.set('content-range', `bytes ${offset}-${offset + Math.max(0, length - 1)}/${object.size}`);
    headers.set('content-length', String(length));
    return new Response(body, { status: 206, headers });
  }
  headers.set('content-length', String(object.size));
  return new Response(body, { headers });
}

/**
 * `Range: bytes=start-end` (inclusive), `bytes=start-`, or `bytes=-suffix`.
 * A header that is not one of those is ignored, and the whole file is sent.
 */
function parseByteRange(value) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const [, start, end] = match;
  if (!start && !end) return null;
  if (!start) {
    const suffix = Number(end);
    return Number.isSafeInteger(suffix) && suffix > 0 ? { suffix } : null;
  }
  const offset = Number(start);
  if (!Number.isSafeInteger(offset)) return null;
  if (!end) return { offset };
  const last = Number(end);
  if (!Number.isSafeInteger(last) || last < offset) return null;
  return { offset, length: last - offset + 1 };
}

async function savePushToken(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const platform = body.platform;
  if (!/^[A-Za-z0-9_:\-\[\]]{1,4096}$/.test(token) || !['android', 'ios'].includes(platform)) {
    throw new HttpError(400, 'invalid_token', 'Provide a valid push token and device platform');
  }
  const sessionToken = request.headers.get('x-esogram-session');
  if (!sessionToken) throw new HttpError(401, 'session_revoked', 'Sign in on this device before registering push');
  const session = await one(env, `SELECT id FROM auth_sessions WHERE user_id = ? AND token_hash = ?
    AND revoked_at IS NULL AND datetime(last_active_at) > datetime('now','-90 days')`,
    user.firebase_uid ?? user.id, await hashSessionToken(sessionToken));
  if (!session) throw new HttpError(401, 'session_revoked', 'Sign in on this device before registering push');

  // The same app install can switch accounts. Move its token atomically, and
  // replace rotated tokens for this session without dropping other devices.
  const results = await env.DB.batch([
    env.DB.prepare(`DELETE FROM push_tokens WHERE (token = ? OR session_id = ?)
      AND EXISTS (SELECT 1 FROM auth_sessions WHERE id = ? AND revoked_at IS NULL)`)
      .bind(token, session.id, session.id),
    env.DB.prepare(`INSERT INTO push_tokens (user_id,token,platform,created_at,session_id)
      SELECT ?,?,?,?,id FROM auth_sessions WHERE id = ? AND revoked_at IS NULL`)
      .bind(user.id, token, platform, now(), session.id),
  ]);
  if (!results[1]?.meta?.changes) throw new HttpError(401, 'session_revoked', 'This device signed out before registration');
  return json({ ok: true });
}

/* -------------------------------------------------------------------------- */
/* Live video — Cloudflare Stream Live (WHIP publish / WHEP + HLS playback)   */
/* -------------------------------------------------------------------------- */

async function streamApi(env, path, method = 'GET', body) {
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  const apiToken = String(env.CLOUDFLARE_STREAM_API_TOKEN ?? '').trim();
  if (!apiToken || !accountId) {
    throw new HttpError(503, 'live_not_configured', 'Live streaming is not available right now. Please try again later.');
  }
  let response;
  try {
    response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/stream${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiToken}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    console.error('Cloudflare Stream network error', String(error?.message ?? error));
    throw new HttpError(502, 'stream_unavailable', 'Live video is unavailable right now. Check your connection and try again.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    const upstreamCodes = Array.isArray(payload?.errors) ? payload.errors.map((item) => item?.code).filter((code) => code !== undefined) : [];
    console.error('Cloudflare Stream API error', response.status, upstreamCodes, payload?.errors?.map((item) => item?.message).filter(Boolean).join('; '));
    let status = 502;
    let code = 'stream_upstream_error';
    let message = 'Live video could not be started right now. Please try again in a moment.';
    if (response.status === 401 || response.status === 403) {
      status = 503;
      code = 'live_not_configured';
      message = 'Live streaming is unavailable right now. Please try again later.';
    } else if (response.status === 429) {
      status = 429;
      code = 'stream_busy';
      message = 'Live streaming is busy right now. Please try again in a moment.';
    } else if (response.status === 404) {
      status = 404;
      code = 'stream_not_found';
      message = 'This live video is no longer available.';
    } else if (response.status === 400 || response.status === 422) {
      code = 'stream_rejected';
      message = 'Live video could not be started. Please try again.';
    }
    const error = new HttpError(status, code, message);
    error.upstreamStatus = response.status;
    error.upstreamCodes = upstreamCodes;
    throw error;
  }
  return payload.result;
}

function liveSessionPayload(row, request) {
  return {
    id: row.id,
    title: row.title,
    stream_uid: row.stream_uid,
    status: row.status,
    created_at: row.created_at,
    ended_at: row.ended_at,
    playback_url: row.playback_hls ?? null,
    playback_whep: row.playback_whep ?? null,
    creator: { id: row.owner_id, username: row.username ?? null, avatar_url: row.avatar_key ? mediaUrl(request, row.avatar_key) : null },
  };
}

async function listLiveSessions(request, env) {
  const viewer = await requireUser(request, env);
  const rows = await all(env,
    `SELECT l.*, u.username, u.avatar_key, u.is_private
       FROM live_sessions l JOIN users u ON u.id = l.owner_id
      WHERE l.status IN ('created','live','reconnecting')
      ORDER BY l.created_at DESC LIMIT 50`);
  const visible = [];
  for (const row of rows) {
    if (await canViewPrivateAccount(env, row.owner_id, viewer.id)) {
      visible.push(liveSessionPayload(row, request));
    }
  }
  return json({ live: visible });
}

async function createLiveSession(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const title = String(body.title ?? '').trim().slice(0, 100);
  if (!title) throw new HttpError(400, 'missing_title', 'Add a title for your live video');
  // A creator may have only one unfinished input at a time.
  const existing = await one(env,
    "SELECT * FROM live_sessions WHERE owner_id = ? AND status IN ('created','live','reconnecting') LIMIT 1",
    user.id);
  if (existing) {
    let currentInput = null;
    try {
      currentInput = await streamApi(env, `/live_inputs/${encodeURIComponent(existing.stream_uid)}`);
    } catch (error) {
      if (error instanceof HttpError && (error.status === 503 || error.status === 429)) throw error;
      if (!(error instanceof HttpError) || error.status !== 404) {
        console.error('Could not check existing live input; closing its local session', error?.code ?? error?.message);
      }
    }
    if (currentInput && ['connected', 'reconnected', 'reconnecting'].includes(currentInput.status)) {
      throw new HttpError(409, 'live_already_exists', 'End your current live session before starting another');
    }
    await run(env, "UPDATE live_sessions SET status = 'ended', ended_at = COALESCE(ended_at, ?) WHERE id = ?", now(), existing.id);
  }
  const input = await streamApi(env, '/live_inputs', 'POST', {
    meta: { name: title.slice(0, 100), esogram_user_id: user.id },
    recording: { mode: 'automatic', requireSignedURLs: false, hideLiveViewerCount: false },
    preferLowLatency: true,
  });
  if (!input?.uid || !input?.webRTC?.url || !input?.webRTCPlayback?.url) {
    console.error('Cloudflare Stream create response did not include WebRTC details', Boolean(input?.uid), Boolean(input?.webRTC?.url), Boolean(input?.webRTCPlayback?.url));
    throw new HttpError(502, 'stream_invalid_response', 'Live video could not be started right now. Please try again in a moment.');
  }
  const id = crypto.randomUUID();
  const createdAt = now();
  await run(env,
    'INSERT INTO live_sessions (id, stream_uid, owner_id, title, playback_hls, playback_whep, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
    id, input.uid, user.id, title, input.playback?.hls ?? null, input.webRTCPlayback.url, 'created', createdAt);
  return json({
    live: { id, title, stream_uid: input.uid, status: 'created', created_at: createdAt,
      playback_url: input.playback?.hls ?? null, playback_whep: input.webRTCPlayback.url },
    publish_url: input.webRTC.url,
  }, 201);
}

async function getLiveSession(request, env, params) {
  const viewer = await requireUser(request, env);
  const row = await one(env,
    `SELECT l.*, u.username, u.avatar_key
       FROM live_sessions l JOIN users u ON u.id = l.owner_id WHERE l.id = ?`, params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No live session found');
  if (row.owner_id !== viewer.id && !(await canViewPrivateAccount(env, row.owner_id, viewer.id))) {
    throw new HttpError(404, 'not_found', 'No live session found');
  }
  let input;
  try {
    input = await streamApi(env, `/live_inputs/${encodeURIComponent(row.stream_uid)}`);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) input = { status: 'ended' };
    else throw error;
  }
  const status = input.status === 'connected' || input.status === 'reconnected' ? 'live'
    : input.status === 'reconnecting' ? 'reconnecting'
    : ['client_disconnect', 'ttl_exceeded', 'failed_to_connect', 'failed_to_reconnect'].includes(input.status)
      ? 'ended' : row.status;
  if (status !== row.status) {
    await run(env, "UPDATE live_sessions SET status = ?, ended_at = CASE WHEN ? = 'ended' THEN COALESCE(ended_at, ?) ELSE ended_at END WHERE id = ?", status, status, now(), row.id);
  }
  const playbackHls = input.playback?.hls ?? row.playback_hls;
  if (status === 'live' && String(env.AI_MODERATION_ENABLED ?? '').toLowerCase() === 'true') {
    try {
      await startLiveStreamModeration(request, env, { ...row, playback_hls: playbackHls });
    } catch (error) {
      try { await streamApi(env, '/live_inputs/' + encodeURIComponent(row.stream_uid) + '/disable', 'POST'); } catch (stopError) { console.error('Could not stop unmonitored live stream', stopError); }
      await run(env, "UPDATE live_sessions SET status='ended',ended_at=COALESCE(ended_at,?) WHERE id=?", now(), row.id);
      throw error instanceof HttpError ? error : new HttpError(503, 'live_moderation_unavailable', 'Live broadcast stopped because AI safety monitoring could not start');
    }
  }
  return json({
    live: { ...liveSessionPayload({ ...row, status }, request), playback_url: input.playback?.hls ?? row.playback_hls,
      playback_whep: input.webRTCPlayback?.url ?? row.playback_whep },
    ...(row.owner_id === viewer.id ? { publish_url: input.webRTC?.url ?? null } : {}),
  });
}

async function accessibleLiveSession(request, env, id) {
  const user = await requireUser(request, env);
  const row = await one(env,
    `SELECT l.id, l.owner_id, l.status, u.username, u.avatar_key
       FROM live_sessions l JOIN users u ON u.id = l.owner_id WHERE l.id = ?`, id);
  if (!row || (row.owner_id !== user.id && !(await canViewPrivateAccount(env, row.owner_id, user.id)))) {
    throw new HttpError(404, 'not_found', 'No live session found');
  }
  if (row.status === 'ended') throw new HttpError(410, 'live_ended', 'This live video has ended');
  if (row.owner_id !== user.id && await one(env, 'SELECT user_id FROM live_blocks WHERE live_id = ? AND user_id = ?', row.id, user.id)) {
    throw new HttpError(403, 'live_blocked', 'You were removed from this live');
  }
  return { user, live: row };
}


async function liveTranslationToken(request,env,params) {
  const {user,live}=await accessibleLiveSession(request,env,params.id);
  if(!['live','reconnecting'].includes(live.status)) throw new HttpError(409,'live_not_active','Live audio translation is available while the broadcast is active');
  if(!env.DEEPGRAM_API_KEY) throw new HttpError(503,'live_translation_unconfigured','Live speech transcription is not configured');
  const response=await fetch('https://api.deepgram.com/v1/auth/grant',{
    method:'POST',headers:{authorization:'Token '+env.DEEPGRAM_API_KEY,'content-type':'application/json'},
    body:JSON.stringify({ttl_seconds:300})
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result?.access_token) throw new HttpError(502,'live_translation_unavailable','Could not start live audio transcription');
  return json({token:result.access_token,expiresIn:result.expires_in,liveId:live.id,languageModel:'nova-3'});
}

async function listLiveComments(request, env, params) {
  await accessibleLiveSession(request, env, params.id);
  const rows = await all(env,
    `SELECT c.id, c.live_id, c.body, c.created_at, u.id AS user_id, u.username, u.avatar_key,
            CASE WHEN p.comment_id IS NULL THEN 0 ELSE 1 END AS is_pinned
       FROM live_comments c JOIN users u ON u.id = c.user_id
       LEFT JOIN live_pins p ON p.live_id = c.live_id AND p.comment_id = c.id
      WHERE c.live_id = ? ORDER BY is_pinned DESC, c.created_at DESC LIMIT 50`, params.id);
  return json({ comments: rows.reverse().map((row) => ({
    id: row.id, live_id: row.live_id, user_id: row.user_id, username: row.username,
    avatar_url: row.avatar_key ? mediaUrl(request, row.avatar_key) : null,
    text: row.body, created_at: row.created_at, is_pinned: Boolean(row.is_pinned),
  })) });
}

async function addLiveComment(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text ?? '').trim().slice(0, 500);
  if (!text) throw new HttpError(400, 'empty_comment', 'Write a comment before sending');
  const settings = await one(env, 'SELECT allow_comments FROM live_settings WHERE owner_id = ?', live.owner_id);
  if (settings?.allow_comments === 0) throw new HttpError(403, 'comments_disabled', 'Comments are disabled for this Live');
  if (await one(env, 'SELECT user_id FROM live_mutes WHERE live_id = ? AND user_id = ?', live.id, user.id)) {
    throw new HttpError(403, 'live_muted', 'You are muted in this live');
  }
  const id = crypto.randomUUID();
  const createdAt = now();
  await run(env, 'INSERT INTO live_comments (id, live_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
    id, live.id, user.id, text, createdAt);
  return json({ comment: {
    id, live_id: live.id, user_id: user.id, username: user.username,
    avatar_url: user.avatar_key ? mediaUrl(request, user.avatar_key) : null,
    text, created_at: createdAt,
  } }, 201);
}

async function getLivePresence(request, env, params) {
  await accessibleLiveSession(request, env, params.id);
  const count = await one(env, 'SELECT COUNT(*) AS count FROM live_viewers WHERE live_id = ? AND last_seen_at >= ?',
    params.id, new Date(Date.now() - 45000).toISOString());
  return json({ viewer_count: Number(count?.count ?? 0) });
}

async function joinLiveSession(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  if (user.id === live.owner_id) return getLivePresence(request, env, params);
  const timestamp = now();
  await run(env,
    `INSERT INTO live_viewers (live_id, user_id, joined_at, last_seen_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(live_id, user_id) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
    live.id, user.id, timestamp, timestamp);
  const count = await one(env,
    'SELECT COUNT(*) AS count FROM live_viewers WHERE live_id = ? AND last_seen_at >= ?',
    live.id, new Date(Date.now() - 45000).toISOString());
  const total = await one(env, 'SELECT COUNT(DISTINCT user_id) AS count FROM live_viewers WHERE live_id = ?', live.id);
  await run(env, 'INSERT OR IGNORE INTO live_stats (live_id, peak_viewers, total_viewers) VALUES (?, 0, 0)', live.id);
  await run(env, 'UPDATE live_stats SET peak_viewers = MAX(peak_viewers, ?), total_viewers = MAX(total_viewers, ?) WHERE live_id = ?',
    Number(count?.count ?? 0), Number(total?.count ?? 0), live.id);
  return json({ joined: true, viewer_count: Number(count?.count ?? 0) });
}

async function leaveLiveSession(request, env, params) {
  const user = await requireUser(request, env);
  await run(env, 'UPDATE live_viewers SET last_seen_at = ? WHERE live_id = ? AND user_id = ?', '1970-01-01T00:00:00.000Z', params.id, user.id);
  const count = await one(env,
    'SELECT COUNT(*) AS count FROM live_viewers WHERE live_id = ? AND last_seen_at >= ?',
    params.id, new Date(Date.now() - 45000).toISOString());
  return json({ left: true, viewer_count: Number(count?.count ?? 0) });
}


async function getLiveActivities(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  const [questions, round] = await Promise.all([
    all(env, `SELECT a.id, a.prompt, a.answer, u.username FROM live_activities a
      JOIN users u ON u.id = a.user_id WHERE a.live_id = ? AND a.kind = 'question'
      ORDER BY a.created_at DESC, a.id DESC LIMIT 30`, live.id),
    one(env, `SELECT * FROM live_activities WHERE live_id = ? AND kind = 'trivia'
      ORDER BY created_at DESC, id DESC LIMIT 1`, live.id),
  ]);
  if (!round) return json({ questions, trivia: null });
  const [vote, tallies] = await Promise.all([
    one(env, 'SELECT choice FROM live_trivia_votes WHERE activity_id = ? AND user_id = ?', round.id, user.id),
    all(env, 'SELECT choice, COUNT(*) AS count FROM live_trivia_votes WHERE activity_id = ? GROUP BY choice', round.id),
  ]);
  const canSeeResults = Boolean(vote) || live.owner_id === user.id;
  return json({ questions, trivia: { id: round.id, prompt: round.prompt, options: JSON.parse(round.options),
    choice: vote?.choice ?? null, correct: canSeeResults ? round.correct : null,
    tallies: canSeeResults ? tallies : [] } });
}

async function updateLiveActivities(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  if (!['live', 'reconnecting'].includes(live.status)) throw new HttpError(409, 'live_not_active', 'Activities are available once Live connects');
  const body = await request.json().catch(() => ({}));
  const host = user.id === live.owner_id;
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 300) : '';
  const id = typeof body.id === 'string' ? body.id : '';
  if (body.action === 'question' && text) {
    const muted = await one(env, 'SELECT user_id FROM live_mutes WHERE live_id = ? AND user_id = ?', live.id, user.id);
    if (muted) throw new HttpError(403, 'live_muted', 'You are muted in this live');
    await run(env, "INSERT INTO live_activities (id, live_id, user_id, kind, prompt, created_at) VALUES (?, ?, ?, 'question', ?, ?)",
      crypto.randomUUID(), live.id, user.id, text, now());
  } else if (body.action === 'answer' && text && id) {
    if (!host) throw new HttpError(403, 'forbidden', 'Only the host can answer questions');
    const question = await one(env, "SELECT id FROM live_activities WHERE id = ? AND live_id = ? AND kind = 'question'", id, live.id);
    if (!question) throw new HttpError(404, 'not_found', 'Question not found');
    await run(env, "UPDATE live_activities SET answer = ? WHERE id = ? AND live_id = ?", text, id, live.id);
  } else if (body.action === 'trivia' && text) {
    if (!host) throw new HttpError(403, 'forbidden', 'Only the host can start trivia');
    const options = Array.isArray(body.options) ? body.options.map(option => typeof option === 'string' ? option.trim().slice(0, 100) : '') : [];
    if (options.length !== 2 || options.some(option => !option) || options[0].toLowerCase() === options[1].toLowerCase() || ![0, 1].includes(body.correct)) {
      throw new HttpError(400, 'invalid_trivia', 'Add two different answers and choose the correct one');
    }
    await run(env, "INSERT INTO live_activities (id, live_id, user_id, kind, prompt, options, correct, created_at) VALUES (?, ?, ?, 'trivia', ?, ?, ?, ?)",
      crypto.randomUUID(), live.id, user.id, text, JSON.stringify(options), body.correct, now());
  } else if (body.action === 'vote' && id && [0, 1].includes(body.choice)) {
    if (host) throw new HttpError(403, 'forbidden', 'Only viewers can vote');
    const round = await one(env, "SELECT id FROM live_activities WHERE live_id = ? AND kind = 'trivia' ORDER BY created_at DESC, id DESC LIMIT 1", live.id);
    if (round?.id !== id) throw new HttpError(409, 'trivia_changed', 'The trivia round changed. Refresh and try again');
    await run(env, 'INSERT OR IGNORE INTO live_trivia_votes (activity_id, user_id, choice) VALUES (?, ?, ?)', id, user.id, body.choice);
  } else {
    throw new HttpError(400, 'invalid_activity', 'Check the activity details and try again');
  }
  return getLiveActivities(request, env, params);
}

async function ensureLiveHistory(env, session) {
  if (!session || session.status !== 'ended') return;
  const endedAt = session.ended_at ?? now();
  const duration = Math.max(0, Math.floor((Date.parse(endedAt) - Date.parse(session.created_at)) / 1000));
  await run(env, `INSERT OR IGNORE INTO live_history
    (id, live_id, owner_id, title, duration_seconds, viewers_count, peak_viewers, comments_count, gifts_count, gifts_coins, created_at, replay_url)
    SELECT ?, l.id, l.owner_id, l.title, ?,
      MAX(COALESCE(s.total_viewers, 0), (SELECT COUNT(*) FROM live_viewers WHERE live_id = l.id AND user_id <> l.owner_id)),
      COALESCE(s.peak_viewers, 0),
      (SELECT COUNT(*) FROM live_comments WHERE live_id = l.id),
      (SELECT COUNT(*) FROM live_gifts WHERE live_id = l.id),
      (SELECT COALESCE(SUM(coins), 0) FROM live_gifts WHERE live_id = l.id), ?, NULL
    FROM live_sessions l LEFT JOIN live_stats s ON s.live_id = l.id WHERE l.id = ?`,
    crypto.randomUUID(), duration, endedAt, session.id);
}

async function getLiveSummary(request, env, params) {
  const user = await requireUser(request, env);
  const session = await one(env, 'SELECT * FROM live_sessions WHERE id = ? AND owner_id = ?', params.id, user.id);
  if (session?.status === 'ended') await ensureLiveHistory(env, session);
  const summary = await one(env, 'SELECT * FROM live_history WHERE live_id = ? AND owner_id = ?', params.id, user.id);
  if (!summary) throw new HttpError(404, 'not_found', 'Live insights are not available');
  return json({ summary });
}

async function endLiveSession(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM live_sessions WHERE id = ?', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No live session found');
  if (row.owner_id !== user.id) throw new HttpError(403, 'forbidden', 'Only the broadcaster can end this live session');
  if (row.status !== 'ended' && row.stream_uid) {
    try {
      await streamApi(env, `/live_inputs/${encodeURIComponent(row.stream_uid)}/disable`, 'POST');
    } catch (error) {
      // The local session and its history must still close when the upstream
      // input is already gone or temporarily unreachable.
      console.error('Could not disable live input while ending session', error?.code ?? error?.message);
    }
  }
  const endedAt = row.ended_at ?? now();
  const duration = Math.max(0, Math.floor((Date.parse(endedAt) - Date.parse(row.created_at)) / 1000));
  await env.DB.batch([
    env.DB.prepare("UPDATE live_sessions SET status = 'ended', ended_at = COALESCE(ended_at, ?) WHERE id = ?").bind(endedAt, row.id),
    env.DB.prepare(`INSERT OR IGNORE INTO live_history
      (id, live_id, owner_id, title, duration_seconds, viewers_count, peak_viewers, comments_count, gifts_count, gifts_coins, created_at, replay_url)
      SELECT ?, l.id, l.owner_id, l.title, ?,
        MAX(COALESCE(s.total_viewers, 0), (SELECT COUNT(*) FROM live_viewers WHERE live_id = l.id AND user_id <> l.owner_id)),
        COALESCE(s.peak_viewers, 0),
        (SELECT COUNT(*) FROM live_comments WHERE live_id = l.id),
        (SELECT COUNT(*) FROM live_gifts WHERE live_id = l.id),
        (SELECT COALESCE(SUM(coins), 0) FROM live_gifts WHERE live_id = l.id), l.ended_at, NULL
      FROM live_sessions l LEFT JOIN live_stats s ON s.live_id = l.id WHERE l.id = ?`)
      .bind(crypto.randomUUID(), duration, row.id),
  ]);
  const summary = await one(env, 'SELECT * FROM live_history WHERE live_id = ?', row.id);
  return json({ ended: true, id: row.id, summary });
}

/* -------------------------------------------------------------------------- */

async function requireLiveModerator(env, liveId, userId) {
  const live = await one(env, 'SELECT id, owner_id FROM live_sessions WHERE id = ?', liveId);
  if (!live) throw new HttpError(404, 'not_found', 'No live session found');
  const mod = live.owner_id === userId ? true : await one(env, 'SELECT user_id FROM live_moderators WHERE live_id = ? AND user_id = ?', liveId, userId);
  if (!mod) throw new HttpError(403, 'forbidden', 'Only the host or a moderator can do that');
  return live;
}

async function getLiveHeartStats(request, env, params) {
  await accessibleLiveSession(request, env, params.id);
  const total = await one(env, 'SELECT COUNT(*) AS count FROM live_hearts WHERE live_id = ?', params.id);
  const senders = await all(env, `SELECT u.id AS user_id, u.username, COUNT(h.id) AS hearts
    FROM live_hearts h JOIN users u ON u.id = h.user_id WHERE h.live_id = ?
    GROUP BY u.id, u.username ORDER BY hearts DESC LIMIT 20`, params.id);
  return json({ total_hearts: Number(total?.count ?? 0), top_senders: senders.map((row) => ({ user_id: row.user_id, username: row.username, hearts: Number(row.hearts ?? 0) })) });
}

async function sendLiveHeart(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  if (await one(env, 'SELECT user_id FROM live_blocks WHERE live_id = ? AND user_id = ?', live.id, user.id)) throw new HttpError(403, 'live_blocked', 'You cannot interact with this live');
  const settings = await one(env, 'SELECT allow_hearts FROM live_settings WHERE owner_id = ?', live.owner_id);
  if (settings?.allow_hearts === 0) throw new HttpError(403, 'hearts_disabled', 'Hearts are disabled for this Live');
  await run(env, 'INSERT INTO live_hearts (id, live_id, user_id, created_at) VALUES (?, ?, ?, ?)', crypto.randomUUID(), live.id, user.id, now());
  const total = await one(env, 'SELECT COUNT(*) AS count FROM live_hearts WHERE live_id = ?', live.id);
  return json({ total_hearts: Number(total?.count ?? 0) }, 201);
}

async function sendLiveGift(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  const settings = await one(env, 'SELECT allow_gifts FROM live_settings WHERE owner_id = ?', live.owner_id);
  if (settings?.allow_gifts === 0) throw new HttpError(403, 'gifts_disabled', 'Gifts are disabled for this Live');
  const body = await request.json().catch(() => ({}));
  const catalog = { rose: ['Rose', '🌹', 10], heart: ['Heart', '💖', 20], star: ['Star', '⭐', 50], crown: ['Crown', '👑', 500] };
  const gift = catalog[String(body.gift_id ?? '')];
  if (!gift) throw new HttpError(400, 'invalid_gift', 'This gift is not available');
  const debit = await env.DB.prepare('UPDATE live_wallets SET coin_balance = coin_balance - ?, updated_at = ? WHERE user_id = ? AND coin_balance >= ?')
    .bind(gift[2], now(), user.id, gift[2]).run();
  if (!debit.meta?.changes) throw new HttpError(402, 'insufficient_coins', 'You do not have enough coins');
  const id = crypto.randomUUID(), createdAt = now();
  await run(env, 'INSERT INTO live_gifts (id, live_id, sender_id, gift_id, gift_name, gift_emoji, coins, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id, live.id, user.id, body.gift_id, gift[0], gift[1], gift[2], createdAt);
  const wallet = await one(env, 'SELECT coin_balance FROM live_wallets WHERE user_id = ?', user.id);
  return json({ gift: { id, live_id: live.id, sender_id: user.id, sender_username: user.username, gift_id: body.gift_id, gift_name: gift[0], gift_emoji: gift[1], coins: gift[2], created_at: createdAt }, wallet_balance: Number(wallet?.coin_balance ?? 0) }, 201);
}

async function liveGiftLeaderboard(request, env, params) {
  await accessibleLiveSession(request, env, params.id);
  const rows = await all(env, `SELECT u.id AS user_id, u.username, u.avatar_key, COUNT(g.id) AS gifts_count, SUM(g.coins) AS coins_sent
    FROM live_gifts g JOIN users u ON u.id = g.sender_id WHERE g.live_id = ?
    GROUP BY u.id, u.username, u.avatar_key ORDER BY coins_sent DESC, gifts_count DESC LIMIT 50`, params.id);
  return json({ leaderboard: rows.map((r) => ({ user_id: r.user_id, username: r.username, avatar_url: r.avatar_key ? mediaUrl(request, r.avatar_key) : null, gifts_count: Number(r.gifts_count ?? 0), coins_sent: Number(r.coins_sent ?? 0) })) });
}

/** POST /api/admin/verified/grant — admin grants or revokes a user's blue tick. */
async function adminGrantVerified(request, env) {
  await requireAdmin(request, env);
  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? '').trim().replace(/^@+/, '');
  if (!username) throw new HttpError(400, 'invalid_username', 'Provide a username.');
  const verified = body.verified === false ? 0 : 1;
  const target = await one(env, 'SELECT id, username FROM users WHERE lower(username) = lower(?)', username);
  if (!target) throw new HttpError(404, 'not_found', 'User not found.');
  await run(env, 'UPDATE users SET is_verified = ? WHERE id = ?', verified, target.id);
  return json({ ok: true, id: target.id, username: target.username, is_verified: verified === 1 });
}

/** GET /api/gifts/balance — the signed-in account's coin wallet. */
async function giftBalance(request, env) {
  const user = await requireUser(request, env);
  const coins = await coinsFor(env, user.id);
  return json({
    balance: Number(coins?.balance ?? 0),
    earned: Number(coins?.total_earned ?? 0),
    spent: Number(coins?.total_spent ?? 0),
  });
}

/**
 * GET /api/gifts/history — the Live gifts this account sent or received.
 * Live gifts are the only gifts the Worker stores today, so the list is empty
 * until someone sends one on a stream.
 */
async function giftHistory(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT g.id, g.live_id, g.thread_id, g.post_id, g.gift_id, g.gift_name, g.gift_emoji, g.coins,
       g.created_at, g.status, s.username AS sender_username, g.receiver_username
     FROM gift_sends g JOIN users s ON s.id = g.sender_id
     WHERE g.sender_id = ? OR g.receiver_id = ?
     ORDER BY g.created_at DESC LIMIT 200`,
    user.id,
    user.id
  );
  return json({
    gifts: rows.map((row) => ({
      id: row.id,
      live_id: row.live_id,
      thread_id: row.thread_id,
      post_id: row.post_id,
      item_id: row.gift_id,
      name: row.gift_name,
      emoji: row.gift_emoji,
      coins: Number(row.coins ?? 0),
      sender_username: row.sender_username,
      receiver_username: row.receiver_username,
      created_at: row.created_at,
      status: row.status,
      direction: row.sender_username === user.username ? 'sent' : 'received',
    })),
  });
}

/** Legacy mock purchases cannot credit real wallets. */
async function giftBuyCoins(request, env) {
  await requireUser(request, env);
  throw new HttpError(410, 'mock_purchase_disabled', 'Use Stripe Checkout for coin purchases.');
}

/** The gift catalogue the app shows. Prices are the Worker's rule, not the client's. */
const GIFT_CATALOG = {
  'gift-rose': { name: 'Rose', emoji: '🌹', coins: 10 },
  'gift-tulip': { name: 'Tulip', emoji: '🌷', coins: 15 },
  'gift-bouquet': { name: 'Bouquet', emoji: '💐', coins: 50 },
  'gift-cherry': { name: 'Cherry Blossom', emoji: '🌸', coins: 25 },
  'gift-heart': { name: 'Heart', emoji: '❤️', coins: 5 },
  'gift-sparkle': { name: 'Sparkle Heart', emoji: '💖', coins: 20 },
  'gift-cupid': { name: 'Cupid', emoji: '🏹', coins: 100 },
  'gift-teddy': { name: 'Teddy', emoji: '🧸', coins: 60 },
  'gift-puppy': { name: 'Puppy', emoji: '🐶', coins: 30 },
  'gift-unicorn': { name: 'Unicorn', emoji: '🦄', coins: 200 },
  'gift-diamond': { name: 'Diamond', emoji: '💎', coins: 500 },
  'gift-crown': { name: 'Crown', emoji: '👑', coins: 300 },
  'gift-ring': { name: 'Ring', emoji: '💍', coins: 400 },
  'gift-car': { name: 'Sports Car', emoji: '🏎️', coins: 800 },
  'gift-cake': { name: 'Cake', emoji: '🎂', coins: 40 },
  'gift-donut': { name: 'Donut', emoji: '🍩', coins: 8 },
  'gift-champagne': { name: 'Champagne', emoji: '🍾', coins: 150 },
  'gift-coffee': { name: 'Coffee', emoji: '☕', coins: 12 },
};

/**
 * POST /api/gifts/send — one gift in a chat, under a post or on a Live.
 *
 * The Worker holds the price, takes the coins from the sender in one atomic
 * update, and writes the row. A Live gift also joins the stream list and pays
 * the host 80%. A sender without enough coins gets 402.
 */
async function giftSend(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const giftId = String(body.gift_id ?? '');
  const gift = GIFT_CATALOG[giftId];
  if (!gift) throw new HttpError(400, 'invalid_gift', 'This gift is not available');

  const liveId = body.live_id ? String(body.live_id) : null;
  const threadId = body.thread_id ? String(body.thread_id) : null;
  const postId = body.post_id ? String(body.post_id) : null;
  if ([liveId, threadId, postId].filter(Boolean).length > 1) {
    throw new HttpError(400, 'invalid_target', 'Send a gift to one place');
  }

  let receiverId = null;
  let hostShare = 0;
  if (liveId) {
    const live = await one(env, 'SELECT id, owner_id FROM live_sessions WHERE id = ?', liveId);
    if (!live) throw new HttpError(404, 'not_found', 'No live session found');
    receiverId = live.owner_id;
    hostShare = Math.floor((gift.coins * 80) / 100);
  } else if (threadId) {
    await ensureThreadMember(env, threadId, user.id);
    const peer = await one(
      env,
      'SELECT user_id FROM thread_members WHERE thread_id = ? AND user_id != ? LIMIT 1',
      threadId,
      user.id
    );
    receiverId = peer?.user_id ?? null;
  } else if (postId) {
    const post = await one(env, 'SELECT user_id FROM posts WHERE id = ?', postId);
    receiverId = post?.user_id ?? null;
  }

  // A gift must go to someone else. Never charge coins for your own post,
  // live or chat.
  if (receiverId && receiverId === user.id) {
    throw new HttpError(400, 'self_gift', 'You cannot gift yourself');
  }

  await coinsFor(env, user.id);
  const createdAt = now();
  const debit = await env.DB.prepare(
    'UPDATE user_coins SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ? WHERE user_id = ? AND balance >= ?'
  )
    .bind(gift.coins, gift.coins, createdAt, user.id, gift.coins)
    .run();
  if (!debit.meta?.changes) {
    throw new HttpError(402, 'insufficient_coins', 'You do not have enough coins');
  }

  const id = crypto.randomUUID();
  const receiver = receiverId
    ? await one(env, 'SELECT username FROM users WHERE id = ?', receiverId)
    : null;
  await run(
    env,
    `INSERT INTO gift_sends
      (id, sender_id, receiver_id, receiver_username, gift_id, gift_name, gift_emoji, coins, thread_id, live_id, post_id, message, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'accepted', ?)`,
    id,
    user.id,
    receiverId,
    receiver?.username ?? null,
    giftId,
    gift.name,
    gift.emoji,
    gift.coins,
    threadId,
    liveId,
    postId,
    body.message ? String(body.message).slice(0, 200) : null,
    createdAt
  );

  if (liveId) {
    await run(
      env,
      'INSERT INTO live_gifts (id, live_id, sender_id, gift_id, gift_name, gift_emoji, coins, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      liveId,
      user.id,
      giftId,
      gift.name,
      gift.emoji,
      gift.coins,
      createdAt
    );
    if (receiverId && hostShare > 0) {
      await run(
        env,
        'UPDATE user_coins SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ? WHERE user_id = ?',
        hostShare,
        hostShare,
        createdAt,
        receiverId
      );
    }
  }

  const wallet = await one(env, 'SELECT balance FROM user_coins WHERE user_id = ?', user.id);
  return json(
    {
      gift: {
        id,
        item_id: giftId,
        name: gift.name,
        emoji: gift.emoji,
        coins: gift.coins,
        thread_id: threadId,
        live_id: liveId,
        post_id: postId,
        receiver_username: receiver?.username ?? null,
        created_at: createdAt,
        status: 'accepted',
      },
      balance: Number(wallet?.balance ?? 0),
    },
    201
  );
}

async function moderateLive(request, env, params) {
  const { user, live: session } = await accessibleLiveSession(request, env, params.id);
  const live = await requireLiveModerator(env, params.id, user.id);
  const body = await request.json().catch(() => ({}));
  const action = String(body.action ?? ''), target = String(body.target_user_id ?? ''), commentId = String(body.comment_id ?? '');
  const timestamp = now();
  if (['block', 'unblock', 'mute', 'unmute', 'make_moderator', 'remove_moderator'].includes(action)) {
    if (!target || target === live.owner_id || target === user.id) throw new HttpError(400, 'invalid_target', 'Choose a valid user');
    const targetMod = await one(env, 'SELECT user_id FROM live_moderators WHERE live_id = ? AND user_id = ?', live.id, target);
    if (targetMod && user.id !== live.owner_id) throw new HttpError(403, 'moderator_protected', 'Only the host can manage moderators');
    if (action === 'block') { await run(env, 'INSERT OR REPLACE INTO live_blocks VALUES (?, ?, ?, ?)', live.id, target, user.id, timestamp); await run(env, 'UPDATE live_viewers SET last_seen_at = ? WHERE live_id = ? AND user_id = ?', '1970-01-01T00:00:00.000Z', live.id, target); }
    if (action === 'unblock') await run(env, 'DELETE FROM live_blocks WHERE live_id = ? AND user_id = ?', live.id, target);
    if (action === 'mute') await run(env, 'INSERT OR REPLACE INTO live_mutes VALUES (?, ?, ?, ?)', live.id, target, user.id, timestamp);
    if (action === 'unmute') await run(env, 'DELETE FROM live_mutes WHERE live_id = ? AND user_id = ?', live.id, target);
    if (action === 'make_moderator') { if (user.id !== live.owner_id) throw new HttpError(403, 'forbidden', 'Only the host can add moderators'); await run(env, 'INSERT OR IGNORE INTO live_moderators VALUES (?, ?, ?, ?)', live.id, target, user.id, timestamp); }
    if (action === 'remove_moderator') { if (user.id !== live.owner_id) throw new HttpError(403, 'forbidden', 'Only the host can remove moderators'); await run(env, 'DELETE FROM live_moderators WHERE live_id = ? AND user_id = ?', live.id, target); }
  } else if (['pin_comment', 'unpin_comment', 'delete_comment'].includes(action)) {
    if (!commentId) throw new HttpError(400, 'invalid_comment', 'Choose a comment');
    const found = await one(env, 'SELECT id FROM live_comments WHERE id = ? AND live_id = ?', commentId, live.id);
    if (!found) throw new HttpError(404, 'not_found', 'Comment not found');
    if (action === 'pin_comment') await run(env, 'INSERT OR REPLACE INTO live_pins VALUES (?, ?, ?, ?)', live.id, commentId, user.id, timestamp);
    if (action === 'unpin_comment') await run(env, 'DELETE FROM live_pins WHERE live_id = ? AND comment_id = ?', live.id, commentId);
    if (action === 'delete_comment') { await run(env, 'DELETE FROM live_comments WHERE id = ?', commentId); await run(env, 'DELETE FROM live_pins WHERE live_id = ? AND comment_id = ?', live.id, commentId); }
  } else throw new HttpError(400, 'invalid_action', 'Unsupported moderation action');
  await run(env, 'INSERT INTO live_moderation_log VALUES (?, ?, ?, ?, ?, ?)', crypto.randomUUID(), session.id, user.id, target || null, action, timestamp);
  return json({ success: true });
}

async function listLiveInvites(request, env, params) {
  const user = await requireUser(request, env);
  const live = await one(env, 'SELECT id, owner_id FROM live_sessions WHERE id = ?', params.id);
  if (!live || (live.owner_id !== user.id && !(await one(env, 'SELECT id FROM live_guest_invites WHERE live_id = ? AND guest_id = ?', live.id, user.id)))) {
    throw new HttpError(404, 'not_found', 'No live session found');
  }
  const rows = await all(env, `SELECT i.*, u.username, u.avatar_key FROM live_guest_invites i
    JOIN users u ON u.id = i.guest_id WHERE i.live_id = ? ORDER BY i.created_at DESC LIMIT 50`, live.id);
  return json({ invites: rows.map((r) => ({ id: r.id, live_id: r.live_id, host_id: r.host_id, guest_id: r.guest_id, username: r.username, avatar_url: r.avatar_key ? mediaUrl(request, r.avatar_key) : null, status: r.status, can_respond: r.guest_id === user.id, created_at: r.created_at })) });
}

async function listLiveModerationLog(request, env, params) {
  const { user } = await accessibleLiveSession(request, env, params.id);
  await requireLiveModerator(env, params.id, user.id);
  const rows = await all(env, `SELECT m.id, m.action, m.created_at, actor.username AS moderator_username,
      target.username AS target_username
    FROM live_moderation_log m
    JOIN users actor ON actor.id = m.moderator_id
    LEFT JOIN users target ON target.id = m.target_user_id
    WHERE m.live_id = ? ORDER BY m.created_at DESC LIMIT 100`, params.id);
  return json({ actions: rows });
}

async function listLiveBlockedUsers(request, env, params) {
  const { user } = await accessibleLiveSession(request, env, params.id);
  await requireLiveModerator(env, params.id, user.id);
  const rows = await all(env, `SELECT b.user_id, b.created_at, u.username, u.avatar_key
    FROM live_blocks b JOIN users u ON u.id = b.user_id WHERE b.live_id = ? ORDER BY b.created_at DESC`, params.id);
  return json({ blocked: rows.map((r) => ({ user_id: r.user_id, username: r.username, avatar_url: r.avatar_key ? mediaUrl(request, r.avatar_key) : null, created_at: r.created_at })) });
}

async function inviteLiveGuest(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  if (live.owner_id !== user.id) throw new HttpError(403, 'forbidden', 'Only the host can invite guests');
  const settings = await one(env, 'SELECT allow_guests FROM live_settings WHERE owner_id = ?', user.id);
  if (settings?.allow_guests === 0) throw new HttpError(403, 'guests_disabled', 'Guest invitations are disabled for this Live');
  const body = await request.json().catch(() => ({})), guestId = String(body.user_id ?? '');
  if (!guestId || guestId === user.id || !(await one(env, 'SELECT id FROM users WHERE id = ?', guestId))) throw new HttpError(400, 'invalid_guest', 'Choose a valid guest');
  if (!(await one(env, 'SELECT follower_id FROM follows WHERE follower_id = ? AND following_id = ?', guestId, user.id))) {
    throw new HttpError(403, 'guest_must_follow', 'Guests must follow the host before they can be invited');
  }
  const active = await one(env, "SELECT COUNT(*) AS count FROM live_guest_invites WHERE live_id = ? AND status = 'accepted'", live.id);
  if (Number(active?.count ?? 0) >= 3) throw new HttpError(409, 'guest_limit', 'This live already has three guests');
  const id = crypto.randomUUID(), timestamp = now();
  await run(env, "INSERT INTO live_guest_invites (id, live_id, host_id, guest_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)", id, live.id, user.id, guestId, timestamp, timestamp);
  return json({ invite: { id, live_id: live.id, host_id: user.id, guest_id: guestId, status: 'pending', created_at: timestamp } }, 201);
}

async function respondLiveGuestInvite(request, env, params) {
  const user = await requireUser(request, env);
  const invite = await one(env, 'SELECT * FROM live_guest_invites WHERE id = ? AND live_id = ?', params.inviteId, params.id);
  if (!invite) throw new HttpError(404, 'not_found', 'Invitation not found');
  const body = await request.json().catch(() => ({})), response = String(body.response ?? '');
  const host = invite.host_id === user.id, guest = invite.guest_id === user.id;
  if (!host && !guest) throw new HttpError(403, 'forbidden', 'This invitation is not for you');
  const states = { accept: ['accepted', guest && invite.status === 'pending'], decline: ['declined', guest && invite.status === 'pending'], cancel: ['cancelled', host && invite.status === 'pending'], leave: ['left', guest && invite.status === 'accepted'] };
  const next = states[response];
  if (!next || !next[1]) throw new HttpError(403, 'forbidden', 'This invitation cannot be changed');
  const updatedAt = now();
  await run(env, 'UPDATE live_guest_invites SET status = ?, updated_at = ? WHERE id = ?', next[0], updatedAt, invite.id);
  const updated = await one(env, 'SELECT * FROM live_guest_invites WHERE id = ?', invite.id);
  return json({ invite: { id: updated.id, live_id: updated.live_id, host_id: updated.host_id, guest_id: updated.guest_id, status: updated.status, created_at: updated.created_at } });
}

async function reportLive(request, env, params) {
  const { user, live } = await accessibleLiveSession(request, env, params.id);
  const body = await request.json().catch(() => ({})), reason = String(body.reason ?? '');
  if (!['spam', 'harassment', 'nudity', 'violence', 'other'].includes(reason)) throw new HttpError(400, 'invalid_reason', 'Choose a valid report reason');
  await run(env, 'INSERT INTO live_reports VALUES (?, ?, ?, ?, ?, ?)', crypto.randomUUID(), live.id, user.id, reason, String(body.details ?? '').slice(0, 1000), now());
  return json({ reported: true }, 201);
}

async function saveLiveReplay(request, env, params) {
  const user = await requireUser(request, env);
  const live = await one(env, 'SELECT * FROM live_sessions WHERE id = ?', params.id);
  if (!live) throw new HttpError(404, 'not_found', 'No live session found');
  if (live.owner_id !== user.id) throw new HttpError(403, 'forbidden', 'Only the host can save this replay');
  if (live.status !== 'ended') throw new HttpError(409, 'live_still_active', 'End the live before saving its replay');
  const recordings = await streamApi(env, `/live_inputs/${encodeURIComponent(live.stream_uid)}/videos`);
  const ready = (Array.isArray(recordings) ? recordings : [])
    .filter((video) => video?.status?.state === 'ready' && video?.uid)
    .sort((a, b) => new Date(b.created ?? 0).getTime() - new Date(a.created ?? 0).getTime())[0];
  if (!ready) throw new HttpError(409, 'replay_processing', 'Your replay is still processing. Try again shortly.');
  const id = crypto.randomUUID();
  const createdAt = now();
  if (!ready.playback?.hls) throw new HttpError(502, 'replay_playback_missing', 'The replay is not ready yet. Try again shortly.');
  const videoUrl = ready.playback.hls;
  await run(env, `INSERT OR REPLACE INTO live_replays
    (id, live_id, owner_id, title, video_url, thumbnail_url, duration_seconds, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    id, live.id, user.id, live.title, videoUrl, ready.thumbnail ?? null, Math.round(Number(ready.duration ?? 0)), createdAt);
  const replayComments = await all(env, `SELECT c.id, c.body, c.created_at, u.username, u.avatar_key,
      MAX(0, (julianday(c.created_at) - julianday(l.created_at)) * 86400) AS timestamp_seconds,
      CASE WHEN p.comment_id IS NULL THEN 0 ELSE 1 END AS is_pinned
    FROM live_comments c JOIN users u ON u.id = c.user_id
    JOIN live_sessions l ON l.id = c.live_id
    LEFT JOIN live_pins p ON p.live_id = c.live_id AND p.comment_id = c.id
    WHERE c.live_id = ? ORDER BY c.created_at ASC`, live.id);
  await env.DB.batch(replayComments.map((comment) => env.DB.prepare(
    'INSERT OR REPLACE INTO live_replay_comments (id, replay_id, username, avatar_key, body, timestamp_seconds, created_at, is_pinned) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(comment.id, id, comment.username, comment.avatar_key ?? null, comment.body, Number(comment.timestamp_seconds ?? 0), comment.created_at, Number(comment.is_pinned ?? 0))));
  await run(env, 'UPDATE live_history SET replay_url = ? WHERE live_id = ? AND owner_id = ?', videoUrl, live.id, user.id);
  return json({ replay: { id, live_id: live.id, title: live.title, video_url: videoUrl, thumbnail_url: ready.thumbnail ?? null, duration_seconds: Math.round(Number(ready.duration ?? 0)), created_at: createdAt, expires_at: null, comments: replayComments.map((comment) => ({ id: comment.id, username: comment.username, avatar_url: comment.avatar_key ? mediaUrl(request, comment.avatar_key) : null, text: comment.body, timestamp: Number(comment.timestamp_seconds ?? 0), created_at: comment.created_at, is_pinned: Boolean(comment.is_pinned) })) } }, 201);
}

async function getLiveReplay(request, env, params) {
  const user = await requireUser(request, env);
  const live = await one(env, 'SELECT owner_id FROM live_sessions WHERE id = ?', params.id);
  if (!live || (live.owner_id !== user.id && !(await canViewPrivateAccount(env, live.owner_id, user.id)))) {
    throw new HttpError(404, 'not_found', 'No live replay found');
  }
  const replay = await one(env, 'SELECT * FROM live_replays WHERE live_id = ?', params.id);
  if (!replay || (replay.expires_at && new Date(replay.expires_at).getTime() <= Date.now())) return json({ replay: null });
  const comments = await all(env, 'SELECT id, username, avatar_key, body, timestamp_seconds, created_at, is_pinned FROM live_replay_comments WHERE replay_id = ? ORDER BY timestamp_seconds ASC', replay.id);
  return json({ replay: { id: replay.id, live_id: replay.live_id, title: replay.title, video_url: replay.video_url, thumbnail_url: replay.thumbnail_url, duration_seconds: replay.duration_seconds, created_at: replay.created_at, expires_at: replay.expires_at, comments: comments.map((comment) => ({ id: comment.id, username: comment.username, avatar_url: comment.avatar_key ? mediaUrl(request, comment.avatar_key) : null, text: comment.body, timestamp: Number(comment.timestamp_seconds ?? 0), created_at: comment.created_at, is_pinned: Boolean(comment.is_pinned) })) } });
}

async function creatorInsights(request, env) {
  const user = await requireUser(request, env);
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [followers, posts, likes, comments, live] = await Promise.all([
    one(env, 'SELECT COUNT(*) AS count FROM follows WHERE following_id = ?', user.id),
    one(env, 'SELECT COUNT(*) AS count FROM posts WHERE user_id = ? AND deleted_at IS NULL', user.id),
    one(env, 'SELECT COUNT(*) AS count FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = ? AND p.deleted_at IS NULL AND l.created_at >= ?', user.id, since),
    one(env, 'SELECT COUNT(*) AS count FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.user_id = ? AND p.deleted_at IS NULL AND c.deleted_at IS NULL AND c.created_at >= ?', user.id, since),
    one(env, `SELECT COUNT(*) AS sessions, COALESCE(SUM(viewers_count),0) AS viewers,
      COALESCE(SUM(gifts_count),0) AS gifts, COALESCE(SUM(gifts_coins),0) AS gift_coins
      FROM live_history WHERE owner_id = ? AND created_at >= ?`, user.id, since),
  ]);
  const recentLives = await all(env, `SELECT id, title, duration_seconds, viewers_count, peak_viewers,
    comments_count, gifts_count, gifts_coins, created_at
    FROM live_history WHERE owner_id = ? ORDER BY created_at DESC LIMIT 5`, user.id);
  return json({ period: '30d', since, metrics: {
    followers: Number(followers?.count ?? 0), posts: Number(posts?.count ?? 0),
    likes: Number(likes?.count ?? 0), comments: Number(comments?.count ?? 0),
    live_sessions: Number(live?.sessions ?? 0), live_viewers: Number(live?.viewers ?? 0),
    gifts: Number(live?.gifts ?? 0), gift_coins: Number(live?.gift_coins ?? 0),
  }, recent_lives: recentLives });
}

async function getLiveHistory(request, env) {
  const user = await requireUser(request, env);
  // End a session that stopped on Cloudflare and backfill a missing history row.
  const missing = await all(env, `SELECT l.* FROM live_sessions l
    LEFT JOIN live_history h ON h.live_id = l.id
    WHERE l.owner_id = ? AND l.status = 'ended' AND h.id IS NULL
    ORDER BY l.created_at DESC LIMIT 100`, user.id);
  for (const session of missing) await ensureLiveHistory(env, session);
  const rows = await all(env, 'SELECT * FROM live_history WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100', user.id);
  return json({ history: rows.map((r) => ({ id: r.id, live_id: r.live_id, title: r.title, duration_seconds: r.duration_seconds, viewers_count: r.viewers_count, peak_viewers: r.peak_viewers, comments_count: r.comments_count, gifts_count: r.gifts_count, gifts_coins: r.gifts_coins, created_at: r.created_at, replay_url: r.replay_url })) });
}

async function deleteLiveHistory(request, env, params) {
  const user = await requireUser(request, env);
  const replay = await one(env, 'SELECT r.video_url FROM live_replays r JOIN live_sessions l ON l.id = r.live_id WHERE r.live_id = ? AND l.owner_id = ?', params.id, user.id);
  if (replay?.video_url) {
    const match = replay.video_url.match(/cloudflarestream\.com\/([a-f0-9]{32})\/manifest\//i);
    if (match?.[1]) {
      try {
        await streamApi(env, `/videos/${encodeURIComponent(match[1])}`, 'DELETE');
      } catch (error) {
        console.error('Could not delete live replay video from Cloudflare Stream', error?.code ?? error?.message);
      }
    }
  }
  await run(env, 'DELETE FROM live_replays WHERE live_id = ? AND owner_id = ?', params.id, user.id);
  await run(env, 'DELETE FROM live_history WHERE live_id = ? AND owner_id = ?', params.id, user.id);
  return json({ deleted: true });
}


const ADMIN_EMAIL = 'davidelvisaghamomwan@gmail.com';
const normalizedEmail = (value) => String(value ?? '').trim().toLowerCase();
async function requireAdmin(request, env) {
  const user = await requireUser(request, env);
  if (normalizedEmail(user.email) !== ADMIN_EMAIL) throw new HttpError(403, 'admin_required', 'Only the Esogram administrator can manage moderators');
  return user;
}
async function requireModerator(request, env) {
  const user = await requireUser(request, env);
  const email = normalizedEmail(user.email);
  const role = String(user.role ?? '').toLowerCase();
  if (email === ADMIN_EMAIL || role === 'admin' || role === 'moderator') return user;
  if (await one(env, 'SELECT id FROM platform_moderators WHERE email = ? LIMIT 1', email)) return user;
  throw new HttpError(403, 'moderator_required', 'Moderator access is restricted');
}
async function listPlatformModerators(request, env) {
  const admin = await requireAdmin(request, env);
  const rows = await all(env, `SELECT m.id,m.email,m.user_id,m.added_by,m.created_at,u.username,u.display_name
    FROM platform_moderators m LEFT JOIN users u ON lower(u.email)=lower(m.email)
    ORDER BY m.created_at DESC`);
  return json({ moderators: rows, is_admin: true, admin_email: admin.email });
}
async function addPlatformModerator(request, env) {
  const admin = await requireAdmin(request, env), body = await request.json().catch(() => ({}));
  const email = normalizedEmail(body.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new HttpError(400, 'invalid_email', 'Enter a valid email address');
  if (email === ADMIN_EMAIL) throw new HttpError(400, 'already_admin', 'The administrator already has full moderator access');
  const account = await one(env, 'SELECT id FROM users WHERE lower(email)=?', email);
  const id = crypto.randomUUID(), ts = now();
  await run(env, 'INSERT OR IGNORE INTO platform_moderators (id,email,user_id,added_by,created_at) VALUES (?,?,?,?,?)', id, email, account?.id ?? null, admin.id, ts);
  // A new moderator is verified at once: the badge is a staff power.
  if (account?.id) await run(env, 'UPDATE users SET is_verified = 1 WHERE id = ?', account.id);
  const row = await one(env, 'SELECT id,email,user_id,added_by,created_at FROM platform_moderators WHERE email=?', email);
  await run(env, 'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)', crypto.randomUUID(), admin.id, account?.id ?? null, 'moderator_added', email, ts);
  return json({ success: true, moderator: row, account_exists: Boolean(account) }, 201);
}
async function removePlatformModerator(request, env, params) {
  const admin = await requireAdmin(request, env);
  const row = await one(env, 'SELECT * FROM platform_moderators WHERE id=?', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'Moderator not found');
  await run(env, 'DELETE FROM platform_moderators WHERE id=?', row.id);
  // Losing moderator access removes the automatic tick.
  if (row.user_id) await run(env, 'UPDATE users SET is_verified = 0 WHERE id = ?', row.user_id);
  await run(env, 'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)', crypto.randomUUID(), admin.id, row.user_id, 'moderator_removed', row.email, now());
  return json({ success: true });
}
// Lightweight staff probe: any signed-in account gets 200 with its own access
// flags, so the app never logs a 403 while checking a normal user's rights.
async function moderationAccess(request, env) {
  const user = await requireUser(request, env);
  const email = normalizedEmail(user.email);
  const role = String(user.role ?? '').toLowerCase();
  const isAdmin = email === ADMIN_EMAIL || role === 'admin';
  let hasAccess = isAdmin || role === 'moderator';
  if (!hasAccess) {
    hasAccess = Boolean(await one(env, 'SELECT id FROM platform_moderators WHERE email = ? LIMIT 1', email));
  }
  return json({ has_access: hasAccess, is_admin: isAdmin });
}
async function moderationOverview(request, env) {
  const moderator = await requireModerator(request, env);
  const [open, reviewing, resolved, urgent, recent, aiPending, aiBlocked, commentPending, commentBlocked, commentHidden, commentReported, commentAppeals] = await Promise.all([
    one(env, "SELECT COUNT(*) AS count FROM platform_reports WHERE status='open'"),
    one(env, "SELECT COUNT(*) AS count FROM platform_reports WHERE status='reviewing'"),
    one(env, "SELECT COUNT(*) AS count FROM platform_reports WHERE status='resolved'"),
    one(env, "SELECT COUNT(*) AS count FROM platform_reports WHERE priority='high' AND status NOT IN ('resolved','dismissed')"),
    all(env, `SELECT r.id,r.content_type,r.reason,r.status,r.priority,r.created_at, p.username AS reporter_username,t.username AS target_username FROM platform_reports r LEFT JOIN users p ON p.id=r.reporter_id LEFT JOIN users t ON t.id=r.target_user_id ORDER BY r.created_at DESC LIMIT 8`),
    one(env, "SELECT COUNT(*) AS count FROM ai_moderation_items WHERE status='review'"),
    one(env, "SELECT COUNT(*) AS count FROM ai_moderation_items WHERE status='blocked'"),
    one(env, "SELECT COUNT(*) AS count FROM comments WHERE deleted_at IS NULL AND moderation_status='pending'").catch(() => ({ count: 0 })),
    one(env, "SELECT COUNT(*) AS count FROM comments WHERE deleted_at IS NULL AND moderation_status='blocked'").catch(() => ({ count: 0 })),
    one(env, "SELECT COUNT(*) AS count FROM comments WHERE deleted_at IS NULL AND moderation_status='hidden'").catch(() => ({ count: 0 })),
    one(env, "SELECT COUNT(DISTINCT c.id) AS count FROM comments c JOIN platform_reports r ON r.content_type='comment' AND r.content_id=c.id WHERE c.deleted_at IS NULL AND r.status IN ('open','reviewing')").catch(() => ({ count: 0 })),
    one(env, "SELECT COUNT(*) AS count FROM comment_restriction_appeals WHERE status='pending'").catch(() => ({ count: 0 })),
  ]);
  const email = normalizedEmail(moderator.email);
  const role = String(moderator.role ?? '').toLowerCase();
  return json({is_admin: email === ADMIN_EMAIL || role === 'admin',counts:{open:Number(open?.count??0),reviewing:Number(reviewing?.count??0),resolved:Number(resolved?.count??0),urgent:Number(urgent?.count??0),ai_pending:Number(aiPending?.count??0),ai_blocked:Number(aiBlocked?.count??0),comment_pending:Number(commentPending?.count??0),comment_blocked:Number(commentBlocked?.count??0),comment_hidden:Number(commentHidden?.count??0),comment_reported:Number(commentReported?.count??0),comment_appeals:Number(commentAppeals?.count??0)},recent_reports:recent});
}

function moderationAiReportRow(row) {
  const score = Number(row.score ?? 0);
  const category = String(row.category ?? 'content').replaceAll('_', ' ');
  return {
    id: row.id,
    source: 'ai',
    reporter_id: null,
    reporter_username: 'AI scan',
    target_user_id: row.user_id,
    target_username: row.target_username ?? null,
    target_email: row.target_email ?? null,
    target_created_at: row.target_created_at ?? null,
    content_type: row.content_type,
    content_id: row.content_id,
    reason: row.category,
    details: `AI flagged ${category} with ${Math.round(score * 100)}% confidence.`,
    status: row.status,
    priority: score >= 0.85 ? 'high' : 'normal',
    media_type: row.media_type,
    category: row.category,
    score,
    created_at: row.created_at,
    updated_at: row.reviewed_at || row.created_at,
  };
}

async function moderationReports(request, env) {
  await requireModerator(request, env);
  const status = new URL(request.url).searchParams.get('status') || 'all';
  if (status === 'ai_pending' || status === 'ai_blocked') {
    const itemStatus = status === 'ai_pending' ? 'review' : 'blocked';
    const rows = await all(env,
      `SELECT i.*, u.username AS target_username, u.email AS target_email, u.created_at AS target_created_at
         FROM ai_moderation_items i LEFT JOIN users u ON u.id=i.user_id
        WHERE i.status=? ORDER BY i.created_at DESC LIMIT 200`,
      itemStatus);
    return json({ reports: rows.map(moderationAiReportRow) });
  }
  let where = '';
  const params = [];
  if (status === 'urgent') {
    where = "WHERE r.priority='high' AND r.status NOT IN ('resolved','dismissed')";
  } else if (['open', 'reviewing', 'resolved', 'dismissed'].includes(status)) {
    where = 'WHERE r.status=?';
    params.push(status);
  }
  const sql = `SELECT r.*,p.username AS reporter_username,p.email AS reporter_email,t.username AS target_username,t.email AS target_email,t.created_at AS target_created_at FROM platform_reports r LEFT JOIN users p ON p.id=r.reporter_id LEFT JOIN users t ON t.id=r.target_user_id ${where} ORDER BY CASE WHEN r.priority='high' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 200`;
  const rows = await all(env, sql, ...params);
  return json({ reports: rows.map((row) => ({ ...row, source: 'report' })) });
}

async function moderationReportDetail(request, env, params) {
  await requireModerator(request, env);
  const id = String(params.id ?? '');
  let report = await one(env,
    `SELECT r.*, p.username AS reporter_username, p.email AS reporter_email,
            t.username AS target_username, t.email AS target_email, t.created_at AS target_created_at,
            m.username AS assigned_username
       FROM platform_reports r
       LEFT JOIN users p ON p.id=r.reporter_id
       LEFT JOIN users t ON t.id=r.target_user_id
       LEFT JOIN users m ON m.id=r.assigned_to
      WHERE r.id=?`,
    id);
  let source = 'report';
  let mediaKey = null;
  if (!report) {
    const ai = await one(env,
      `SELECT i.*, u.username AS target_username, u.email AS target_email, u.created_at AS target_created_at
         FROM ai_moderation_items i LEFT JOIN users u ON u.id=i.user_id WHERE i.id=?`,
      id);
    if (!ai) throw new HttpError(404, 'not_found', 'Report not found');
    report = { ...moderationAiReportRow(ai), assigned_to: ai.reviewed_by ?? null, resolution: ai.review_note ?? null, media_key: ai.media_key, preview_key: ai.preview_key };
    mediaKey = ai.preview_key || ai.media_key || null;
    source = 'ai';
  }
  let preview = {
    text: report.content_type === 'user'
      ? (report.target_username ? `Reported account @${report.target_username}` : 'Reported account')
      : (report.details || 'No content text is available for this report.'),
    media_url: null,
    available: false,
    deleted: false,
  };
  if (report.content_id) {
    const contentType = report.content_type;
    if (contentType === 'post' || contentType === 'reel') {
      const row = await one(env, 'SELECT * FROM posts WHERE id=?', report.content_id);
      if (row) {
        mediaKey = mediaKey || row.thumb_key || row.poster_key || row.image_key || null;
        preview = {
          text: row.caption || row.title || (row.deleted_at ? 'This post was removed.' : 'Post with no caption.'),
          media_url: !row.deleted_at ? mediaUrl(request, mediaKey, env) : null,
          available: !row.deleted_at,
          deleted: Boolean(row.deleted_at),
          media_type: row.media_type,
        };
      }
    } else if (contentType === 'comment') {
      const row = await one(env, 'SELECT * FROM comments WHERE id=?', report.content_id);
      if (row) preview = {
        text: row.body || 'Comment has no text.',
        media_url: null,
        available: !row.deleted_at,
        deleted: Boolean(row.deleted_at),
      };
    } else if (contentType === 'story') {
      const row = await one(env, 'SELECT * FROM stories WHERE id=?', report.content_id);
      if (row) {
        mediaKey = mediaKey || row.preview_key || row.poster_key || row.media_key || null;
        preview = {
          text: row.caption || 'Story media',
          media_url: mediaUrl(request, mediaKey, env),
          available: true,
          deleted: false,
          media_type: row.media_type,
        };
      }
    } else if (contentType === 'message') {
      const row = await one(env, 'SELECT * FROM messages WHERE id=?', report.content_id);
      if (row) {
        mediaKey = mediaKey || row.media_key || null;
        preview = {
          text: row.body || (mediaKey ? 'Message attachment' : 'Message has no text.'),
          media_url: mediaUrl(request, mediaKey, env),
          available: true,
          deleted: false,
        };
      }
    } else if (contentType === 'live') {
      const row = await one(env, 'SELECT * FROM live_sessions WHERE id=?', report.content_id);
      if (row) preview = {
        text: `Live broadcast: ${row.title || 'Untitled live'}`,
        media_url: null,
        available: row.status !== 'ended',
        deleted: false,
      };
    }
  }
  if (source === 'ai' && !preview.media_url && mediaKey) preview.media_url = mediaUrl(request, mediaKey, env);
  return json({ report: { ...report, source, content_preview: preview } });
}
async function notifyModeratorsOfReport(env, report) {
  try {
    const moderators = await all(env,
      `SELECT DISTINCT u.id FROM users u
        WHERE lower(u.email) = lower(?)
           OR lower(COALESCE(u.role, '')) IN ('admin', 'moderator')
           OR EXISTS (SELECT 1 FROM platform_moderators m WHERE m.user_id = u.id OR lower(m.email) = lower(u.email))
        LIMIT 50`,
      ADMIN_EMAIL);
    for (const moderator of moderators) {
      const tokens = await all(env,
        `SELECT pt.token FROM push_tokens pt WHERE pt.user_id = ?
          AND (pt.session_id IS NULL OR EXISTS (SELECT 1 FROM auth_sessions s WHERE s.id = pt.session_id
            AND s.revoked_at IS NULL AND datetime(s.last_active_at) > datetime('now','-90 days')))`,
        moderator.id);
      const list = tokens.map((row) => row.token).filter(Boolean);
      if (!list.length) continue;
      const body = report.priority === 'high'
        ? 'New urgent report needs moderator review.'
        : 'New report needs moderator review.';
      const data = {
        type: 'moderation', id: report.id, screen: 'activity',
        reportId: report.id, postId: report.content_id ?? '', target: 'moderation',
      };
      const expoTokens = list.filter(isExpoPushToken);
      const fcmTokens = list.filter((token) => !isExpoPushToken(token));
      if (expoTokens.length) void sendExpoPush(env, moderator.id, expoTokens, body, data).catch(() => {});
      if (fcmTokens.length) void sendFcmPush(env, moderator.id, fcmTokens, body, data).catch(() => {});
    }
  } catch {
    // Notifications must never make a report fail.
  }
}

async function createReportRecord(request, env, user, body) {
  const contentTypes = ['user', 'post', 'reel', 'comment', 'message', 'live', 'story', 'hashtag', 'audio'];
  const reasonAliases = { hate_speech: 'hate', threat: 'threats', false: 'false_info', bullying_harassment: 'bullying' };
  const rawReason = String(body.reason ?? '').toLowerCase();
  const reason = reasonAliases[rawReason] ?? rawReason;
  const reasons = ['spam', 'harassment', 'bullying', 'threats', 'hate', 'nudity', 'violence', 'scam', 'impersonation', 'self_harm', 'false_info', 'intellectual_property', 'other'];
  if (!contentTypes.includes(body.content_type) || !reasons.includes(reason)) {
    throw new HttpError(400, 'invalid_report', 'Invalid report type or reason');
  }
  const contentType = String(body.content_type);
  let contentId = body.content_id !== undefined && body.content_id !== null ? String(body.content_id) : null;
  let target = body.target_user_id ? String(body.target_user_id) : null;
  let commentRow = null;

  if (contentType === 'comment') {
    if (!contentId) throw new HttpError(400, 'invalid_report', 'Choose a comment to report');
    commentRow = await one(env,
      `SELECT c.id, c.user_id, c.post_id, c.deleted_at, COALESCE(c.moderation_status, 'visible') AS moderation_status,
              p.deleted_at AS post_deleted
         FROM comments c LEFT JOIN posts p ON p.id = c.post_id WHERE c.id = ?`, contentId);
    if (!commentRow || commentRow.deleted_at || commentRow.post_deleted || commentRow.moderation_status !== 'visible') {
      throw new HttpError(404, 'content_unavailable', 'This comment is no longer available');
    }
    await assertCanViewPost(env, commentRow.post_id, user.id).catch(() => {
      throw new HttpError(404, 'content_unavailable', 'This comment is no longer available');
    });
    if (commentRow.user_id === user.id) throw new HttpError(400, 'cannot_report_own', 'You cannot report your own comment.');
    target = commentRow.user_id;
    contentId = commentRow.id;
  }

  // Duplicate-report protection: one open report per reporter and item.
  const existing = await one(env,
    "SELECT id, status, created_at FROM platform_reports WHERE reporter_id = ? AND content_type = ? AND content_id IS ? AND status IN ('open','reviewing') LIMIT 1",
    user.id, contentType, contentId);
  if (existing) {
    return json({ report: { id: existing.id, status: existing.status, created_at: existing.created_at }, duplicate: true }, 200);
  }
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const recent = await one(env, 'SELECT COUNT(*) AS count FROM platform_reports WHERE reporter_id = ? AND created_at > ?', user.id, dayAgo);
  if (Number(recent?.count ?? 0) >= COMMENT_REPORT_MAX_PER_DAY) {
    throw new HttpError(429, 'report_rate_limited', 'You have sent too many reports today. Try again later.');
  }

  // Fill in the reported account from the content itself so every report is
  // useful in User investigations, even when the client only knows a username
  // or a post, comment, story, message or live ID.
  if (!target && contentId) {
    if (contentType === 'user') {
      const account = await one(env, 'SELECT id FROM users WHERE id = ? OR lower(username) = lower(?) LIMIT 1', contentId, contentId);
      if (account) {
        target = account.id;
        contentId = account.id;
      }
    } else if (contentType === 'post' || contentType === 'reel') {
      const post = await one(env, 'SELECT user_id FROM posts WHERE id = ?', contentId);
      if (post?.user_id) target = post.user_id;
    } else if (contentType === 'story') {
      const story = await one(env, `SELECT s.id, s.user_id FROM stories s JOIN users u ON u.id = s.user_id
        WHERE s.id = ? OR lower(u.username) = lower(?) ORDER BY s.created_at DESC LIMIT 1`, contentId, contentId);
      if (story) {
        target = story.user_id;
        contentId = story.id;
      }
    } else if (contentType === 'message') {
      const message = await one(env, 'SELECT sender_id FROM messages WHERE id = ?', contentId)
        || await one(env, 'SELECT sender_id FROM voice_messages WHERE id = ?', contentId);
      if (message?.sender_id) target = message.sender_id;
    } else if (contentType === 'live') {
      const live = await one(env, 'SELECT owner_id FROM live_sessions WHERE id = ?', contentId);
      if (live?.owner_id) target = live.owner_id;
    }
  }
  if (target && !(await one(env, 'SELECT id FROM users WHERE id = ?', target))) {
    throw new HttpError(404, 'target_not_found', 'Reported user not found');
  }
  const id = crypto.randomUUID(), timestamp = now();
  const priority = body.priority === 'high' || ['violence', 'self_harm', 'hate', 'harassment', 'bullying', 'threats'].includes(reason) ? 'high' : 'normal';
  const insert = await run(env,
    `INSERT INTO platform_reports (id,reporter_id,target_user_id,content_type,content_id,reason,details,status,priority,created_at,updated_at)
     SELECT ?,?,?,?,?,?,?,'open',?,?,?
      WHERE NOT EXISTS (SELECT 1 FROM platform_reports WHERE reporter_id = ? AND content_type = ? AND content_id IS ? AND status IN ('open','reviewing'))`,
    id, user.id, target, contentType, contentId, reason,
    String(body.details ?? '').slice(0, 3000), priority, timestamp, timestamp,
    user.id, contentType, contentId);
  if (!Number(insert?.meta?.changes ?? 0)) {
    const raced = await one(env,
      "SELECT id, status, created_at FROM platform_reports WHERE reporter_id = ? AND content_type = ? AND content_id IS ? AND status IN ('open','reviewing') LIMIT 1",
      user.id, contentType, contentId);
    if (raced) return json({ report: { id: raced.id, status: raced.status, created_at: raced.created_at }, duplicate: true }, 200);
  }
  void notifyModeratorsOfReport(env, { id, priority, content_type: contentType, content_id: contentId, reason });
  return json({ report: { id, status: 'open', created_at: timestamp } }, 201);
}

async function createPlatformReport(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  return createReportRecord(request, env, user, body);
}

async function reportCommentEndpoint(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  return createReportRecord(request, env, user, {
    ...body,
    content_type: 'comment',
    content_id: params.id,
  });
}

async function updatePlatformReport(request,env,params){
  const mod=await requireModerator(request,env),b=await request.json().catch(()=>({})),r=await one(env,'SELECT * FROM platform_reports WHERE id=?',params.id);
  if(!r) throw new HttpError(404,'not_found','Report not found');
  const status=String(b.status??'');
  if(!['open','reviewing','resolved','dismissed'].includes(status)) throw new HttpError(400,'invalid_status','Invalid report status');
  const ts=now(),reason=String(b.resolution??'').slice(0,2000);
  await run(env,'UPDATE platform_reports SET status=?,assigned_to=?,resolution=?,updated_at=? WHERE id=?',status,mod.id,reason,r.updated_at?ts:ts,r.id);
  await run(env,'INSERT INTO moderation_audit (id,moderator_id,target_user_id,report_id,action,reason,created_at) VALUES (?,?,?,?,?,?,?)',crypto.randomUUID(),mod.id,r.target_user_id,r.id,'report_'+status,reason,ts);
  return json({success:true,status});
}
async function moderationUsers(request,env){
  await requireModerator(request,env); const q=new URL(request.url).searchParams.get('q')?.trim()||'';
  const users=await all(env,`SELECT u.id,u.username,u.email,u.display_name,u.location,u.created_at,
    (SELECT COUNT(*) FROM platform_reports r WHERE r.target_user_id=u.id) AS report_count,
    (SELECT COUNT(*) FROM comment_moderation_events e WHERE e.user_id=u.id AND e.action IN ('warned','held','blocked','restricted')) AS comment_violation_count,
    (SELECT e.action FROM moderation_enforcements e WHERE e.user_id=u.id AND e.action IN ('warning','restrict','suspend','ban','restore') ORDER BY e.created_at DESC LIMIT 1) AS latest_enforcement,
    (SELECT e.reason FROM moderation_enforcements e WHERE e.user_id=u.id AND e.action IN ('warning','restrict','suspend','ban','restore') ORDER BY e.created_at DESC LIMIT 1) AS enforcement_reason,
    (SELECT e.expires_at FROM moderation_enforcements e WHERE e.user_id=u.id AND e.action IN ('warning','restrict','suspend','ban','restore') ORDER BY e.created_at DESC LIMIT 1) AS enforcement_expires_at
    FROM users u ${q?'WHERE lower(u.username) LIKE ? OR lower(u.email) LIKE ? OR u.id=?':''}
    ORDER BY report_count DESC,u.created_at DESC LIMIT 100`,...(q?[`%${q.toLowerCase()}%`,`%${q.toLowerCase()}%`,q]:[]));
  return json({users});
}
async function moderationAudit(request,env){
  await requireModerator(request,env);
  return json({entries:await all(env,`SELECT a.*,m.username AS moderator_username,t.username AS target_username FROM moderation_audit a JOIN users m ON m.id=a.moderator_id LEFT JOIN users t ON t.id=a.target_user_id ORDER BY a.created_at DESC LIMIT 200`)});
}
async function enforceUser(request,env,params){
  const mod=await requireModerator(request,env),b=await request.json().catch(()=>({})),action=String(b.action??''),reason=String(b.reason??'').trim();
  if(!['warning','restrict','suspend','ban','restore'].includes(action)||reason.length<5||reason.length>2000) throw new HttpError(400,'invalid_enforcement','Choose an action and provide a reason of 5–2000 characters');
  const target=await one(env,'SELECT id FROM users WHERE id=?',params.id); if(!target||target.id===mod.id) throw new HttpError(404,'not_found','Target account not found');
  let expiresAt = null;
  if (action === 'suspend' && b.expires_at != null && b.expires_at !== '') {
    const parsed = Date.parse(String(b.expires_at));
    if (!Number.isFinite(parsed) || parsed <= Date.now()) throw new HttpError(400,'invalid_expiry','Suspension expiry must be a future date');
    expiresAt = new Date(parsed).toISOString();
  }
  if (action === 'restrict') {
    if (b.expires_at != null && b.expires_at !== '') {
      const parsed = Date.parse(String(b.expires_at));
      if (!Number.isFinite(parsed) || parsed <= Date.now()) throw new HttpError(400,'invalid_expiry','Restriction expiry must be a future date');
      expiresAt = new Date(parsed).toISOString();
    } else {
      // Temporary by default: a comment restriction lasts 24 hours unless the
      // moderator specifies another future expiry (max 30 days via duration_hours).
      const requestedHours = Number(b.duration_hours ?? b.durationHours ?? 24);
      const hours = Number.isFinite(requestedHours) && requestedHours > 0 ? Math.min(requestedHours, 24 * 30) : 24;
      expiresAt = new Date(Date.now() + hours * 3_600_000).toISOString();
    }
  }
  const ts=now(); await run(env,'INSERT INTO moderation_enforcements (id,user_id,moderator_id,action,reason,expires_at,status,created_at) VALUES (?,?,?,?,?,?,?,?)',crypto.randomUUID(),target.id,mod.id,action,reason,expiresAt,action==='restore'?'revoked':'active',ts);
  if (action === 'restore') {
    await run(env, "UPDATE moderation_enforcements SET status='revoked' WHERE user_id=? AND action='restrict' AND status='active'", target.id).catch(() => {});
  }
  await run(env,'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)',crypto.randomUUID(),mod.id,target.id,action,reason,ts);
  return json({success:true,action,expires_at:expiresAt},201);
}

/* Comment moderation dashboard and appeals -------------------------------- */

async function moderationComments(request, env) {
  await requireModerator(request, env);
  const url = new URL(request.url);
  const status = String(url.searchParams.get('status') ?? 'all').toLowerCase();
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 100) || 100));
  let where = 'c.deleted_at IS NULL';
  if (status === 'pending') where += " AND c.moderation_status = 'pending'";
  else if (status === 'blocked') where += " AND c.moderation_status = 'blocked'";
  else if (status === 'hidden') where += " AND c.moderation_status = 'hidden'";
  else if (status === 'reported') where += " AND EXISTS(SELECT 1 FROM platform_reports r WHERE r.content_type='comment' AND r.content_id=c.id AND r.status IN ('open','reviewing'))";
  else if (status === 'visible') where += " AND COALESCE(c.moderation_status,'visible') = 'visible'";
  else if (status === 'all') where += " AND (COALESCE(c.moderation_status,'visible') != 'visible' OR EXISTS(SELECT 1 FROM platform_reports r WHERE r.content_type='comment' AND r.content_id=c.id AND r.status IN ('open','reviewing')))";
  else throw new HttpError(400, 'invalid_status', 'Invalid moderation queue filter');

  const rows = await all(env,
    `SELECT c.id, c.post_id, c.user_id, c.body, c.parent_id, c.created_at, c.deleted_at,
            COALESCE(c.moderation_status, 'visible') AS moderation_status,
            c.moderation_category, c.moderation_severity, c.moderation_confidence,
            c.moderation_provider, c.moderation_reason, c.moderation_updated_at,
            COALESCE(u.username, 'unknown') AS author_username, u.email AS author_email,
            u.display_name AS author_display_name, p.user_id AS post_owner_id,
            (SELECT COUNT(*) FROM platform_reports r WHERE r.content_type='comment' AND r.content_id=c.id AND r.status IN ('open','reviewing')) AS open_report_count,
            (SELECT GROUP_CONCAT(DISTINCT r.reason) FROM platform_reports r WHERE r.content_type='comment' AND r.content_id=c.id AND r.status IN ('open','reviewing')) AS report_reasons
       FROM comments c
       LEFT JOIN users u ON u.id = c.user_id
       LEFT JOIN posts p ON p.id = c.post_id
      WHERE ${where}
      ORDER BY CASE c.moderation_severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, c.created_at DESC
      LIMIT ?`,
    limit);
  const [pending, blocked, hidden, reported, appeals] = await Promise.all([
    one(env, "SELECT COUNT(*) AS count FROM comments WHERE deleted_at IS NULL AND moderation_status='pending'"),
    one(env, "SELECT COUNT(*) AS count FROM comments WHERE deleted_at IS NULL AND moderation_status='blocked'"),
    one(env, "SELECT COUNT(*) AS count FROM comments WHERE deleted_at IS NULL AND moderation_status='hidden'"),
    one(env, "SELECT COUNT(DISTINCT c.id) AS count FROM comments c JOIN platform_reports r ON r.content_type='comment' AND r.content_id=c.id WHERE c.deleted_at IS NULL AND r.status IN ('open','reviewing')"),
    one(env, "SELECT COUNT(*) AS count FROM comment_restriction_appeals WHERE status='pending'"),
  ]);
  return json({
    comments: rows.map((row) => ({
      ...row,
      category_label: moderationCategoryLabel(row.moderation_category),
      report_reasons: row.report_reasons ? String(row.report_reasons).split(',').filter(Boolean) : [],
    })),
    counts: {
      pending: Number(pending?.count ?? 0),
      blocked: Number(blocked?.count ?? 0),
      hidden: Number(hidden?.count ?? 0),
      reported: Number(reported?.count ?? 0),
      appeals: Number(appeals?.count ?? 0),
    },
  });
}

async function moderationCommentAction(request, env, params) {
  const moderator = await requireModerator(request, env);
  const body = await request.json().catch(() => ({}));
  const action = String(body.action ?? '').toLowerCase();
  if (!['approve', 'restore', 'remove'].includes(action)) {
    throw new HttpError(400, 'invalid_action', 'Choose approve, restore or remove');
  }
  const noteRaw = String(body.note ?? body.reason ?? '').trim().slice(0, 1000);
  const note = noteRaw || `Moderator ${action} comment`;
  const comment = await one(env, 'SELECT * FROM comments WHERE id = ?', params.id);
  if (!comment) throw new HttpError(404, 'not_found', 'No such comment');
  const ts = now();
  if (action === 'remove') {
    const result = await run(env,
      "UPDATE comments SET deleted_at = ?, moderation_status = 'removed', moderation_updated_at = ? WHERE id = ? AND deleted_at IS NULL",
      ts, ts, comment.id);
    if (!Number(result?.meta?.changes ?? 0)) throw new HttpError(409, 'already_moderated', 'This comment was already removed');
    await run(env, 'DELETE FROM comment_pins WHERE comment_id = ?', comment.id).catch(() => {});
    await run(env,
      'INSERT INTO moderation_audit (id, moderator_id, target_user_id, action, reason, created_at) VALUES (?,?,?,?,?,?)',
      crypto.randomUUID(), moderator.id, comment.user_id, 'comment_removed', note, ts);
    await recordCommentEvent(env, {
      commentId: comment.id, userId: comment.user_id, postId: comment.post_id, action: 'removed',
      category: comment.moderation_category, severity: comment.moderation_severity,
      explanation: note, reviewerId: moderator.id, reviewNote: note, createdAt: ts, detected: true, confirmed: true,
    });
    return json({ success: true, action: 'remove', id: comment.id });
  }
  if (comment.deleted_at) throw new HttpError(409, 'already_removed', 'This comment was removed; it cannot be approved.');
  const current = String(comment.moderation_status ?? 'visible');
  if (current === 'visible') throw new HttpError(409, 'already_moderated', 'This comment is already visible');
  const result = await run(env,
    "UPDATE comments SET moderation_status = 'visible', moderation_updated_at = ? WHERE id = ? AND deleted_at IS NULL AND moderation_status = ?",
    ts, comment.id, current);
  if (!Number(result?.meta?.changes ?? 0)) throw new HttpError(409, 'already_moderated', 'This comment was already reviewed');
  const auditAction = action === 'restore' ? 'comment_restored' : 'comment_approved';
  const eventAction = action === 'restore' ? 'restored' : 'approved';
  await run(env,
    'INSERT INTO moderation_audit (id, moderator_id, target_user_id, action, reason, created_at) VALUES (?,?,?,?,?,?)',
    crypto.randomUUID(), moderator.id, comment.user_id, auditAction, note, ts);
  await recordCommentEvent(env, {
    commentId: comment.id, userId: comment.user_id, postId: comment.post_id, action: eventAction,
    category: comment.moderation_category, severity: comment.moderation_severity,
    explanation: note, reviewerId: moderator.id, reviewNote: note, createdAt: ts, detected: true, confirmed: false,
  });
  return json({ success: true, action, id: comment.id });
}

async function moderationUserCommentHistory(request, env, params) {
  await requireModerator(request, env);
  const user = await one(env, 'SELECT id, username, display_name, email, created_at FROM users WHERE id = ?', params.id);
  if (!user) throw new HttpError(404, 'not_found', 'Account not found');
  const [events, enforcements, appeals, comments, reports] = await Promise.all([
    all(env, `SELECT e.*, c.body AS comment_body FROM comment_moderation_events e LEFT JOIN comments c ON c.id = e.comment_id WHERE e.user_id = ? ORDER BY e.created_at DESC LIMIT 100`, user.id),
    all(env, 'SELECT * FROM moderation_enforcements WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', user.id),
    all(env, `SELECT a.*, e.reason AS enforcement_reason, e.expires_at AS enforcement_expires_at, e.status AS enforcement_status
                FROM comment_restriction_appeals a LEFT JOIN moderation_enforcements e ON e.id = a.enforcement_id
               WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 50`, user.id),
    all(env, 'SELECT id, post_id, body, created_at, deleted_at, moderation_status, moderation_category, moderation_severity FROM comments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', user.id),
    all(env, `SELECT r.id, r.reason, r.status, r.priority, r.content_type, r.content_id, r.created_at,
                     p.username AS reporter_username
                FROM platform_reports r LEFT JOIN users p ON p.id = r.reporter_id
               WHERE r.target_user_id = ? ORDER BY r.created_at DESC LIMIT 50`, user.id),
  ]);
  return json({
    user,
    events: events.map((event) => ({
      ...event,
      signals: (() => { try { return JSON.parse(event.signals_json || '[]'); } catch { return []; } })(),
    })),
    enforcements,
    appeals,
    comments,
    reports,
  });
}

async function moderationCommentAppeals(request, env) {
  await requireModerator(request, env);
  const status = String(new URL(request.url).searchParams.get('status') ?? 'pending').toLowerCase();
  if (!['pending', 'approved', 'rejected', 'all'].includes(status)) {
    throw new HttpError(400, 'invalid_status', 'Invalid appeal filter');
  }
  const where = status === 'all' ? '' : 'WHERE a.status = ?';
  const params = status === 'all' ? [] : [status];
  const appeals = await all(env,
    `SELECT a.*, u.username, u.email, e.action AS enforcement_action, e.reason AS enforcement_reason,
            e.expires_at AS enforcement_expires_at, e.status AS enforcement_status, e.created_at AS enforcement_created_at
       FROM comment_restriction_appeals a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN moderation_enforcements e ON e.id = a.enforcement_id
       ${where}
      ORDER BY a.created_at DESC LIMIT 200`,
    ...params);
  return json({ appeals });
}

async function decideCommentAppeal(request, env, params) {
  const moderator = await requireModerator(request, env);
  const body = await request.json().catch(() => ({}));
  const decision = String(body.decision ?? body.status ?? '').toLowerCase();
  const approve = ['approve', 'approved', 'accept', 'grant'].includes(decision);
  const reject = ['reject', 'rejected', 'deny', 'decline'].includes(decision);
  if (!approve && !reject) throw new HttpError(400, 'invalid_decision', 'Choose approve or reject');
  const appeal = await one(env, 'SELECT * FROM comment_restriction_appeals WHERE id = ?', params.id);
  if (!appeal) throw new HttpError(404, 'not_found', 'Appeal not found');
  if (appeal.status !== 'pending') throw new HttpError(409, 'already_reviewed', 'This appeal was already reviewed');
  const note = String(body.note ?? body.review_note ?? '').trim().slice(0, 1000);
  const ts = now();
  const status = approve ? 'approved' : 'rejected';
  const result = await run(env,
    "UPDATE comment_restriction_appeals SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ? WHERE id = ? AND status = 'pending'",
    status, moderator.id, ts, note || null, ts, appeal.id);
  if (!Number(result?.meta?.changes ?? 0)) throw new HttpError(409, 'already_reviewed', 'This appeal was already reviewed');
  if (approve) {
    await run(env,
      "UPDATE moderation_enforcements SET status = 'revoked', expires_at = ? WHERE id = ? AND status = 'active'",
      ts, appeal.enforcement_id).catch(() => {});
  }
  await run(env,
    'INSERT INTO moderation_audit (id, moderator_id, target_user_id, action, reason, created_at) VALUES (?,?,?,?,?,?)',
    crypto.randomUUID(), moderator.id, appeal.user_id, `comment_restriction_appeal_${status}`,
    note || `Comment restriction appeal ${status}`, ts);
  await recordCommentEvent(env, {
    userId: appeal.user_id, action: approve ? 'appeal_approved' : 'appeal_rejected', category: 'appeal',
    explanation: note || `Comment restriction appeal ${status}`, reviewerId: moderator.id,
    reviewNote: note, createdAt: ts, detected: true, confirmed: !approve,
  });
  return json({ success: true, status });
}

async function myCommentRestriction(request, env) {
  const user = await requireUser(request, env);
  const restriction = await activeCommentRestriction(env, user.id);
  const appeal = await one(env,
    `SELECT id, status, reason, created_at, reviewed_at, review_note
       FROM comment_restriction_appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`, user.id);
  return json({
    restricted: Boolean(restriction),
    restriction: restriction ? {
      id: restriction.id, reason: restriction.reason,
      expires_at: restriction.expires_at, created_at: restriction.created_at,
    } : null,
    appeal: appeal ?? null,
  });
}

async function submitCommentRestrictionAppeal(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const reason = String(body.reason ?? '').trim();
  if (reason.length < 10 || reason.length > 1000) {
    throw new HttpError(400, 'invalid_appeal', 'Explain why you are appealing in 10–1000 characters.');
  }
  const restriction = await activeCommentRestriction(env, user.id);
  if (!restriction) throw new HttpError(400, 'no_active_restriction', 'There is no active comment restriction to appeal.');
  const existing = await one(env, 'SELECT id FROM comment_restriction_appeals WHERE enforcement_id = ?', restriction.id);
  if (existing) throw new HttpError(409, 'appeal_exists', 'You already appealed this restriction.');
  const id = crypto.randomUUID();
  const ts = now();
  const result = await run(env,
    `INSERT INTO comment_restriction_appeals (id, user_id, enforcement_id, reason, status, created_at, updated_at)
     SELECT ?,?,?,?,'pending',?,?
      WHERE NOT EXISTS (SELECT 1 FROM comment_restriction_appeals WHERE enforcement_id = ?)`,
    id, user.id, restriction.id, reason, ts, ts, restriction.id);
  if (!Number(result?.meta?.changes ?? 0)) throw new HttpError(409, 'appeal_exists', 'You already appealed this restriction.');
  await recordCommentEvent(env, {
    userId: user.id, action: 'appeal_submitted', category: 'appeal',
    explanation: 'User submitted a comment restriction appeal', createdAt: ts, detected: true, confirmed: false,
  });
  return json({ appeal: { id, status: 'pending', created_at: ts } }, 201);
}

/* Account disablement and appeals ----------------------------------------- */
async function requireIdentityUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'unauthorized', 'Sign in first');
  return user;
}

/** Require a recently authenticated Firebase session for account removal. */
async function requireRecentAccountAuth(request, env) {
  const claims = await requireClaims(request, env);
  const authenticatedAt = claims.auth_time;
  const currentTime = Math.floor(Date.now() / 1000);
  if (typeof authenticatedAt !== 'number' || !Number.isFinite(authenticatedAt) ||
      authenticatedAt > currentTime + 60 || currentTime - authenticatedAt > 300) {
    throw new HttpError(403, 'recent_login_required', 'Please verify your sign-in again.');
  }
}
async function activeAccountEnforcement(env, userId) {
  const row = await one(env, `SELECT id, action, reason, expires_at, status, created_at
    FROM moderation_enforcements
    WHERE user_id = ? AND action IN ('suspend','ban','restore')
    ORDER BY created_at DESC LIMIT 1`, userId);
  if (!row || row.action === 'restore' || row.status !== 'active') return null;
  if (row.action === 'suspend' && row.expires_at && Date.parse(row.expires_at) <= Date.now()) return null;
  return row;
}
/* -------------------------------------------------------------------------- */
/* Self-service account lifecycle                                             */
/* -------------------------------------------------------------------------- */

const DELETION_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

function addDays(iso, days) {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time + days * DAY_MS).toISOString() : null;
}

function lifecycleStatusOf(user) {
  if (user.deletion_requested_at) return 'pending_deletion';
  if (user.deactivated_at) return 'deactivated';
  return 'active';
}

/** The camelCase row the app's deleted/deactivated screens read. */
function lifecyclePayload(request, user, download) {
  const status = lifecycleStatusOf(user);
  const changedAt = user.deletion_requested_at ?? user.deactivated_at ?? null;
  return {
    status,
    accountStatus: status,
    username: user.username,
    name: user.display_name ?? user.username,
    email: user.email ?? null,
    avatar: mediaUrl(request, user.avatar_key),
    reason: user.deletion_reason ?? null,
    deactivatedAt: user.deactivated_at ?? null,
    deletedAt: user.deletion_requested_at ?? null,
    deleteAt: user.deletion_requested_at ? addDays(user.deletion_requested_at, DELETION_WINDOW_DAYS) : null,
    updatedAt: changedAt,
    downloadRequestedAt: download?.created_at ?? null,
    downloadExpiresAt: download ? addDays(download.created_at, 7) : null,
    downloadEmail: download?.email ?? null,
    downloadUrl: null,
  };
}

async function latestDataRequest(env, userId) {
  return one(
    env,
    'SELECT email, created_at FROM account_data_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
    userId
  );
}

/** Deletes every row that belongs to an account whose 30 days have passed. */
async function purgeAccount(env, userId) {
  // Free the files as well as the rows: photos, videos, posters, stories,
  // message attachments and the avatar. A deleted account keeps no media.
  const mediaKeys = [];
  const collect = async (sql) => {
    const rows = await all(env, sql, userId).catch(() => []);
    for (const row of rows) {
      for (const key of Object.values(row)) {
        if (typeof key === 'string' && key.length > 0) mediaKeys.push(key);
      }
    }
  };
  await collect('SELECT image_key, poster_key, thumb_key, preview_key, original_key FROM posts WHERE user_id = ?');
  await collect('SELECT media_key FROM stories WHERE user_id = ?');
  await collect('SELECT media_key FROM messages WHERE sender_id = ?');
  await collect('SELECT avatar_key FROM users WHERE id = ?');
  await collect("SELECT front_key, back_key, evidence_key FROM account_appeals WHERE user_id = ?");
  const keys = [...new Set(mediaKeys)];
  // R2 accepts bounded delete batches. Do not swallow failures: the scheduled
  // deletion worker must retry instead of removing the D1 identity while media
  // remains in storage.
  for (let offset = 0; offset < keys.length; offset += 1000) {
    await env.FILES.delete(keys.slice(offset, offset + 1000));
  }

  const ownedPosts = 'SELECT id FROM posts WHERE user_id = ?';
  await run(env, `DELETE FROM likes WHERE post_id IN (${ownedPosts})`, userId).catch(() => {});
  await run(env, `DELETE FROM comments WHERE post_id IN (${ownedPosts})`, userId).catch(() => {});
  await run(env, `DELETE FROM saves WHERE post_id IN (${ownedPosts})`, userId).catch(() => {});
  const statements = [
    ['DELETE FROM likes WHERE user_id = ?', userId],
    ['DELETE FROM comments WHERE user_id = ?', userId],
    ['DELETE FROM saves WHERE user_id = ?', userId],
    ['DELETE FROM story_views WHERE viewer_id = ?', userId],
    ['DELETE FROM story_highlight_items WHERE highlight_id IN (SELECT id FROM story_highlights WHERE user_id = ?)', userId],
    ['DELETE FROM story_highlights WHERE user_id = ?', userId],
    ['DELETE FROM story_archive WHERE user_id = ?', userId],
    ['DELETE FROM stories WHERE user_id = ?', userId],
    ['DELETE FROM reel_intelligence WHERE post_id IN (SELECT id FROM posts WHERE user_id = ?)', userId],
    ['DELETE FROM posts WHERE user_id = ?', userId],
    ['DELETE FROM follows WHERE follower_id = ? OR following_id = ?', userId, userId],
    ['DELETE FROM notifications WHERE user_id = ? OR actor_id = ?', userId, userId],
    ['DELETE FROM message_reads WHERE user_id = ? OR message_id IN (SELECT id FROM messages WHERE sender_id = ?)', userId, userId],
    ['DELETE FROM messages WHERE sender_id = ?', userId],
    ['DELETE FROM thread_members WHERE user_id = ?', userId],
    ['DELETE FROM push_tokens WHERE user_id = ?', userId],
    ['DELETE FROM user_settings WHERE user_id = ?', userId],
    ['DELETE FROM user_two_factor WHERE user_id = ?', userId],
    ['DELETE FROM two_factor_devices WHERE user_id = ?', userId],
    ['DELETE FROM user_translation_settings WHERE user_id = ?', userId],
    ['DELETE FROM account_data_requests WHERE user_id = ?', userId],
    ['DELETE FROM content_rank_stats WHERE post_id IN (SELECT id FROM posts WHERE user_id = ?)', userId],
  ];
  for (const [sql, ...bind] of statements) await run(env, sql, ...bind).catch(() => {});
  // Private ranking signals, learned topics, blocks, onboarding interests and
  // locale must be removed with the account.
  await deleteRankingUserData(env, userId).catch((error) => console.error('account ranking delete failed', error));
  await run(env, 'DELETE FROM users WHERE id = ?', userId);
}

/** A deactivated or scheduled account is hidden from other people. */
function hiddenAccountClause(alias) {
  return `(${alias}.deactivated_at IS NULL AND ${alias}.deletion_requested_at IS NULL)`;
}

async function deactivateMyAccount(request, env) {
  await requireRecentAccountAuth(request, env);
  const user = await requireIdentityUser(request, env);
  const body = await request.json().catch(() => ({}));
  if (body.username && String(body.username).trim().toLowerCase() !== String(user.username).toLowerCase()) {
    throw new HttpError(409, 'account_mismatch', 'The signed-in account changed. Please try again.');
  }
  if (user.deletion_requested_at) {
    throw new HttpError(409, 'deletion_pending', 'This account is already scheduled for deletion');
  }
  await run(
    env,
    'UPDATE users SET deactivated_at = COALESCE(deactivated_at, ?), deletion_reason = ? WHERE id = ?',
    now(),
    String(body.reason ?? '').slice(0, 200) || null,
    user.id
  );
  const fresh = await one(env, 'SELECT * FROM users WHERE id = ?', user.id);
  return json({ info: lifecyclePayload(request, fresh, null), account: lifecyclePayload(request, fresh, null) });
}

async function deleteMyAccount(request, env) {
  await requireRecentAccountAuth(request, env);
  const user = await requireIdentityUser(request, env);
  const body = await request.json().catch(() => ({}));
  if (body.username && String(body.username).trim().toLowerCase() !== String(user.username).toLowerCase()) {
    throw new HttpError(409, 'account_mismatch', 'The signed-in account changed. Please try again.');
  }
  const confirmation = String(body.confirmation ?? body.typedConfirmation ?? '').trim();
  if (!confirmation) throw new HttpError(400, 'confirmation_required', 'Confirm the deletion to continue');
  await run(
    env,
    'UPDATE users SET deletion_requested_at = COALESCE(deletion_requested_at, ?), deletion_reason = ? WHERE id = ?',
    now(),
    String(body.reason ?? '').slice(0, 200) || null,
    user.id
  );
  const fresh = await one(env, 'SELECT * FROM users WHERE id = ?', user.id);
  const payload = lifecyclePayload(request, fresh, null);
  return json({ info: payload, account: payload });
}

async function reactivateMyAccount(request, env) {
  const user = await requireIdentityUser(request, env);
  if (
    user.deletion_requested_at &&
    Date.parse(user.deletion_requested_at) + DELETION_WINDOW_DAYS * DAY_MS <= Date.now()
  ) {
    await purgeAccount(env, user.id);
    throw new HttpError(410, 'account_deleted', 'This account was permanently deleted');
  }
  await run(
    env,
    'UPDATE users SET deactivated_at = NULL, deletion_requested_at = NULL, deletion_reason = NULL WHERE id = ?',
    user.id
  );
  return json({ restored: true, status: 'active', accountStatus: 'active' });
}

async function requestAccountDataDownload(request, env) {
  const user = await requireIdentityUser(request, env);
  const body = await request.json().catch(() => ({}));
  const email = String(body.email ?? user.email ?? '').trim();
  if (!email) throw new HttpError(400, 'email_required', 'Add an email address first');
  const at = now();
  const expiresAt = addDays(at, 7);
  const requestId = `dl_${crypto.randomUUID()}`;
  let archiveKey = null;
  let archiveUrl = null;
  let status = 'queued';
  let ready = false;

  // Build and store a JSON export in R2 when the bucket binding is available.
  if (env.FILES?.put) {
    try {
      const [profile, posts, comments, likes, saves, following, followers] = await Promise.all([
        one(env, 'SELECT id, username, display_name, email, bio, website, is_private, is_verified, created_at FROM users WHERE id = ?', user.id),
        all(env, 'SELECT id, media_type, caption, tags, audience, created_at FROM posts WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 500', user.id),
        all(env, 'SELECT id, post_id, body, parent_id, created_at FROM comments WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 500', user.id),
        all(env, 'SELECT post_id, created_at FROM likes WHERE user_id = ? ORDER BY created_at DESC LIMIT 500', user.id),
        all(env, 'SELECT post_id, created_at FROM saves WHERE user_id = ? ORDER BY created_at DESC LIMIT 500', user.id),
        all(env, 'SELECT following_id, created_at FROM follows WHERE follower_id = ? ORDER BY created_at DESC LIMIT 500', user.id),
        all(env, 'SELECT follower_id, created_at FROM follows WHERE following_id = ? ORDER BY created_at DESC LIMIT 500', user.id),
      ]);
      const archive = JSON.stringify({
        exported_at: at,
        expires_at: expiresAt,
        profile,
        posts,
        comments,
        likes,
        saves,
        following,
        followers,
      }, null, 2);
      archiveKey = `exports/${user.id}/${requestId}.json`;
      await env.FILES.put(archiveKey, archive, {
        httpMetadata: { contentType: 'application/json; charset=utf-8' },
      });
      archiveUrl = mediaUrl(request, archiveKey, env);
      status = 'ready';
      ready = true;
    } catch {
      archiveKey = null;
      archiveUrl = null;
    }
  }

  await run(
    env,
    'INSERT INTO account_data_requests (id, user_id, email, status, created_at) VALUES (?,?,?,?,?)',
    requestId,
    user.id,
    email,
    status,
    at
  );

  // Send confirmation email via Resend in the background when configured.
  const subject = 'Your Esogram data export request';
  const textLines = [
    `Hi ${user.display_name || user.username || 'there'},`,
    '',
    ready && archiveUrl
      ? `Your Esogram data archive is ready and will expire in 7 days (${expiresAt}).`
      : `Your Esogram data archive request has been queued and will expire in 7 days (${expiresAt}).`,
    ...(ready && archiveUrl ? ['', `Download link: ${archiveUrl}`] : []),
    '',
    'If you did not request this, you can safely ignore this email.',
  ];
  const text = textLines.join('\n');
  const html = textLines.map((line) =>
    line.startsWith('Download link: ')
      ? `<p>Download link: <a href="${supportHtmlEscape(archiveUrl)}">${supportHtmlEscape(archiveUrl)}</a></p>`
      : line ? `<p>${supportHtmlEscape(line)}</p>` : ''
  ).join('');
  inBackground(
    request,
    sendResendSupportEmail(env, {
      to: email,
      subject,
      text,
      html,
      idempotencyKey: `data-export-${requestId}`,
    }).catch(() => {})
  );

  return json({
    email,
    url: archiveUrl,
    ready,
    requestedAt: at,
    expiresAt,
    message: ready
      ? 'Your archive is ready. We also sent the link to your email (expires in 7 days).'
      : 'Your archive is queued. The link arrives by email when it is ready.',
  });
}

const SUPPORT_TEAM_EMAIL = 'esogramsupportapp@gmail.com';

function supportHtmlEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

async function sendResendSupportEmail(env, { to, subject, text, html, idempotencyKey, replyTo }) {
  const apiKey = String(env.RESEND_API_KEY ?? '').trim();
  const from = String(env.MAIL_FROM ?? '').trim();
  if (!apiKey || !from) throw new Error('Resend email is not configured on the Worker');
  const senderName = String(env.MAIL_FROM_NAME ?? 'Esogram Support').trim() || 'Esogram Support';
  const payload = {
    from: `${senderName} <${from}>`,
    to: [to],
    subject,
    text,
    html,
  };
  if (replyTo) payload.reply_to = replyTo;
  let lastError = 'Resend request failed';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      const responseText = await response.text().catch(() => '');
      if (response.ok) {
        let result = {};
        try { result = responseText ? JSON.parse(responseText) : {}; } catch {}
        if (!result.id) throw new Error('Resend accepted no email ID');
        return result.id;
      }
      lastError = `Resend returned HTTP ${response.status}`;
      if (response.status < 500 && response.status !== 429) break;
    } catch (error) {
      lastError = String(error?.message ?? 'Network error').slice(0, 180);
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
  }
  throw new Error(lastError);
}

async function supportReport(request, env) {
  const claims = await requireClaims(request, env);
  const user = await userForClaims(claims, env);
  if (!user) throw new HttpError(401, 'unauthorized', 'Sign in first');
  const body = await request.json().catch(() => ({}));
  const message = String(body.message ?? body.description ?? '').trim();
  if (message.length < 10) throw new HttpError(400, 'message_too_short', 'Describe the problem in at least 10 characters');
  const id = `sr_${crypto.randomUUID()}`;
  const topic = String(body.topic ?? body.type ?? 'other').replace(/[\r\n]+/g, ' ').slice(0, 60);
  const reportMessage = message.slice(0, 4000);
  const createdAt = now();
  await run(
    env,
    'INSERT INTO support_reports (id, user_id, topic, message, has_screenshot, status, created_at) VALUES (?,?,?,?,?,?,?)',
    id,
    user.id,
    topic,
    reportMessage,
    body.has_screenshot ? 1 : 0,
    'open',
    createdAt
  );

  // Firebase verification and Esogram's separate email-code verification
  // are independent. Never accept a recipient supplied by the form.
  // An explicitly unverified sign-in token gets no receipt, even when the row
  // was marked verified by an earlier verified sign-in.
  const requesterEmail = claims.email_verified === true && claims.email
    ? String(claims.email).trim()
    : claims.email_verified === false ? ''
      : Number(user.email_verified) === 1 ? String(user.email ?? '').trim() : '';
  const validRequesterEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(requesterEmail) &&
    requesterEmail.length <= 254 ? requesterEmail : '';
  const username = String(user.username ?? user.id).slice(0, 80);
  const displayName = String(user.display_name ?? username).slice(0, 120);
  const safeTopic = supportHtmlEscape(topic);
  const safeMessage = supportHtmlEscape(reportMessage);
  const safeName = supportHtmlEscape(displayName);
  const safeUsername = supportHtmlEscape(username);
  const safeEmail = supportHtmlEscape(validRequesterEmail || 'Not available');
  const screenshotText = body.has_screenshot ? 'The user indicated that a screenshot is attached in the app report.' : 'No screenshot was indicated.';
  const supportText = [
    'A new Esogram support request was submitted.',
    `Reference: ${id}`,
    `Topic: ${topic}`,
    `User: ${displayName} (@${username})`,
    `Email: ${validRequesterEmail || 'Not available'}`,
    `Submitted: ${createdAt}`,
    screenshotText,
    '',
    reportMessage,
  ].join('\n');
  const supportHtml = `<div style="font-family:Arial,sans-serif;line-height:1.55;color:#222"><h2>New Esogram support request</h2><p><strong>Reference:</strong> ${id}</p><p><strong>Topic:</strong> ${safeTopic}</p><p><strong>User:</strong> ${safeName} (@${safeUsername})</p><p><strong>Email:</strong> ${safeEmail}</p><p><strong>Submitted:</strong> ${createdAt}</p><p>${supportHtmlEscape(screenshotText)}</p><hr/><p style="white-space:pre-wrap">${safeMessage}</p></div>`;
  await run(env, 'INSERT OR REPLACE INTO support_email_notifications (report_id, support_status, requester_status, updated_at) VALUES (?, ?, ?, ?)',
    id, 'pending', validRequesterEmail && validRequesterEmail.toLowerCase() !== SUPPORT_TEAM_EMAIL ? 'pending' : 'skipped', createdAt);

  let supportStatus = 'failed';
  let supportEmailId = null;
  let requesterStatus = validRequesterEmail && validRequesterEmail.toLowerCase() !== SUPPORT_TEAM_EMAIL ? 'failed' : 'skipped';
  let requesterEmailId = null;
  const errors = [];
  try {
    supportEmailId = await sendResendSupportEmail(env, {
      to: SUPPORT_TEAM_EMAIL,
      subject: `[Esogram Support] ${topic || 'New request'} — ${id}`,
      text: supportText,
      html: supportHtml,
      idempotencyKey: `esogram-support-${id}`,
      replyTo: validRequesterEmail || undefined,
    });
    supportStatus = 'sent';
  } catch (error) {
    errors.push(String(error?.message ?? 'Support notification failed').slice(0, 180));
    console.error('support_notification_failed', id, String(error?.message ?? error).slice(0, 180));
  }

  if (requesterStatus !== 'skipped') {
    try {
      requesterEmailId = await sendResendSupportEmail(env, {
        to: validRequesterEmail,
        subject: 'We received your Esogram support request',
        text: `Hello ${displayName},\n\nWe received your support request (${id}). Our support team will review it. You do not need to submit it again.\n\nEsogram Support`,
        html: `<div style="font-family:Arial,sans-serif;line-height:1.55;color:#222"><p>Hello ${safeName},</p><p>We received your Esogram support request.</p><p><strong>Reference:</strong> ${id}</p><p>Our support team will review it. You do not need to submit it again.</p><p>Esogram Support</p></div>`,
        idempotencyKey: `esogram-support-receipt-${id}`,
      });
      requesterStatus = 'sent';
    } catch (error) {
      errors.push(String(error?.message ?? 'Requester confirmation failed').slice(0, 180));
      console.error('support_receipt_failed', id, String(error?.message ?? error).slice(0, 180));
    }
  }

  // A webhook can arrive while the second email is still being sent.
  // Reconcile stored events in the same transaction that links the IDs.
  await env.DB.batch([
    env.DB.prepare(`UPDATE support_email_notifications
      SET support_status = ?, support_email_id = ?, requester_status = ?, requester_email_id = ?, last_error = ?, updated_at = ?
      WHERE report_id = ?`).bind(supportStatus, supportEmailId, requesterStatus, requesterEmailId,
        errors.join('; ').slice(0, 500) || null, now(), id),
    ...[supportEmailId, requesterEmailId].filter(Boolean).map(emailId => syncSupportStatus(env, emailId)),
  ]);

  return json({
    ok: true,
    id,
    emailNotifications: { support: supportStatus, requester: requesterStatus },
  });
}

function base64Bytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Resend may deliver events out of order. A late sent/delayed event must
// never undo a terminal outcome. Only signed events enter this table.
function syncSupportStatus(env, emailId) {
  return env.DB.prepare(`WITH outcome AS (
    SELECT CASE event_type
      WHEN 'email.delivery_delayed' THEN 'delayed'
      ELSE substr(event_type, 7) END AS status
    FROM resend_webhook_events WHERE email_id = ?
      AND event_type IN ('email.sent','email.delivered','email.delivery_delayed',
                         'email.bounced','email.failed','email.complained','email.suppressed')
    ORDER BY CASE event_type WHEN 'email.complained' THEN 4 WHEN 'email.delivered' THEN 2
      WHEN 'email.delivery_delayed' THEN 1 WHEN 'email.sent' THEN 0 ELSE 3 END DESC, received_at DESC
    LIMIT 1
  ) UPDATE support_email_notifications SET
    support_status = CASE WHEN support_email_id = ? THEN (SELECT status FROM outcome) ELSE support_status END,
    requester_status = CASE WHEN requester_email_id = ? THEN (SELECT status FROM outcome) ELSE requester_status END,
    updated_at = ?
    WHERE (support_email_id = ? OR requester_email_id = ?) AND EXISTS (SELECT 1 FROM outcome)`)
    .bind(emailId, emailId, emailId, now(), emailId, emailId);
}

async function resendWebhook(request, env) {
  const secret = String(env.RESEND_WEBHOOK_SECRET ?? '').trim();
  if (!secret.startsWith('whsec_')) throw new HttpError(503, 'webhook_not_configured', 'Email event webhook is not configured');
  const rawBody = await request.text();
  const id = request.headers.get('svix-id') || '';
  const timestamp = request.headers.get('svix-timestamp') || '';
  const signature = request.headers.get('svix-signature') || '';
  const timestampSeconds = Number(timestamp);
  if (!id || !timestamp || !signature || !Number.isFinite(timestampSeconds) ||
      Math.abs(Date.now() / 1000 - timestampSeconds) > 300) {
    throw new HttpError(400, 'invalid_webhook', 'Invalid webhook signature headers');
  }
  let secretBytes;
  try { secretBytes = base64Bytes(secret.slice('whsec_'.length)); }
  catch { throw new HttpError(503, 'webhook_not_configured', 'Invalid webhook secret'); }
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signedContent = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, signedContent));
  const signatures = signature.split(' ').map((part) => part.split(',')).filter((parts) => parts[0] === 'v1').map((parts) => {
    try { return base64Bytes(parts[1]); } catch { return new Uint8Array(); }
  });
  if (!signatures.some((candidate) => constantTimeEqual(candidate, expected))) {
    throw new HttpError(400, 'invalid_webhook_signature', 'Webhook signature did not match');
  }
  let event;
  try { event = JSON.parse(rawBody); }
  catch { throw new HttpError(400, 'invalid_webhook_payload', 'Invalid webhook JSON'); }
  const eventId = String(event?.id ?? id).slice(0, 200);
  const eventType = String(event?.type ?? 'unknown').slice(0, 100);
  const data = event?.data ?? {};
  const emailId = String(data.email_id ?? data.id ?? '').slice(0, 200);
  const recipients = Array.isArray(data.to) ? data.to : data.to ? [data.to] : [];
  const recipient = String(recipients[0] ?? data.email ?? '').slice(0, 254);
  const [inserted] = await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO resend_webhook_events (event_id, event_type, email_id, recipient, payload_json, received_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(eventId, eventType, emailId || null, recipient || null, JSON.stringify(event).slice(0, 12000), now()),
    ...(emailId ? [syncSupportStatus(env, emailId)] : []),
  ]);
  if (Number(inserted?.meta?.changes ?? 0) === 0) return json({ ok: true, duplicate: true });
  return json({ ok: true, event: eventType });
}

async function accountStatus(request, env) {
  const user = await requireIdentityUser(request, env);
  // The 30-day window ended: erase the account now instead of waiting for a cron.
  if (
    user.deletion_requested_at &&
    Date.parse(user.deletion_requested_at) + DELETION_WINDOW_DAYS * DAY_MS <= Date.now()
  ) {
    await purgeAccount(env, user.id);
    return json({
      disabled: false,
      status: 'active',
      accountStatus: 'deleted',
      info: { status: 'deleted', username: user.username, deletedAt: user.deletion_requested_at },
    });
  }
  const download = await latestDataRequest(env, user.id);
  const lifecycle = lifecyclePayload(request, user, download);
  const enforcement = await activeAccountEnforcement(env, user.id);
  if (!enforcement) {
    const appeal = await one(env, `SELECT id, status, created_at, updated_at, reviewed_at, review_note
      FROM account_appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`, user.id);
    return json({
      disabled: false,
      status: 'active',
      appeal,
      accountStatus: lifecycle.status,
      info: lifecycle,
      account: lifecycle,
    });
  }
  const appeal = await one(env, `SELECT id, status, created_at, updated_at, reviewed_at, review_note
    FROM account_appeals WHERE enforcement_id = ? ORDER BY created_at DESC LIMIT 1`, enforcement.id);
  return json({
    disabled: true,
    status: enforcement.action === 'ban' || !enforcement.expires_at ? 'permanent' : 'temporary',
    reason: enforcement.reason,
    created_at: enforcement.created_at,
    expires_at: enforcement.expires_at,
    enforcement_id: enforcement.id,
    appeal,
    accountStatus: lifecycle.status,
    info: lifecycle,
    account: lifecycle,
  });
}
async function submitAccountAppeal(request, env) {
  const user = await requireIdentityUser(request, env);
  const enforcement = await activeAccountEnforcement(env, user.id);
  if (!enforcement) throw new HttpError(409, 'account_not_disabled', 'There is no active account restriction to appeal');
  const form = await request.formData();
  const reason = String(form.get('reason') ?? '').trim();
  if (reason.length < 50 || reason.length > 5000) throw new HttpError(400, 'invalid_appeal_reason', 'Explain your appeal in at least 50 characters');
  const existing = await one(env, 'SELECT id,status FROM account_appeals WHERE enforcement_id = ?', enforcement.id);
  if (existing && existing.status !== 'rejected') throw new HttpError(409, 'appeal_exists', 'An appeal for this restriction has already been submitted');
  if (existing?.status === 'rejected') throw new HttpError(409, 'appeal_already_decided', 'This appeal has already been decided');
  const attachments = {};
  const allowed = new Set(['image/jpeg','image/png','image/webp','application/pdf']);
  for (const [field, key] of [['id_front','front_key'],['id_back','back_key'],['evidence','evidence_key']]) {
    const file = form.get(field);
    if (!file || typeof file === 'string') {
      if (field !== 'evidence') throw new HttpError(400, 'attachment_required', 'Upload both sides of your identification');
      continue;
    }
    if (!allowed.has(file.type) || !file.size || file.size > 8 * 1024 * 1024) {
      throw new HttpError(400, 'invalid_attachment', 'Attachments must be JPG, PNG, WEBP or PDF and no larger than 8 MB each');
    }
    const objectKey = `private/account-appeals/${user.id}/${crypto.randomUUID()}`;
    await env.FILES.put(objectKey, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type },
      customMetadata: { ownerId: user.id, purpose: field },
    });
    attachments[key] = objectKey;
  }
  const id = crypto.randomUUID(), ts = now();
  try {
    await run(env, `INSERT INTO account_appeals
      (id,user_id,enforcement_id,reason,status,front_key,back_key,evidence_key,created_at,updated_at)
      VALUES (?,?,?,?,'pending',?,?,?,?,?)`,
      id,user.id,enforcement.id,reason,attachments.front_key,attachments.back_key,attachments.evidence_key ?? null,ts,ts);
  } catch (err) {
    await Promise.all(Object.values(attachments).map(key => env.FILES.delete(key).catch(() => {})));
    throw err;
  }
  return json({ success: true, appeal: { id, status: 'pending', created_at: ts } }, 201);
}
async function moderationAccountAppeals(request, env) {
  await requireModerator(request, env);
  const status = new URL(request.url).searchParams.get('status') || 'all';
  const rows = await all(env, `SELECT a.id,a.user_id,a.enforcement_id,a.reason,a.status,a.created_at,a.updated_at,a.reviewed_at,a.review_note,
    u.username,u.email,u.display_name,e.action AS restriction_type,e.reason AS restriction_reason,e.expires_at
    FROM account_appeals a JOIN users u ON u.id=a.user_id
    JOIN moderation_enforcements e ON e.id=a.enforcement_id
    ${status === 'all' ? '' : 'WHERE a.status=?'}
    ORDER BY a.created_at DESC LIMIT 200`, ...(status === 'all' ? [] : [status]));
  return json({ appeals: rows });
}
async function moderationAccountAppealAttachment(request, env, params) {
  await requireModerator(request, env);
  const row = await one(env, 'SELECT front_key,back_key,evidence_key FROM account_appeals WHERE id=?', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'Appeal not found');
  const column = params.kind === 'front' ? 'front_key' : params.kind === 'back' ? 'back_key' : params.kind === 'evidence' ? 'evidence_key' : null;
  if (!column) throw new HttpError(404, 'not_found', 'Attachment not found');
  const key = row[column];
  if (!key) throw new HttpError(404, 'not_found', 'Attachment not found');
  const object = await env.FILES.get(key);
  if (!object) throw new HttpError(404, 'not_found', 'Attachment has expired');
  return new Response(object.body, { headers: {
    ...CORS,
    'content-type': object.httpMetadata?.contentType || 'application/octet-stream',
    'cache-control': 'private, no-store',
    'content-disposition': 'inline',
    'x-content-type-options': 'nosniff',
  }});
}
async function decideAccountAppeal(request, env, params) {
  const moderator = await requireModerator(request, env);
  const body = await request.json().catch(() => ({}));
  const decision = String(body.decision ?? '');
  const note = String(body.note ?? '').trim().slice(0, 2000);
  if (!['approved','rejected'].includes(decision) || note.length < 5) throw new HttpError(400, 'invalid_decision', 'Choose approve or reject and provide a review note');
  const appeal = await one(env, 'SELECT * FROM account_appeals WHERE id=?', params.id);
  if (!appeal) throw new HttpError(404, 'not_found', 'Appeal not found');
  if (appeal.status !== 'pending') throw new HttpError(409, 'appeal_decided', 'This appeal has already been decided');
  const ts = now();
  const updateResult = await run(env, 'UPDATE account_appeals SET status=?,updated_at=?,reviewed_by=?,reviewed_at=?,review_note=? WHERE id=? AND status=\'pending\'', decision,ts,moderator.id,ts,note,appeal.id);
  if (Number(updateResult.meta?.changes ?? 0) !== 1) {
    throw new HttpError(409, 'appeal_decided', 'Another moderator has already decided this appeal');
  }
  if (decision === 'approved') {
    await run(env, `INSERT INTO moderation_enforcements
      (id,user_id,moderator_id,action,reason,expires_at,status,created_at)
      VALUES (?,?,?,'restore',?,NULL,'revoked',?)`,
      crypto.randomUUID(),appeal.user_id,moderator.id,'Appeal approved: '+note,ts);
  }
  await run(env, 'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)',
    crypto.randomUUID(),moderator.id,appeal.user_id,'account_appeal_'+decision,note,ts);
  return json({ success: true, decision, user_restored: decision === 'approved' });
}

async function hashSessionToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function createAuthSession(request, env) {
  const claims = await requireClaims(request, env);
  const body = await request.json().catch(() => ({}));
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const id = crypto.randomUUID(), ts = now(), tokenHash = await hashSessionToken(token);
  const cf = request.cf ?? {};
  const ip = request.headers.get('CF-Connecting-IP') ?? null;
  const deviceName = String(body.device_name ?? 'Esogram device').slice(0, 100);
  const platform = String(body.platform ?? 'unknown').slice(0, 24);
  const client = String(body.client ?? 'Esogram app').slice(0, 100);
  const system = String(body.system ?? 'Unknown system').slice(0, 100);
  await run(env, 'INSERT INTO auth_sessions (id,user_id,token_hash,device_name,platform,client,system,ip,city,region,country,created_at,last_active_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, claims.sub, tokenHash, deviceName, platform, client, system, ip, cf.city ?? null, cf.region ?? null, cf.country ?? null, ts, ts);
  await run(env, 'INSERT INTO login_activity_audit (id,user_id,session_id,action,ip,city,region,country,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    crypto.randomUUID(), claims.sub, id, 'login', ip, cf.city ?? null, cf.region ?? null, cf.country ?? null, ts);
  await run(env, "DELETE FROM login_activity_audit WHERE created_at < datetime('now','-180 days')").catch(() => {});
  return json({ session_token: token, session_id: id, created_at: ts }, 201);
}

async function listAuthSessions(request, env) {
  const claims = await requireClaims(request, env);
  const currentHash = await hashSessionToken(request.headers.get('x-esogram-session') ?? '');
  const rows = await all(env, "SELECT id,device_name,platform,client,system,ip,city,region,country,created_at,last_active_at,revoked_at,token_hash FROM auth_sessions WHERE user_id=? AND revoked_at IS NULL AND datetime(last_active_at)>datetime('now','-90 days') ORDER BY last_active_at DESC LIMIT 50", claims.sub);
  return json({ sessions: rows.map((row) => ({
    id: row.id, name: row.device_name, platform: row.platform, client: row.client, meta: row.system,
    ip: row.ip ?? 'Unavailable',
    location: [row.city,row.region,row.country].filter(Boolean).join(', ') || 'Location unavailable',
    created_at: row.created_at, last_active_at: row.last_active_at,
    current: row.token_hash === currentHash, revoked: Boolean(row.revoked_at),
  })) });
}

async function revokeAuthSession(request, env, params) {
  const claims = await requireClaims(request, env);
  const currentHash = await hashSessionToken(request.headers.get('x-esogram-session') ?? '');
  const target = await one(env, 'SELECT id,token_hash FROM auth_sessions WHERE id=? AND user_id=? AND revoked_at IS NULL', params.id, claims.sub);
  if (!target) throw new HttpError(404, 'session_not_found', 'This login session was not found or is already signed out');
  if (target.token_hash === currentHash) throw new HttpError(400, 'cannot_revoke_current', 'Use Log out to end the current session');
  const ts = now(), cf = request.cf ?? {}, ip = request.headers.get('CF-Connecting-IP') ?? null;
  await env.DB.batch([
    env.DB.prepare('UPDATE auth_sessions SET revoked_at=? WHERE id=? AND user_id=? AND revoked_at IS NULL').bind(ts, target.id, claims.sub),
    env.DB.prepare('DELETE FROM push_tokens WHERE session_id=?').bind(target.id),
  ]);
  await run(env, 'INSERT INTO login_activity_audit (id,user_id,session_id,action,ip,city,region,country,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    crypto.randomUUID(), claims.sub, target.id, 'session_revoked', ip, cf.city ?? null, cf.region ?? null, cf.country ?? null, ts);
  return json({ success: true, revoked_session_id: target.id });
}

async function revokeOtherAuthSessions(request, env) {
  const claims = await requireClaims(request, env);
  const currentHash = await hashSessionToken(request.headers.get('x-esogram-session') ?? '');
  const current = await one(env, 'SELECT id FROM auth_sessions WHERE user_id=? AND token_hash=? AND revoked_at IS NULL', claims.sub, currentHash);
  if (!current) throw new HttpError(401, 'session_revoked', 'This login session is no longer active');
  const ts = now(), cf = request.cf ?? {}, ip = request.headers.get('CF-Connecting-IP') ?? null;
  const rows = await all(env, 'SELECT id FROM auth_sessions WHERE user_id=? AND revoked_at IS NULL AND id<>?', claims.sub, current.id);
  await env.DB.batch([
    env.DB.prepare('UPDATE auth_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND id<>?').bind(ts, claims.sub, current.id),
    env.DB.prepare('DELETE FROM push_tokens WHERE session_id IN (SELECT id FROM auth_sessions WHERE user_id=? AND id<>?)').bind(claims.sub, current.id),
  ]);
  for (const row of rows) await run(env, 'INSERT INTO login_activity_audit (id,user_id,session_id,action,ip,city,region,country,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    crypto.randomUUID(), claims.sub, row.id, 'session_revoked', ip, cf.city ?? null, cf.region ?? null, cf.country ?? null, ts);
  return json({ success: true, revoked_count: rows.length });
}

async function revokeCurrentAuthSession(request, env) {
  const claims = await requireClaims(request, env);
  const hash = await hashSessionToken(request.headers.get('x-esogram-session') ?? '');
  const row = await one(env, 'SELECT id FROM auth_sessions WHERE user_id=? AND token_hash=? AND revoked_at IS NULL', claims.sub, hash);
  if (row) {
    const ts = now(), cf = request.cf ?? {}, ip = request.headers.get('CF-Connecting-IP') ?? null;
    await env.DB.batch([
      env.DB.prepare('UPDATE auth_sessions SET revoked_at=? WHERE id=?').bind(ts, row.id),
      env.DB.prepare('DELETE FROM push_tokens WHERE session_id=?').bind(row.id),
    ]);
    await run(env, 'INSERT INTO login_activity_audit (id,user_id,session_id,action,ip,city,region,country,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      crypto.randomUUID(), claims.sub, row.id, 'logout', ip, cf.city ?? null, cf.region ?? null, cf.country ?? null, ts);
  }
  return json({ success: true });
}

async function moderationLoginActivity(request,env) {
  await requireModerator(request,env);
  const rows = await all(env, `SELECT a.id,a.user_id,a.session_id,a.action,a.ip,a.city,a.region,a.country,a.created_at,
    COALESCE(u.username,'Unknown account') AS username, u.email
    FROM login_activity_audit a LEFT JOIN users u ON (u.firebase_uid=a.user_id OR u.id=a.user_id)
    ORDER BY a.created_at DESC LIMIT 100`);
  return json({ available: true, entries: rows });
}

/* Router                                                                     */
/* -------------------------------------------------------------------------- */

async function getLiveSettings(request, env) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM live_settings WHERE owner_id = ?', user.id);
  return json({ settings: {
    allow_gifts: row?.allow_gifts !== 0,
    allow_hearts: row?.allow_hearts !== 0,
    allow_comments: row?.allow_comments !== 0,
    allow_guests: row?.allow_guests !== 0,
    guest_approval_required: row?.guest_approval_required !== 0,
    save_replay_by_default: row?.save_replay_by_default !== 0,
    show_gift_banner: row?.show_gift_banner !== 0,
    heart_sound: row?.heart_sound === 1,
    auto_delete_replay_days: Number(row?.auto_delete_replay_days ?? 7),
  } });
}

async function updateLiveSettings(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const existing = await one(env, 'SELECT * FROM live_settings WHERE owner_id = ?', user.id) ?? {};
  const allowed = ['allow_gifts', 'allow_hearts', 'allow_comments', 'allow_guests', 'guest_approval_required', 'save_replay_by_default', 'show_gift_banner', 'heart_sound'];
  const values = {};
  for (const key of allowed) values[key] = body[key] === undefined ? Number(existing[key] ?? 1) : body[key] ? 1 : 0;
  await run(env, `INSERT OR REPLACE INTO live_settings
    (owner_id, allow_gifts, allow_hearts, allow_comments, allow_guests, guest_approval_required, save_replay_by_default, show_gift_banner, heart_sound, auto_delete_replay_days, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    user.id, values.allow_gifts, values.allow_hearts, values.allow_comments, values.allow_guests,
    values.guest_approval_required, values.save_replay_by_default, values.show_gift_banner,
    values.heart_sound, Number(existing.auto_delete_replay_days ?? 7), now());
  return getLiveSettings(request, env);
}

async function creatorPayoutStatusRoute(request, env) {
  const user = await requireUser(request, env);
  return creatorPayoutStatus(request, env, user);
}

async function creatorPayoutOnboardingRoute(request, env) {
  const user = await requireUser(request, env);
  return createCreatorPayoutOnboarding(request, env, user);
}

async function createCoinCheckoutRoute(request, env) {
  const user = await requireUser(request, env);
  return createCoinCheckout(request, env, user);
}

async function createSubscriptionCheckoutRoute(request, env) {
  const user = await requireUser(request, env);
  if (await isStaffAccount(env, user.email)) {
    return json({ error: { code: 'staff_membership_active', message: 'Staff membership is active automatically.' } }, 409);
  }
  return createSubscriptionCheckout(request, env, user);
}
async function createSubscriptionPortalRoute(request, env) {
  const user = await requireUser(request, env);
  return createSubscriptionPortal(request, env, user);
}
async function subscriptionStatusRoute(request, env) {
  const user = await requireUser(request, env);
  // Staff accounts are different from normal users: they hold an active
  // premium membership automatically, so they do not need Stripe checkout.
  if (await isStaffAccount(env, user.email)) {
    return json({ subscription: {
      plan: 'staff',
      status: 'active',
      current_period_start: user.created_at ?? null,
      current_period_end: null,
      cancel_at_period_end: 0,
      canceled_at: null,
      trial_end: null,
      risk_status: 'clear',
      updated_at: now(),
      has_billing_customer: false,
      staff: true,
    } });
  }
  return getSubscriptionStatus(request, env, user);
}

/* -------------------------------------------------------------------------- */
/* Settings (saved on the account)                                            */
/* -------------------------------------------------------------------------- */

/** GET /api/settings — every saved key plus the two-factor state. */
async function getSettings(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(env, 'SELECT key, value FROM user_settings WHERE user_id = ?', user.id);
  const saved = {};
  for (const row of rows) {
    try {
      saved[row.key] = JSON.parse(row.value);
    } catch {
      saved[row.key] = row.value;
    }
  }
  // Older builds saved "system". The app theme is now only light or dark.
  if (saved.theme === 'system') saved.theme = 'light';
  const factor = await one(env, 'SELECT enabled, method FROM user_two_factor WHERE user_id = ?', user.id);
  return json({
    ...saved,
    is_private: Number(user.is_private ?? 0) === 1,
    twoFactor: Number(factor?.enabled ?? 0) === 1,
    twoFactorMethod: factor?.method ?? null,
  });
}

/** PATCH /api/settings/:key — one toggle, one list, one choice. */
async function saveSetting(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const key = String(params.key ?? '');
  if (!/^[a-z0-9-]{1,40}$/i.test(key)) throw new HttpError(400, 'invalid_key', 'Bad setting name');
  if (key === 'commentKeywords') {
    if (!Array.isArray(body.value)) throw new HttpError(400, 'invalid_settings', 'Hidden words must be a list.');
    const clean = sanitizeHiddenWords(body.value);
    await run(env,
      `INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      user.id, key, JSON.stringify(clean), now());
    invalidateCommentCache(env, user.id);
    return json({ saved: true, key, value: clean });
  }
  if (key === 'hideOffensiveComments') {
    if (typeof body.value !== 'boolean') throw new HttpError(400, 'invalid_settings', 'Offensive comment filter must be true or false.');
    await run(env,
      `INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      user.id, key, JSON.stringify(body.value), now());
    invalidateCommentCache(env, user.id);
    return json({ saved: true, key, value: body.value });
  }
  if (key === 'commentsFrom') {
    if (!['everyone', 'followers', 'off'].includes(body.value)) throw new HttpError(400, 'invalid_settings', 'Invalid comment audience.');
    await run(env,
      `INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      user.id, key, JSON.stringify(body.value), now());
    invalidateCommentCache(env, user.id);
    return json({ saved: true, key, value: body.value });
  }
  // Account privacy is enforced by feed, profile and story queries, so keep it
  // on the users row rather than only recording a client preference.
  if (key === 'privateAccount') {
    if (typeof body.value !== 'boolean') throw new HttpError(400, 'invalid_settings', 'Private account must be true or false');
    await run(env, 'UPDATE users SET is_private = ? WHERE id = ?', body.value ? 1 : 0, user.id);
    // A private account stops showing profile pins, so clear them when it becomes private.
    if (body.value) await run(env, 'UPDATE posts SET pinned_at = NULL WHERE user_id = ? AND pinned_at IS NOT NULL', user.id);
    return json({ saved: true, key, value: body.value });
  }
  // The app theme is saved on the account and must never follow the phone.
  if (key === 'theme') {
    const value = body.value === 'system' ? 'light' : body.value;
    if (value !== 'light' && value !== 'dark') {
      throw new HttpError(400, 'invalid_theme', 'Theme must be light or dark');
    }
    await run(
      env,
      `INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      user.id,
      key,
      JSON.stringify(value),
      now()
    );
    return json({ saved: true, key, value });
  }
  // Keep older versions of the app in sync with the account-scoped settings.
  if (key === 'tagsFrom' || key === 'manualTagReview') {
    const settings = await tagSettingsFor(env, user.id);
    if (key === 'tagsFrom') {
      if (!['everyone', 'followers', 'off'].includes(body.value)) throw new HttpError(400, 'invalid_settings', 'Invalid tag settings');
      settings.whoCanTagYou = body.value === 'followers' ? 'following' : body.value === 'off' ? 'noOne' : 'everyone';
    } else {
      if (typeof body.value !== 'boolean') throw new HttpError(400, 'invalid_settings', 'Invalid tag settings');
      settings.requireTagApproval = body.value;
      settings.manuallyApproveTags = body.value;
    }
    await persistTagSettings(env, user.id, settings);
    return json({ saved: true, key });
  }
  await run(
    env,
    `INSERT INTO user_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    user.id,
    key,
    JSON.stringify(body.value ?? null),
    now()
  );
  if (key === 'language' && typeof body.value === 'string') {
    await saveLocale(env, user.id, { language: body.value }).catch(() => {});
  }
  return json({ saved: true, key });
}

/** PATCH /api/settings/account — phone and birthday. Name and email live elsewhere. */
async function saveAccountDetails(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const field = String(body.field ?? '');
  const value = String(body.value ?? '').trim().slice(0, 80);
  if (field === 'phone') {
    if (value && !/^\+?[0-9 ()-]{6,20}$/.test(value)) {
      throw new HttpError(400, 'invalid_phone', 'Use digits, spaces, brackets, + or -');
    }
    // A different number is not verified any more. The CASE reads the old row.
    await run(
      env,
      'UPDATE users SET phone = ?, phone_verified = CASE WHEN phone = ? THEN phone_verified ELSE 0 END WHERE id = ?',
      value || null,
      value || null,
      user.id
    );
    return json({ saved: true, field, value: value || null });
  }
  if (field === 'email') {
    // A new address must be verified through Firebase first. The Worker copies
    // the verified Firebase email into the row on the next signed-in request.
    throw new HttpError(400, 'email_verification_required', 'Verify your new email address first');
  }
  if (field === 'gender') {
    const gender = value.slice(0, 32);
    if (gender && !['Male', 'Female', 'Non-binary', 'Prefer not to say'].includes(gender)) {
      throw new HttpError(400, 'invalid_gender', 'Choose a listed gender option');
    }
    await run(env, 'UPDATE users SET gender = ? WHERE id = ?', gender || null, user.id);
    return json({ saved: true, field, value: gender || null });
  }
  if (field === 'birthday') {
    // A saved birthday must always pass the 13+ rule.
    const birthday = requireBirthday13(value);
    await run(env, 'UPDATE users SET birthday = ? WHERE id = ?', birthday, user.id);
    return json({ saved: true, field, value: birthday });
  }
  throw new HttpError(400, 'field_not_supported', 'That detail cannot be changed here');
}

/* -------------------------------------------------------------------------- */
/* Contact verification (SMS and email)                                       */
/* -------------------------------------------------------------------------- */

/** Whole years from YYYY-MM-DD, or null when the date is not real. */
function ageFromBirthday(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const beforeBirthday =
    now.getUTCMonth() < month - 1 || (now.getUTCMonth() === month - 1 && now.getUTCDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

/** Every account must be 13 or older. Bad or missing dates are refused. */
function requireBirthday13(value) {
  const birthday = String(value ?? '').trim();
  if (!birthday) throw new HttpError(400, 'birthday_required', 'Enter your date of birth.');
  const age = ageFromBirthday(birthday);
  if (age === null || age > 120) {
    throw new HttpError(400, 'invalid_birthday', 'Enter a real date of birth.');
  }
  if (age < 13) {
    throw new HttpError(403, 'underage', 'You must be 13 or older to use Esogram.');
  }
  return birthday;
}

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_RESEND_MS = 60 * 1000;
const CODE_MAX_TRIES = 5;
const CODE_SENDS_PER_HOUR = 5;

/** One E.164 number, so `+39 351...` and `0039 351...` compare equal. */
function e164(value) {
  const raw = String(value ?? '').replace(/[^\d+]/g, '');
  const digits = raw.replace(/^\+/, '').replace(/^00/, '');
  if (!/^\d{8,15}$/.test(digits)) {
    throw new HttpError(400, 'invalid_phone', 'Use a full phone number with a country code');
  }
  return `+${digits}`;
}

function contactEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
    throw new HttpError(400, 'invalid_email', 'Use a valid email address');
  }
  return email;
}

async function codeHash(userId, channel, code) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`${userId}:${channel}:${code}`)
  );
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Twilio accepts an API key pair or the account auth token. */
function twilioAuth(env) {
  if (env.TWILIO_API_KEY && env.TWILIO_API_SECRET) {
    return { user: env.TWILIO_API_KEY, pass: env.TWILIO_API_SECRET };
  }
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
    return { user: env.TWILIO_ACCOUNT_SID, pass: env.TWILIO_AUTH_TOKEN };
  }
  return null;
}

/** Sends one SMS. A missing secret is a clear 503, never a silent success. */
async function sendSms(env, to, body) {
  const auth = twilioAuth(env);
  const accountSid = env.TWILIO_ACCOUNT_SID;
  const sender = env.TWILIO_FROM || env.TWILIO_MESSAGING_SERVICE_SID;
  if (!auth || !accountSid || !sender) {
    throw new HttpError(503, 'sms_unconfigured', 'SMS is not set up yet');
  }
  const form = new URLSearchParams({ To: to, Body: body });
  if (env.TWILIO_MESSAGING_SERVICE_SID) {
    form.set('MessagingServiceSid', env.TWILIO_MESSAGING_SERVICE_SID);
  } else {
    form.set('From', env.TWILIO_FROM);
  }
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
    {
      method: 'POST',
      headers: {
        authorization: `Basic ${btoa(`${auth.user}:${auth.pass}`)}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    }
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('sms_send_failed', response.status, detail.slice(0, 300));
    throw new HttpError(502, 'sms_failed', 'The SMS could not be sent. Try again.');
  }
}

/** Sends one email through Brevo. `MAIL_FROM` must be a verified sender. */
async function sendEmail(env, to, code) {
  const brevo = String(env.BREVO_API_KEY ?? '').trim();
  const resend = String(env.RESEND_API_KEY ?? '').trim();
  const from = String(env.MAIL_FROM ?? '').trim();
  // A sender address on a verified domain is required whatever the provider.
  if (!from || (!brevo && !resend)) {
    throw new HttpError(503, 'email_unconfigured', 'Email is not set up yet');
  }
  const safeCode = String(code).replace(/\D/g, '');
  const senderName = env.MAIL_FROM_NAME || 'Esogram';
  const subject = `Esogram code ${safeCode}`;
  const textContent = `Your Esogram code is ${safeCode}. It expires in 10 minutes. If you did not ask for it, ignore this email.`;
  const htmlContent = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;padding:24px"><p>Your Esogram code is</p><p style="font-size:32px;letter-spacing:6px;font-weight:700;margin:8px 0">${safeCode}</p><p style="color:#737373">It expires in 10 minutes. If you did not ask for it, ignore this email.</p></div>`;

  // Resend runs when no Brevo key is set, so either provider can send the code.
  const url = brevo ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails';
  const headers = brevo
    ? { 'api-key': brevo, 'content-type': 'application/json', accept: 'application/json' }
    : { authorization: `Bearer ${resend}`, 'content-type': 'application/json' };
  const body = brevo
    ? {
        sender: { email: from, name: senderName },
        to: [{ email: to }],
        subject,
        textContent,
        htmlContent,
      }
    : {
        from: `${senderName} <${from}>`,
        to: [to],
        subject,
        text: textContent,
        html: htmlContent,
      };

  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('email_send_failed', brevo ? 'brevo' : 'resend', response.status, detail.slice(0, 300));
    throw new HttpError(502, 'email_failed', 'The email could not be sent. Try again.');
  }
}

/** Makes a code, keeps its hash, sends it once and reports the real result. */
async function issueCode(env, user, channel, target, deliver) {
  const nowMs = Date.now();
  const previous = await one(
    env,
    'SELECT * FROM verification_codes WHERE user_id = ? AND channel = ?',
    user.id,
    channel
  );
  if (previous && nowMs - Date.parse(previous.sent_at) < CODE_RESEND_MS) {
    throw new HttpError(429, 'code_throttled', 'Wait a minute before you ask for another code.');
  }
  const windowStart = previous?.window_start ?? '';
  const inWindow = windowStart && nowMs - Date.parse(windowStart) < 60 * 60 * 1000;
  const sends = inWindow ? Number(previous.sends ?? 0) + 1 : 1;
  if (inWindow && sends > CODE_SENDS_PER_HOUR) {
    throw new HttpError(429, 'code_throttled', 'Too many codes. Try again later.');
  }
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
  const sentAt = new Date(nowMs).toISOString();
  await run(
    env,
    `INSERT INTO verification_codes (user_id, channel, target, code_hash, sent_at, expires_at, attempts, sends, window_start)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(user_id, channel) DO UPDATE SET target = excluded.target,
       code_hash = excluded.code_hash, sent_at = excluded.sent_at, expires_at = excluded.expires_at,
       attempts = 0, sends = excluded.sends, window_start = excluded.window_start`,
    user.id,
    channel,
    target,
    await codeHash(user.id, channel, code),
    sentAt,
    new Date(nowMs + CODE_TTL_MS).toISOString(),
    sends,
    inWindow ? windowStart : sentAt
  );
  try {
    await deliver(code);
  } catch (error) {
    await run(
      env,
      'DELETE FROM verification_codes WHERE user_id = ? AND channel = ?',
      user.id,
      channel
    ).catch(() => {});
    throw error;
  }
  return json({ sent: true, target });
}

/** Only the right, fresh code marks the contact as verified. */
async function confirmCode(env, user, channel, target, rawCode) {
  const code = String(rawCode ?? '').replace(/\D/g, '');
  if (code.length !== 6) throw new HttpError(400, 'invalid_code', 'Enter the 6-digit code.');
  const row = await one(
    env,
    'SELECT * FROM verification_codes WHERE user_id = ? AND channel = ?',
    user.id,
    channel
  );
  if (!row || row.target !== target) throw new HttpError(400, 'code_missing', 'Ask for a new code.');
  if (Date.parse(row.expires_at) < Date.now()) {
    await run(env, 'DELETE FROM verification_codes WHERE user_id = ? AND channel = ?', user.id, channel);
    throw new HttpError(400, 'code_expired', 'That code has expired. Ask for a new one.');
  }
  if (Number(row.attempts) >= CODE_MAX_TRIES) {
    await run(env, 'DELETE FROM verification_codes WHERE user_id = ? AND channel = ?', user.id, channel);
    throw new HttpError(429, 'code_locked', 'Too many wrong codes. Ask for a new one.');
  }
  if ((await codeHash(user.id, channel, code)) !== row.code_hash) {
    await run(
      env,
      'UPDATE verification_codes SET attempts = attempts + 1 WHERE user_id = ? AND channel = ?',
      user.id,
      channel
    );
    throw new HttpError(400, 'code_wrong', 'That code is not correct.');
  }
  if (channel === 'phone') {
    await run(env, 'UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?', target, user.id);
  } else {
    // `users.email` is the address Firebase signs this person in with, and every
    // request compares the token to it. A different verified address is kept in
    // `verified_email`, so proving a contact address cannot lock the account out.
    const current = await one(env, 'SELECT email FROM users WHERE id = ?', user.id);
    const loginEmail = String(current?.email ?? '').trim().toLowerCase();
    if (!loginEmail || loginEmail === target.toLowerCase()) {
      await run(
        env,
        'UPDATE users SET email = COALESCE(NULLIF(email, \'\'), ?), verified_email = ?, email_verified = 1 WHERE id = ?',
        target,
        target,
        user.id
      );
    } else {
      await run(env, 'UPDATE users SET verified_email = ? WHERE id = ?', target, user.id);
    }
  }
  await run(env, 'DELETE FROM verification_codes WHERE user_id = ? AND channel = ?', user.id, channel);
  return json({ verified: true, target });
}

/** POST /api/verify/phone/send */
async function sendPhoneCode(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const phone = e164(body.phone);
  return issueCode(env, user, 'phone', phone, (code) =>
    sendSms(env, phone, `Esogram code ${code}. It expires in 10 minutes.`)
  );
}

/** POST /api/verify/phone/check */
async function checkPhoneCode(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  return confirmCode(env, user, 'phone', e164(body.phone), body.code);
}

/** POST /api/verify/email/send */
async function sendEmailCode(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const email = contactEmail(body.email);
  return issueCode(env, user, 'email', email, (code) => sendEmail(env, email, code));
}

/** POST /api/verify/email/check */
async function checkEmailCode(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  return confirmCode(env, user, 'email', contactEmail(body.email), body.code);
}

/* -------------------------------------------------------------------------- */
/* Two-factor authentication                                                  */
/* -------------------------------------------------------------------------- */

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TWO_FACTOR_STEP_MS = 30_000;

function randomBase32(byteLength = 20) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Bytes(text) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of String(text).toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    const index = BASE32.indexOf(char);
    if (index < 0) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

/** Six digits for one 30-second step, HMAC-SHA1 (RFC 6238). */
async function totpForStep(secret, step) {
  const key = await crypto.subtle.importKey(
    'raw',
    base32Bytes(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const counter = new ArrayBuffer(8);
  new DataView(counter).setUint32(4, step >>> 0);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const offset = mac[mac.length - 1] & 15;
  const binary =
    ((mac[offset] & 127) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(binary % 1_000_000).padStart(6, '0');
}

/** Accepts the current step and its two neighbours, for clock drift. */
async function totpMatches(secret, code) {
  const clean = String(code ?? '').replace(/\D/g, '');
  if (clean.length !== 6) return false;
  const step = Math.floor(Date.now() / TWO_FACTOR_STEP_MS);
  for (const drift of [-1, 0, 1]) {
    if ((await totpForStep(secret, step + drift)) === clean) return true;
  }
  return false;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function normaliseBackupCode(code) {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function makeBackupCodes() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 8 }, () => {
    const raw = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => alphabet[byte % alphabet.length]).join('');
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  });
}

async function hashBackupCodes(codes) {
  return Promise.all(codes.map((code) => sha256Hex(normaliseBackupCode(code))));
}

/** A current code from the authenticator app, or a spare code that has not been used yet. */
async function checkSecondFactor(row, code) {
  if (row.method === 'authenticator' && (await totpMatches(row.secret, code))) {
    return { ok: true, usedBackup: false };
  }
  let hashes = [];
  try {
    hashes = JSON.parse(row.backup_codes ?? '[]');
  } catch {
    hashes = [];
  }
  const hash = await sha256Hex(normaliseBackupCode(code));
  if (hashes.includes(hash)) {
    return { ok: true, usedBackup: true, remaining: hashes.filter((item) => item !== hash) };
  }
  return { ok: false, usedBackup: false };
}

/** GET /api/settings/two-factor — the server truth for the authenticator method. */
async function getTwoFactorState(request, env) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT enabled FROM user_two_factor WHERE user_id = ?', user.id);
  const enabled = Number(row?.enabled ?? 0) === 1;
  return json({ enabled, method: enabled ? 'authenticator' : null });
}

/** Starts (or restarts) authenticator setup. Not on until a code proves it. */
async function setupTwoFactor(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const method = String(body.method ?? 'authenticator');
  if (method !== 'authenticator') {
    throw new HttpError(400, 'method_unavailable', 'Only the authenticator app is supported');
  }
  const existing = await one(env, 'SELECT enabled FROM user_two_factor WHERE user_id = ?', user.id);
  if (Number(existing?.enabled ?? 0) === 1) {
    throw new HttpError(409, 'already_enabled', 'Two-factor authentication is already on');
  }
  const secret = randomBase32(20);
  await run(
    env,
    `INSERT INTO user_two_factor (user_id, method, secret, enabled, backup_codes, created_at, updated_at)
     VALUES (?, ?, ?, 0, '[]', ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET method = excluded.method, secret = excluded.secret, enabled = 0, updated_at = excluded.updated_at`,
    user.id,
    method,
    secret,
    now(),
    now()
  );
  const label = encodeURIComponent(`Esogram:${user.username}`);
  return json({
    secret,
    otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=Esogram&digits=6&period=30`,
  });
}

/** POST /api/settings/two-factor — turns it on and returns the spare codes once. */
async function enableTwoFactor(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const row = await one(env, 'SELECT * FROM user_two_factor WHERE user_id = ?', user.id);
  if (row && Number(row.enabled) === 1) {
    throw new HttpError(409, 'already_enabled', 'Two-factor authentication is already on');
  }
  if (!row || row.method !== 'authenticator') throw new HttpError(400, 'not_set_up', 'Start the set-up first');
  if (!(await totpMatches(row.secret, body.code))) {
    throw new HttpError(400, 'invalid_code', 'That code is not correct. Try the next one.');
  }
  const codes = makeBackupCodes();
  await run(
    env,
    'UPDATE user_two_factor SET enabled = 1, backup_codes = ?, updated_at = ? WHERE user_id = ?',
    JSON.stringify(await hashBackupCodes(codes)),
    now(),
    user.id
  );
  // A fresh factor cancels every earlier trusted device.
  await run(env, 'DELETE FROM two_factor_devices WHERE user_id = ?', user.id);
  // This device just proved the code, so trust it and skip the next prompt.
  const token = await issueDeviceToken(request, env, user.id, body.device_name);
  return json({ enabled: true, method: 'authenticator', backup_codes: codes, device_token: token });
}

/** DELETE /api/settings/two-factor — needs a current authenticator code or spare code. */
async function disableTwoFactor(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const row = await one(env, 'SELECT * FROM user_two_factor WHERE user_id = ?', user.id);
  if (!row || Number(row.enabled) !== 1) return json({ enabled: false });
  if (!(await checkSecondFactor(row, body.code)).ok) {
    throw new HttpError(400, 'invalid_code', 'That code is not correct');
  }
  await run(env, 'DELETE FROM user_two_factor WHERE user_id = ?', user.id);
  // Old trusted devices must never skip a later set-up.
  await run(env, 'DELETE FROM two_factor_devices WHERE user_id = ?', user.id);
  return json({ enabled: false });
}

/** POST /api/settings/two-factor/backup-codes — new codes, old ones stop. */
async function regenerateBackupCodes(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const row = await one(env, 'SELECT * FROM user_two_factor WHERE user_id = ?', user.id);
  if (!row || Number(row.enabled) !== 1) throw new HttpError(400, 'not_enabled', 'Two-factor authentication is off');
  if (!(await checkSecondFactor(row, body.code)).ok) {
    throw new HttpError(400, 'invalid_code', 'That code is not correct');
  }
  const codes = makeBackupCodes();
  await run(
    env,
    'UPDATE user_two_factor SET backup_codes = ?, updated_at = ? WHERE user_id = ?',
    JSON.stringify(await hashBackupCodes(codes)),
    now(),
    user.id
  );
  return json({ backup_codes: codes });
}

/** Remembers one device, so it is not asked for a code again. */
async function issueDeviceToken(request, env, userId, name) {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  await run(
    env,
    'INSERT INTO two_factor_devices (id, user_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    crypto.randomUUID(),
    userId,
    String(name ?? '').trim().slice(0, 60) || 'This device',
    await sha256Hex(token),
    now()
  );
  return token;
}

function deviceToken(request) {
  return String(request.headers.get('x-2fa-device') ?? '').trim();
}

async function isTrustedDevice(request, env, userId) {
  const token = deviceToken(request);
  if (!token) return false;
  const row = await one(
    env,
    'SELECT id FROM two_factor_devices WHERE user_id = ? AND token_hash = ?',
    userId,
    await sha256Hex(token)
  );
  return Boolean(row);
}

async function listTwoFactorDevices(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    'SELECT id, name, created_at FROM two_factor_devices WHERE user_id = ? ORDER BY created_at DESC',
    user.id
  );
  return json({ devices: rows });
}

async function removeTwoFactorDevice(request, env, params) {
  const user = await requireUser(request, env);
  await run(
    env,
    'DELETE FROM two_factor_devices WHERE id = ? AND user_id = ?',
    params.id,
    user.id
  );
  return json({ removed: true });
}

/** POST /api/auth/two-factor — proves the authenticator or spare code after sign-in. */
async function verifyLoginTwoFactor(request, env) {
  const claims = await requireClaims(request, env);
  const user = await userForClaims(claims, env);
  if (!user) throw new HttpError(404, 'profile_missing', 'This sign-in has no profile yet');
  const row = await one(env, 'SELECT * FROM user_two_factor WHERE user_id = ?', user.id);
  if (!row || Number(row.enabled) !== 1) throw new HttpError(400, 'not_enabled', 'Two-factor authentication is not on');
  const body = await request.json().catch(() => ({}));
  const result = await checkSecondFactor(row, body.code);
  if (!result.ok) throw new HttpError(401, 'invalid_code', 'That code is not correct');
  if (result.usedBackup) {
    // A spare code works one time only.
    await run(
      env,
      'UPDATE user_two_factor SET backup_codes = ?, updated_at = ? WHERE user_id = ?',
      JSON.stringify(result.remaining ?? []),
      now(),
      user.id
    );
  }
  const token = await issueDeviceToken(request, env, user.id, body.device_name);
  return json({ token, used_backup_code: result.usedBackup });
}

/**
 * One central gate: when the account has two-factor on, every signed-in call
 * needs a trusted device. The code screen itself stays open.
 */
async function enforceTwoFactor(request, env, claims, user) {
  if (!claims || !user) return;
  const row = await one(env, 'SELECT enabled FROM user_two_factor WHERE user_id = ?', user.id);
  if (Number(row?.enabled ?? 0) !== 1) return;
  const path = new URL(request.url).pathname;
  if (
    path === '/api/auth/two-factor' ||
    path === '/api/health' ||
    path === '/api/account/status' ||
    path === '/api/account/appeals'
  ) {
    return;
  }
  if (await isTrustedDevice(request, env, user.id)) return;
  throw new HttpError(403, 'two_factor_required', 'Enter your two-factor code');
}


// Growth systems — ads, boosts, event accounting, text translation and short-lived live transcription credentials.
function safeHttpUrl(value) {
  try { const u = new URL(String(value)); return u.protocol === 'https:' && u.username === '' && u.password === ''; }
  catch { return false; }
}
function growthId(prefix) { return prefix + '_' + crypto.randomUUID().replaceAll('-', ''); }
async function growthAudit(env, actorId, action, entityType, entityId, metadata = {}) {
  await run(env, 'INSERT INTO growth_audit (id,actor_id,action,entity_type,entity_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)',
    growthId('ga'), actorId, action, entityType, entityId, JSON.stringify(metadata), now());
}
async function createAd(request, env) {
  const user = await requireUser(request, env);
  const b = await request.json().catch(() => ({}));
  const title = String(b.title ?? '').trim().slice(0, 100);
  const mediaUrl = String(b.mediaUrl ?? '').trim();
  const ctaUrl = String(b.ctaUrl ?? '').trim();
  const description = String(b.description ?? '').trim().slice(0, 2000) || null;
  const budgetCents = Number(b.budgetCents), bidCents = Number(b.bidCents);
  const placements = ['FEED','REELS','STORY','EXPLORE'];
  const ctas = ['LEARN_MORE','SHOP_NOW','INSTALL_APP','SIGN_UP','WATCH_MORE'];
  if (!title || !safeHttpUrl(mediaUrl) || !safeHttpUrl(ctaUrl)) throw new HttpError(400,'invalid_ad','A title and valid HTTPS media and destination URLs are required');
  if (!Number.isSafeInteger(budgetCents) || budgetCents < 100 || budgetCents > 100000000 || !Number.isSafeInteger(bidCents) || bidCents < 1) throw new HttpError(400,'invalid_budget','Budget or bid is outside the allowed range');
  if (!['IMAGE','VIDEO'].includes(b.mediaType) || !ctas.includes(b.ctaType) || !placements.includes(b.placement) || !['CPM','CPC'].includes(b.pricing)) throw new HttpError(400,'invalid_ad_options','Unsupported media, CTA, placement or pricing option');
  const id = growthId('ad');
  const audience = b.targetAudience && typeof b.targetAudience === 'object' && !Array.isArray(b.targetAudience) ? b.targetAudience : {};
  const ageMin = Number(audience.ageMin ?? 18), ageMax = Number(audience.ageMax ?? 65);
  if (!Number.isInteger(ageMin) || !Number.isInteger(ageMax) || ageMin < 18 || ageMax > 100 || ageMin > ageMax) throw new HttpError(400,'invalid_audience','Audience age range must be valid and 18+');
  await run(env, 'INSERT INTO ads (id,advertiser_id,title,description,media_url,media_type,cta_type,cta_url,target_audience_json,budget_cents,bid_cents,pricing,placement,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id,user.id,title,description,mediaUrl,b.mediaType,b.ctaType,ctaUrl,JSON.stringify({...audience,ageMin,ageMax}),budgetCents,bidCents,b.pricing,b.placement,'PENDING_REVIEW',now(),now());
  await growthAudit(env,user.id,'AD_SUBMITTED','AD',id,{placement:b.placement,budgetCents});
  return json({ad:{id,status:'PENDING_REVIEW',title,placement:b.placement,budgetCents}},201);
}
async function listMyAds(request, env) {
  const user=await requireUser(request,env);
  const rows=await all(env,'SELECT id,title,description,media_url,media_type,cta_type,cta_url,budget_cents,spent_cents,bid_cents,pricing,placement,status,start_at,end_at,impressions,clicks,created_at,updated_at FROM ads WHERE advertiser_id=? ORDER BY created_at DESC LIMIT 100',user.id);
  return json({ads:rows});
}
async function adEvent(request,env,params,eventType) {
  const user=await requireUser(request,env), id=params.id;
  const ad=await one(env,'SELECT id,status,placement,target_audience_json,budget_cents,spent_cents FROM ads WHERE id=?',id);
  if(!ad || ad.status!=='ACTIVE') throw new HttpError(404,'ad_unavailable','This ad is not available');
  const body=await request.json().catch(()=>({}));
  const key=String(body.idempotencyKey ?? request.headers.get('idempotency-key') ?? '').trim();
  if(!/^[A-Za-z0-9._:-]{12,128}$/.test(key)) throw new HttpError(400,'idempotency_required','A unique idempotency key is required');
  const placement=String(body.placement ?? ad.placement).toUpperCase();
  if(!adPlacementList(ad).includes(placement)) throw new HttpError(400,'placement_mismatch','Ad placement does not match');
  const existing=await one(env,'SELECT id FROM ad_events WHERE idempotency_key=?',key);
  if(existing) return json({recorded:true,duplicate:true});
  const eventId=growthId('evt');
  const cost=eventType==='IMPRESSION'? (await one(env,'SELECT pricing,bid_cents FROM ads WHERE id=?',id)) : null;
  const charge=eventType==='IMPRESSION' && cost?.pricing==='CPM' ? Math.max(1,Math.ceil(Number(cost.bid_cents)/1000)) : 0;
  if(eventType==='CLICK' && (await one(env,'SELECT pricing,bid_cents FROM ads WHERE id=?',id))?.pricing==='CPC') {
    const row=await one(env,'SELECT bid_cents FROM ads WHERE id=?',id);
    // CPC click accounting is recorded; spend is capped by the campaign budget.
    const cents=Number(row?.bid_cents??0);
    const spent=Number(ad.spent_cents??0);
    if(spent+cents>Number(ad.budget_cents)) throw new HttpError(409,'budget_exhausted','Campaign budget has been reached');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO ad_events (id,ad_id,user_id,event_type,placement,idempotency_key,created_at) VALUES (?,?,?,?,?,?,?)').bind(eventId,id,user.id,eventType,placement,key,now()),
      env.DB.prepare('UPDATE ads SET clicks=clicks+1,spent_cents=spent_cents+?,updated_at=? WHERE id=? AND spent_cents+?<=budget_cents').bind(cents,now(),id,cents)
    ]);
    await growthAudit(env,user.id,'AD_CLICK','AD',id,{cents});
    return json({recorded:true});
  }
  if(charge>0 && Number(ad.spent_cents)+charge>Number(ad.budget_cents)) throw new HttpError(409,'budget_exhausted','Campaign budget has been reached');
  const statements=[env.DB.prepare('INSERT INTO ad_events (id,ad_id,user_id,event_type,placement,idempotency_key,created_at) VALUES (?,?,?,?,?,?,?)').bind(eventId,id,user.id,eventType,placement,key,now())];
  if(eventType==='IMPRESSION') statements.push(env.DB.prepare('UPDATE ads SET impressions=impressions+1,spent_cents=spent_cents+?,updated_at=? WHERE id=? AND spent_cents+?<=budget_cents').bind(charge,now(),id,charge));
  else if(eventType==='CLICK') statements.push(env.DB.prepare('UPDATE ads SET clicks=clicks+1,updated_at=? WHERE id=?').bind(now(),id));
  else statements.push(env.DB.prepare('SELECT 1'));
  await env.DB.batch(statements);
  await growthAudit(env,user.id,'AD_'+eventType,'AD',id,{placement,charge});
  return json({recorded:true,chargeCents:charge});
}
async function reportAd(request,env,params) {
  const user=await requireUser(request,env), b=await request.json().catch(()=>({}));
  const reasons=['IRRELEVANT','OFFENSIVE','SPAM','MISLEADING'];
  if(!reasons.includes(b.reason)) throw new HttpError(400,'invalid_reason','Choose a valid report reason');
  const ad=await one(env,'SELECT id FROM ads WHERE id=?',params.id);
  if(!ad) throw new HttpError(404,'ad_not_found','Ad not found');
  await run(env,'INSERT OR IGNORE INTO ad_reports (id,ad_id,user_id,reason,details,created_at) VALUES (?,?,?,?,?,?)',growthId('adr'),params.id,user.id,b.reason,String(b.details??'').slice(0,500),now());
  await growthAudit(env,user.id,'AD_REPORTED','AD',params.id,{reason:b.reason});
  return json({reported:true});
}
async function hideAd(request,env,params) {
  const user=await requireUser(request,env), b=await request.json().catch(()=>({}));
  const key=String(b.idempotencyKey??'').trim();
  if(!/^[A-Za-z0-9._:-]{12,128}$/.test(key)) throw new HttpError(400,'idempotency_required','A unique idempotency key is required');
  await run(env,'INSERT OR IGNORE INTO ad_events (id,ad_id,user_id,event_type,placement,idempotency_key,created_at) SELECT ?,id,?,?,placement,?,? FROM ads WHERE id=?',
    growthId('evt'),params.id,user.id,'HIDE',key,now(),params.id);
  return json({hidden:true});
}
async function createBoost(request,env) {
  const user=await requireUser(request,env), b=await request.json().catch(()=>({}));
  const postId=String(b.postId??'').trim(), goal=String(b.goal??'PROFILE_VISITS');
  const dailyBudget=Number(b.dailyBudgetCents), days=Number(b.days??7);
  if(!postId || !['PROFILE_VISITS','WEBSITE_CLICKS','MESSAGES'].includes(goal) || !Number.isSafeInteger(dailyBudget) || dailyBudget<200 || dailyBudget>10000000 || !Number.isInteger(days) || days<1 || days>30) throw new HttpError(400,'invalid_boost','Boost goal, daily budget or duration is invalid');
  const post=await one(env,'SELECT id,image_key,media_type,caption FROM posts WHERE id=? AND user_id=? AND deleted_at IS NULL',postId,user.id);
  if(!post) throw new HttpError(404,'post_not_found','Only your own published post can be boosted');
  const adId=growthId('ad'), boostId=growthId('boost');
  const mediaUrl=new URL('/media/'+post.image_key, new URL(request.url).origin).toString();
  const budgetCents=dailyBudget*days;
  const createdAt=now();
  const audience={type:'AUTOMATIC'};
  await env.DB.batch([
    env.DB.prepare('INSERT INTO ads (id,advertiser_id,title,description,media_url,media_type,cta_type,cta_url,target_audience_json,budget_cents,bid_cents,pricing,placement,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(adId,user.id,'Promoted post',post.caption??null,mediaUrl,String(post.media_type).toLowerCase()==='video'?'VIDEO':'IMAGE',goal==='WEBSITE_CLICKS'?'LEARN_MORE':goal==='MESSAGES'?'SIGN_UP':'WATCH_MORE',new URL('/profile/'+encodeURIComponent(user.username),new URL(request.url).origin).toString(),JSON.stringify(audience),budgetCents,10,'CPM','FEED','PENDING_REVIEW',createdAt,createdAt),
    env.DB.prepare('INSERT INTO boost_campaigns (id,ad_id,owner_id,goal,daily_budget_cents,status,created_at) VALUES (?,?,?,?,?,?,?)').bind(boostId,adId,user.id,goal,dailyBudget,'PENDING_REVIEW',createdAt),
    env.DB.prepare("INSERT INTO boosts (id,user_id,target_type,target_id,goal,audience_json,budget_cents,spent_cents,duration_days,estimated_reach_min,estimated_reach_max,actual_reach,status,ad_id,created_at) VALUES (?,?, 'POST', ?, ?, ?, ?, 0, ?, 0, 0, 0, 'DRAFT', ?, ?)")
      .bind(boostId,user.id,postId,goal==='WEBSITE_CLICKS'?'WEBSITE_VISITS':goal,JSON.stringify(audience),budgetCents,days,adId,createdAt),
  ]);
  await growthAudit(env,user.id,'BOOST_SUBMITTED','BOOST',boostId,{postId,dailyBudgetCents:dailyBudget,days});
  return json({boost:{id:boostId,adId,status:'PENDING_REVIEW',dailyBudgetCents:dailyBudget,totalBudgetCents:budgetCents}},201);
}
async function translateText(request,env) {
  const user=await requireUser(request,env), b=await request.json().catch(()=>({}));
  const textValue=String(b.text??'').trim(), target=String(b.targetLanguage??'').trim().toLowerCase(), source=String(b.sourceLanguage??'auto').trim().toLowerCase();
  if(!textValue || textValue.length>5000 || !/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(target) || (source!=='auto'&&!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(source))) throw new HttpError(400,'invalid_translation','Text (up to 5000 characters) and valid language codes are required');
  const cacheKey=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source+'|'+target+'|'+textValue)).then(x=>[...new Uint8Array(x)].map(v=>v.toString(16).padStart(2,'0')).join(''));
  const cached=await one(env,'SELECT translated_text FROM translation_cache WHERE cache_key=?',cacheKey);
  if(cached) return json({translatedText:cached.translated_text,sourceLanguage:source,targetLanguage:target,cached:true});
  if(!env.GOOGLE_TRANSLATE_API_KEY) throw new HttpError(503,'translation_unconfigured','Translation provider is not configured');
  const response=await fetch('https://translation.googleapis.com/language/translate/v2?key='+encodeURIComponent(env.GOOGLE_TRANSLATE_API_KEY),{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({q:textValue,source:source==='auto'?undefined:source,target,format:'text'})
  });
  const result=await response.json().catch(()=>null);
  const translated=result?.data?.translations?.[0]?.translatedText;
  if(!response.ok || !translated) throw new HttpError(502,'translation_failed','Translation provider could not complete this request');
  await run(env,'INSERT OR REPLACE INTO translation_cache (cache_key,source_language,target_language,translated_text,created_at) VALUES (?,?,?,?,?)',cacheKey,source,target,translated,now());
  return json({translatedText:translated,sourceLanguage:result.data.translations[0].detectedSourceLanguage??source,targetLanguage:target,cached:false});
}
async function translateTextBatch(request, env) {
  await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const texts = Array.isArray(body.texts) ? body.texts.map((value) => String(value ?? '').trim()) : [];
  const target = String(body.targetLanguage ?? '').trim().toLowerCase();
  const source = String(body.sourceLanguage ?? 'en').trim().toLowerCase();
  if (!texts.length || texts.length > 40 || texts.some((value) => !value || value.length > 1200) ||
      texts.reduce((sum, value) => sum + value.length, 0) > 5000 ||
      !LANG_CODE.test(target) || !LANG_CODE.test(source)) {
    throw new HttpError(400, 'invalid_translation_batch', 'Send 1–40 short texts and valid source and target language codes.');
  }
  const keys = await Promise.all(texts.map(async (value) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source + '|' + target + '|' + value));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }));
  const cached = await Promise.all(keys.map((key) => one(env, 'SELECT translated_text FROM translation_cache WHERE cache_key=?', key)));
  const missingIndexes = cached.map((row, index) => row ? -1 : index).filter((index) => index >= 0);
  const translated = cached.map((row) => row?.translated_text ?? '');
  if (missingIndexes.length) {
    if (!env.GOOGLE_TRANSLATE_API_KEY) throw new HttpError(503, 'translation_unconfigured', 'Translation provider is not configured');
    const response = await fetch('https://translation.googleapis.com/language/translate/v2?key=' + encodeURIComponent(env.GOOGLE_TRANSLATE_API_KEY), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ q: missingIndexes.map((index) => texts[index]), source, target, format: 'text' }),
    });
    const result = await response.json().catch(() => null);
    const rows = result?.data?.translations;
    if (!response.ok || !Array.isArray(rows) || rows.length !== missingIndexes.length) {
      throw new HttpError(502, 'translation_failed', 'Translation provider could not complete this batch');
    }
    const createdAt = now();
    const writes = [];
    rows.forEach((row, offset) => {
      const index = missingIndexes[offset];
      const value = String(row?.translatedText ?? '');
      if (!value) throw new HttpError(502, 'translation_failed', 'Translation provider returned an empty translation');
      translated[index] = value;
      writes.push(env.DB.prepare('INSERT OR REPLACE INTO translation_cache (cache_key,source_language,target_language,translated_text,created_at) VALUES (?,?,?,?,?)')
        .bind(keys[index], source, target, value, createdAt));
    });
    if (writes.length) await env.DB.batch(writes);
  }
  return json({ translations: translated, targetLanguage: target, cached: missingIndexes.length === 0 });
}

async function listAdInsights(request,env,params) {
  const user=await requireUser(request,env);
  const ad=await one(env,'SELECT id,title,status,budget_cents,spent_cents,impressions,clicks,created_at FROM ads WHERE id=? AND advertiser_id=?',params.id,user.id);
  if(!ad) throw new HttpError(404,'ad_not_found','Campaign not found');
  const events=await all(env,'SELECT event_type,COUNT(*) AS total FROM ad_events WHERE ad_id=? GROUP BY event_type',params.id);
  return json({ad,events,ctr:ad.impressions?Number(ad.clicks)/Number(ad.impressions):0,remainingCents:Math.max(0,Number(ad.budget_cents)-Number(ad.spent_cents))});
}

/* -------------------------------------------------------------------------- */
/* Live translation (comments and captions)                                   */
/* -------------------------------------------------------------------------- */

const LIVE_TRANSLATION_TYPES = new Set(['COMMENT', 'CAPTION']);
const LANG_CODE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;

/** Google Translate v2. The key is a Worker secret; it never reaches the app. */
async function googleTranslate(env, text, source, target) {
  if (!env.GOOGLE_TRANSLATE_API_KEY) {
    throw new HttpError(503, 'translation_unconfigured', 'Translation is not configured on the server');
  }
  const params = new URLSearchParams({ q: text, target, format: 'text' });
  if (source && source !== 'auto') params.set('source', source);
  const response = await fetch(
    'https://translation.googleapis.com/language/translate/v2?key=' +
      encodeURIComponent(env.GOOGLE_TRANSLATE_API_KEY),
    { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: params }
  );
  const result = await response.json().catch(() => ({}));
  const row = result?.data?.translations?.[0];
  if (!response.ok || !row?.translatedText) {
    throw new HttpError(502, 'translation_failed', 'The translator did not answer');
  }
  return { text: row.translatedText, source: row.detectedSourceLanguage ?? source ?? 'auto' };
}

function translationSettingsPayload(row) {
  return {
    translateComments: row ? Number(row.translate_comments) === 1 : true,
    translateCaptions: row ? Number(row.translate_captions) === 1 : true,
    targetLang: row?.target_lang ?? 'en',
    showOriginal: row ? Number(row.show_original) === 1 : true,
  };
}

async function getTranslationSettings(request, env) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM user_translation_settings WHERE user_id = ?', user.id);
  return json(translationSettingsPayload(row));
}

async function saveTranslationSettings(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const existing = await one(env, 'SELECT * FROM user_translation_settings WHERE user_id = ?', user.id);
  const current = translationSettingsPayload(existing);
  const next = {
    translateComments: body.translateComments === undefined ? current.translateComments : Boolean(body.translateComments),
    translateCaptions: body.translateCaptions === undefined ? current.translateCaptions : Boolean(body.translateCaptions),
    targetLang: body.targetLang === undefined ? current.targetLang : String(body.targetLang),
    showOriginal: body.showOriginal === undefined ? current.showOriginal : Boolean(body.showOriginal),
  };
  if (!LANG_CODE.test(next.targetLang)) {
    throw new HttpError(400, 'invalid_language', 'Use a language code like en or pt-BR');
  }
  await run(
    env,
    `INSERT INTO user_translation_settings (user_id, translate_comments, translate_captions, target_lang, show_original, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET translate_comments = excluded.translate_comments, translate_captions = excluded.translate_captions, target_lang = excluded.target_lang, show_original = excluded.show_original, updated_at = excluded.updated_at`,
    user.id,
    next.translateComments ? 1 : 0,
    next.translateCaptions ? 1 : 0,
    next.targetLang,
    next.showOriginal ? 1 : 0,
    now()
  );
  return json({ saved: true, ...next });
}

/** POST /api/live/:id/translations — one comment or caption. */
async function translateLiveText(request, env, params) {
  await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text ?? '').trim();
  if (!text || text.length > 2000) {
    throw new HttpError(400, 'invalid_text', 'Text must be 1 to 2000 characters');
  }
  const type = String(body.type ?? 'COMMENT').toUpperCase();
  if (!LIVE_TRANSLATION_TYPES.has(type)) {
    throw new HttpError(400, 'invalid_type', 'Type must be COMMENT or CAPTION');
  }
  const target = String(body.targetLang ?? body.target_lang ?? 'en');
  if (!LANG_CODE.test(target)) {
    throw new HttpError(400, 'invalid_language', 'Use a language code like en or pt-BR');
  }
  const commentId = body.commentId ?? body.comment_id ?? null;

  const cached = commentId
    ? await one(
        env,
        'SELECT * FROM live_translations WHERE live_id = ? AND comment_id = ? AND target_lang = ? LIMIT 1',
        params.id,
        String(commentId),
        target
      )
    : await one(
        env,
        'SELECT * FROM live_translations WHERE live_id = ? AND original_text = ? AND target_lang = ? AND comment_id IS NULL LIMIT 1',
        params.id,
        text,
        target
      );
  if (cached) return json({ translation: cached, cached: true });

  const result = await googleTranslate(env, text, String(body.sourceLang ?? body.source_lang ?? 'auto'), target);
  const id = crypto.randomUUID();
  await run(
    env,
    'INSERT OR IGNORE INTO live_translations (id, live_id, original_text, translated_text, source_lang, target_lang, type, comment_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    id,
    params.id,
    text,
    result.text,
    result.source,
    target,
    type,
    commentId ? String(commentId) : null,
    now()
  );
  const row = commentId
    ? await one(env, 'SELECT * FROM live_translations WHERE live_id = ? AND comment_id = ? AND target_lang = ?', params.id, String(commentId), target)
    : await one(env, 'SELECT * FROM live_translations WHERE live_id = ? AND original_text = ? AND target_lang = ? AND comment_id IS NULL', params.id, text, target);
  return json({ translation: row ?? null, cached: false });
}

/** GET /api/live/:id/translations?target=en&type=COMMENT */
async function listLiveTranslations(request, env, params) {
  await requireUser(request, env);
  const url = new URL(request.url);
  const target = String(url.searchParams.get('target') ?? 'en');
  if (!LANG_CODE.test(target)) throw new HttpError(400, 'invalid_language', 'Bad target language');
  const type = url.searchParams.get('type');
  const rows = type
    ? await all(
        env,
        'SELECT * FROM live_translations WHERE live_id = ? AND target_lang = ? AND type = ? ORDER BY created_at DESC LIMIT 200',
        params.id,
        target,
        type.toUpperCase()
      )
    : await all(
        env,
        'SELECT * FROM live_translations WHERE live_id = ? AND target_lang = ? ORDER BY created_at DESC LIMIT 200',
        params.id,
        target
      );
  return json({ translations: rows });
}


async function advertiserCheckout(request,env) {
  const user=await requireUser(request,env);
  return createAdvertiserCheckout(request,env,user);
}
function adPlacementList(row) {
  let data = {};
  try { data = JSON.parse(String(row?.target_audience_json || '{}')); } catch {}
  const allowed = ['FEED', 'REELS', 'STORY', 'EXPLORE'];
  const list = Array.isArray(data?.placements)
    ? [...new Set(data.placements.map((value) => String(value).toUpperCase()).filter((value) => allowed.includes(value)))]
    : [];
  return list.length ? list : [String(row?.placement ?? '').toUpperCase()].filter((value) => allowed.includes(value));
}
async function requirePlatformAdsAdmin(request, env) {
  const moderator = await requireModerator(request, env);
  if (normalizedEmail(moderator.email) !== ADMIN_EMAIL) throw new HttpError(403, 'admin_required', 'Only the platform administrator can manage Esogram advertisements');
  return moderator;
}
async function listPlatformAds(request, env) {
  await requirePlatformAdsAdmin(request, env);
  const rows = await all(env, "SELECT id,title,description,media_url,media_type,cta_type,cta_url,placement,target_audience_json,status,start_at,end_at,impressions,clicks,created_at,updated_at,advertiser_label,advertiser_avatar_key FROM ads WHERE source='PLATFORM' ORDER BY created_at DESC LIMIT 100");
  return json({ ads: rows.map(row => ({...row, placements: adPlacementList(row), advertiser_label: row.advertiser_label || 'Esogram', advertiser_avatar_url: row.advertiser_avatar_key ? mediaUrl(request, row.advertiser_avatar_key, env) : null, ctr: Number(row.impressions) ? Number(row.clicks)/Number(row.impressions) : 0})) });
}
async function createPlatformAd(request, env) {
  const admin = await requirePlatformAdsAdmin(request, env);
  const body = await request.json().catch(() => ({}));
  const title = String(body.title ?? '').trim().slice(0, 100);
  const description = String(body.description ?? '').trim().slice(0, 1500) || null;
  const mediaKey = String(body.mediaKey ?? '').trim();
  const mediaType = String(body.mediaType ?? '').toUpperCase();
  const ctaUrl = String(body.ctaUrl ?? '').trim();
  const ctaType = String(body.ctaType ?? 'LEARN_MORE').toUpperCase();
  const requestedPlacements = Array.isArray(body.placements)
    ? body.placements
    : body.placement ? [body.placement] : ['REELS'];
  const placements = [...new Set(requestedPlacements.map((value) => String(value).toUpperCase()))];
  const placement = placements.includes('REELS') ? 'REELS' : placements[0] || '';
  const startAt = body.startAt ? String(body.startAt) : now();
  const endAt = body.endAt ? String(body.endAt) : null;
  const advertiserLabel = String(body.advertiserLabel ?? body.advertiser_label ?? 'Esogram').trim().slice(0, 60) || 'Esogram';
  const advertiserAvatarKey = String(body.advertiserAvatarKey ?? body.advertiser_avatar_key ?? '').trim() || null;
  if (!title || !mediaKey || !['IMAGE','VIDEO'].includes(mediaType) || !safeHttpUrl(ctaUrl)) throw new HttpError(400, 'invalid_platform_ad', 'Title, uploaded media and a valid HTTPS destination are required');
  if (!placements.length || placements.some((value) => !['REELS','FEED'].includes(value)) || !['LEARN_MORE','SHOP_NOW','INSTALL_APP','SIGN_UP','WATCH_MORE'].includes(ctaType)) throw new HttpError(400, 'invalid_platform_ad_options', 'Choose a supported placement and button');
  if (!mediaKey.startsWith('post/'+admin.id+'/')) throw new HttpError(400, 'invalid_media_key', 'Upload this advert media from the admin account first');
  if (advertiserAvatarKey) {
    if (!advertiserAvatarKey.startsWith('post/'+admin.id+'/')) throw new HttpError(400, 'invalid_logo_key', 'Upload this advertiser logo from the admin account first');
    const logoObject = await env.FILES.head(advertiserAvatarKey);
    if (!logoObject || !String(logoObject.httpMetadata?.contentType ?? '').startsWith('image/')) throw new HttpError(400, 'logo_missing', 'The uploaded advertiser logo was not found in R2');
  }
  const mediaObject = await env.FILES.head(mediaKey);
  if (!mediaObject) throw new HttpError(400, 'media_missing', 'The uploaded advert media was not found in R2');
  const contentType = String(mediaObject.httpMetadata?.contentType ?? '');
  if (mediaType === 'VIDEO' ? !contentType.startsWith('video/') : !contentType.startsWith('image/')) throw new HttpError(400, 'media_type_mismatch', 'The uploaded media type does not match your selection');
  if (endAt && (!Number.isFinite(Date.parse(endAt)) || Date.parse(endAt) <= Date.parse(startAt))) throw new HttpError(400, 'invalid_schedule', 'End date must be after the start date');
  if (!Number.isFinite(Date.parse(startAt))) throw new HttpError(400, 'invalid_schedule', 'Start date is invalid');
  const id = growthId('ad');
  const moderation = await inspectR2Media(env, mediaKey, mediaType === 'VIDEO' ? 'video/mp4' : 'image/jpeg');
  if (moderation.decision !== 'approved') {
    await saveAiModerationItem(env, {
      userId: admin.id,
      contentType: 'sponsored_ad',
      contentId: id,
      mediaKey,
      previewKey: null,
      mediaType: mediaType === 'VIDEO' ? 'video' : 'image',
      result: moderation,
    });
    throw new HttpError(422, 'ad_media_moderation', 'Sponsored media must pass AI moderation before it can be delivered.');
  }
  const mediaUrl = new URL('/media/'+mediaKey, new URL(request.url).origin).toString();
  const createdAt = now();
  await run(env, "INSERT INTO ads (id,advertiser_id,title,description,media_url,media_type,cta_type,cta_url,target_audience_json,budget_cents,bid_cents,pricing,placement,status,start_at,end_at,created_at,updated_at,source,advertiser_label,advertiser_avatar_key,media_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", id, admin.id, title, description, mediaUrl, mediaType, ctaType, ctaUrl, JSON.stringify({type:'ALL_ADULTS',ageMin:18,placements}), 1000000000, 1, 'CPM', placement, 'ACTIVE', startAt, endAt, createdAt, createdAt, 'PLATFORM', advertiserLabel, advertiserAvatarKey, mediaKey);
  await growthAudit(env, admin.id, 'PLATFORM_AD_CREATED', 'AD', id, {placement, placements, mediaType});
  return json({ad:{id,title,placement,placements,status:'ACTIVE',advertiser_label:advertiserLabel}},201);
}
async function updatePlatformAd(request, env, params) {
  const admin = await requirePlatformAdsAdmin(request, env);
  const body = await request.json().catch(() => ({}));
  const ad = await one(env, "SELECT id,title,description,media_url,media_type,media_key,cta_type,cta_url,placement,target_audience_json,status,advertiser_label,advertiser_avatar_key FROM ads WHERE id=? AND source='PLATFORM'", params.id);
  if (!ad) throw new HttpError(404, 'ad_not_found', 'Platform advert not found');
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
  const hasAny = (...keys) => keys.some(has);

  let status = String(ad.status || 'ACTIVE').toUpperCase();
  if (has('status')) {
    status = String(body.status ?? '').toUpperCase();
    if (!['ACTIVE','PAUSED','ENDED'].includes(status)) throw new HttpError(400, 'invalid_status', 'Choose ACTIVE, PAUSED or ENDED');
  }

  let title = String(ad.title ?? '');
  if (has('title')) {
    title = String(body.title ?? '').trim().slice(0, 100);
    if (!title) throw new HttpError(400, 'invalid_platform_ad', 'A title is required');
  }

  let description = ad.description ?? null;
  if (has('description')) description = String(body.description ?? '').trim().slice(0, 1500) || null;

  let ctaUrl = String(ad.cta_url ?? '');
  if (hasAny('ctaUrl', 'cta_url')) {
    ctaUrl = String(body.ctaUrl ?? body.cta_url ?? '').trim();
    if (!safeHttpUrl(ctaUrl)) throw new HttpError(400, 'invalid_platform_ad', 'A valid HTTPS destination is required');
  }

  let ctaType = String(ad.cta_type ?? 'LEARN_MORE').toUpperCase();
  if (hasAny('ctaType', 'cta_type')) {
    ctaType = String(body.ctaType ?? body.cta_type ?? 'LEARN_MORE').toUpperCase();
    if (!['LEARN_MORE','SHOP_NOW','INSTALL_APP','SIGN_UP','WATCH_MORE'].includes(ctaType)) {
      throw new HttpError(400, 'invalid_platform_ad_options', 'Choose a supported button');
    }
  }

  let placements = adPlacementList(ad).filter((value) => ['REELS','FEED'].includes(value));
  if (hasAny('placements', 'placement')) {
    const requested = Array.isArray(body.placements)
      ? body.placements
      : body.placement ? [body.placement] : [];
    placements = [...new Set(requested.map((value) => String(value).toUpperCase()))];
    if (!placements.length || placements.some((value) => !['REELS','FEED'].includes(value))) {
      throw new HttpError(400, 'invalid_platform_ad_options', 'Choose Reels, Home Feed, or both');
    }
  }
  if (!placements.length) placements = ['REELS'];
  const placement = placements.includes('REELS') ? 'REELS' : placements[0];

  let advertiserLabel = String(ad.advertiser_label ?? '').trim().slice(0, 60) || 'Esogram';
  if (hasAny('advertiserLabel', 'advertiser_label')) {
    advertiserLabel = String(body.advertiserLabel ?? body.advertiser_label ?? '').trim().slice(0, 60) || 'Esogram';
  }

  let advertiserAvatarKey = ad.advertiser_avatar_key ?? null;
  if (hasAny('advertiserAvatarKey', 'advertiser_avatar_key')) {
    advertiserAvatarKey = String(body.advertiserAvatarKey ?? body.advertiser_avatar_key ?? '').trim() || null;
    if (advertiserAvatarKey) {
      if (!advertiserAvatarKey.startsWith('post/' + admin.id + '/')) {
        throw new HttpError(400, 'invalid_logo_key', 'Upload this advertiser logo from the admin account first');
      }
      const logoObject = await env.FILES.head(advertiserAvatarKey);
      if (!logoObject || !String(logoObject.httpMetadata?.contentType ?? '').startsWith('image/')) {
        throw new HttpError(400, 'logo_missing', 'The uploaded advertiser logo was not found in R2');
      }
    }
  }

  const previousMediaKey = String(ad.media_key ?? '');
  let mediaKey = previousMediaKey.trim();
  let mediaType = String(ad.media_type ?? '').toUpperCase();
  let storedMediaUrl = String(ad.media_url ?? '');
  if (hasAny('mediaKey', 'media_key')) {
    mediaKey = String(body.mediaKey ?? body.media_key ?? '').trim();
    const requestedMediaType = String(body.mediaType ?? body.media_type ?? mediaType).toUpperCase();
    if (!mediaKey || !['IMAGE','VIDEO'].includes(requestedMediaType)) {
      throw new HttpError(400, 'invalid_platform_ad', 'Uploaded media and its type are required');
    }
    mediaType = requestedMediaType;
    if (!mediaKey.startsWith('post/' + admin.id + '/')) {
      throw new HttpError(400, 'invalid_media_key', 'Upload this advert media from the admin account first');
    }
    const mediaObject = await env.FILES.head(mediaKey);
    if (!mediaObject) throw new HttpError(400, 'media_missing', 'The uploaded advert media was not found in R2');
    const contentType = String(mediaObject.httpMetadata?.contentType ?? '');
    if (mediaType === 'VIDEO' ? !contentType.startsWith('video/') : !contentType.startsWith('image/')) {
      throw new HttpError(400, 'media_type_mismatch', 'The uploaded media type does not match your selection');
    }
    const moderation = await inspectR2Media(env, mediaKey, mediaType === 'VIDEO' ? 'video/mp4' : 'image/jpeg');
    if (moderation.decision !== 'approved') {
      await saveAiModerationItem(env, {
        userId: admin.id,
        contentType: 'sponsored_ad',
        contentId: params.id,
        mediaKey,
        previewKey: null,
        mediaType: mediaType === 'VIDEO' ? 'video' : 'image',
        result: moderation,
      });
      throw new HttpError(422, 'ad_media_moderation', 'Sponsored media must pass AI moderation before it can be delivered.');
    }
    storedMediaUrl = new URL('/media/' + mediaKey, new URL(request.url).origin).toString();
  }

  let targetAudience = {};
  try { targetAudience = JSON.parse(String(ad.target_audience_json || '{}')); } catch {}
  if (!targetAudience || typeof targetAudience !== 'object' || Array.isArray(targetAudience)) targetAudience = {};
  const updatedAt = now();
  await run(
    env,
    'UPDATE ads SET title=?,description=?,media_url=?,media_type=?,cta_type=?,cta_url=?,target_audience_json=?,placement=?,status=?,updated_at=?,advertiser_label=?,advertiser_avatar_key=?,media_key=? WHERE id=? AND source=?',
    title,
    description,
    storedMediaUrl,
    mediaType,
    ctaType,
    ctaUrl,
    JSON.stringify({ ...targetAudience, placements }),
    placement,
    status,
    updatedAt,
    advertiserLabel,
    advertiserAvatarKey,
    mediaKey,
    params.id,
    'PLATFORM'
  );
  await growthAudit(env, admin.id, 'PLATFORM_AD_UPDATED', 'AD', params.id, {
    status,
    placement,
    placements,
    mediaChanged: mediaKey !== previousMediaKey,
  });
  return json({
    updated: true,
    id: params.id,
    status,
    title,
    description,
    cta_url: ctaUrl,
    cta_type: ctaType,
    placement,
    placements,
    advertiser_label: advertiserLabel,
    advertiser_avatar_key: advertiserAvatarKey,
    media_url: storedMediaUrl,
    media_type: mediaType,
  });
}
async function deletePlatformAd(request, env, params) {
  const admin = await requirePlatformAdsAdmin(request, env);
  const ad = await one(env, "SELECT id,media_key FROM ads WHERE id=? AND source='PLATFORM'", params.id);
  if (!ad) throw new HttpError(404, 'ad_not_found', 'Platform advert not found');
  await run(env, "UPDATE ads SET status='PAUSED',updated_at=? WHERE id=? AND source='PLATFORM'", now(), params.id);
  if (ad.media_key && ad.media_key.startsWith('post/'+admin.id+'/')) await env.FILES.delete(ad.media_key);
  await env.DB.batch([env.DB.prepare('DELETE FROM ad_events WHERE ad_id=?').bind(params.id), env.DB.prepare('DELETE FROM ad_reports WHERE ad_id=?').bind(params.id), env.DB.prepare("DELETE FROM ads WHERE id=? AND source='PLATFORM'").bind(params.id)]);
  await growthAudit(env, admin.id, 'PLATFORM_AD_DELETED', 'AD', params.id);
  return json({deleted:true,id:params.id});
}
async function deliverAds(request,env) {
  const viewer=await requireUser(request,env), url=new URL(request.url);
  const placement=String(url.searchParams.get('placement')||'FEED').toUpperCase();
  if(!['FEED','REELS','STORY','EXPLORE'].includes(placement)) throw new HttpError(400,'invalid_placement','Unsupported ad placement');
  const staff=await isStaffAccount(env,viewer.email);
  const settings=await adSettingsFor(env,viewer.id);
  // Premium accounts never receive ads. Staff still receive them for monitoring.
  if(!staff && Boolean(settings?.hide_ads)) return json({ads:[]});
  const hidden=new Set(staff?[]:adList(settings?.hidden_ads));
  const rows=await all(env,`SELECT a.id,a.title,a.description,a.media_url,a.media_type,a.cta_type,a.cta_url,a.placement,a.target_audience_json,a.pricing,a.bid_cents,a.source,
      a.advertiser_label,a.advertiser_avatar_key AS advertiser_logo_key,CASE WHEN a.source='PLATFORM' THEN NULL ELSE u.username END AS advertiser_username

    FROM ads a LEFT JOIN advertiser_payments p ON p.ad_id=a.id AND p.status='paid'
    LEFT JOIN users u ON u.id=a.advertiser_id
    WHERE a.status='ACTIVE' AND (a.source='PLATFORM' OR (p.id IS NOT NULL AND a.advertiser_id<>?))
      AND (a.start_at IS NULL OR a.start_at<=?) AND (a.end_at IS NULL OR a.end_at>?)
      AND a.spent_cents<a.budget_cents
    ORDER BY CASE WHEN a.source='PLATFORM' THEN 0 ELSE 1 END,a.created_at ASC LIMIT 200`,viewer.id,now(),now());
  return json({ads:rows.filter(a=>adPlacementList(a).includes(placement)&&!hidden.has(a.id)).slice(0,20).map(a=>{
    const label=String(a.advertiser_label||'').trim();
    const username=String(a.advertiser_username||'').trim();
    // Only the uploaded advert logo is shown. Never join the moderator's or
    // advertiser's personal profile picture into a sponsored card.
    const logoUrl=a.advertiser_logo_key?mediaUrl(request,a.advertiser_logo_key,env):null;
    const ad={...a};
    delete ad.target_audience_json;
    return {
      ...ad,
      sponsored:true,
      advertiser_label:a.source==='PLATFORM'?(label||'Esogram'):(username||label||'Advertiser'),
      advertiser_username:a.advertiser_username||null,
      advertiser_logo_url:logoUrl,
      advertiser_avatar_url:logoUrl,
      identity_label:'Sponsored',
    };
  })});
}
/* -------------------------------------------------------------------------- */
/* AdMob client events, coins, rewards and settings                            */
/* -------------------------------------------------------------------------- */

const AD_TYPES = new Set(['BANNER', 'INTERSTITIAL', 'REWARDED', 'NATIVE']);
const AD_PLACEMENTS = new Set([
  'feed',
  'reels',
  'publish',
  'live_end',
  'profile',
  'shop',
  'stories',
  'camera',
  'live',
  'ai_studio',
]);
const AD_REWARD_TYPES = new Set(['COINS', 'AI_GENERATION']);
const AD_DAILY_REWARD_LIMIT = 5;

function adList(value) {
  try {
    const rows = JSON.parse(String(value ?? '[]'));
    return Array.isArray(rows) ? rows.map((row) => String(row)).slice(0, 200) : [];
  } catch {
    return [];
  }
}

async function adSettingsFor(env, userId) {
  await run(
    env,
    "INSERT OR IGNORE INTO ad_settings (user_id, personalized_ads, hide_ads, muted_advertisers, hidden_ads, updated_at) VALUES (?,1,0,'[]','[]',?)",
    userId,
    now()
  );
  return one(env, 'SELECT * FROM ad_settings WHERE user_id = ?', userId);
}

async function coinsFor(env, userId) {
  await run(
    env,
    'INSERT OR IGNORE INTO user_coins (user_id, balance, total_earned, total_spent, updated_at) VALUES (?,0,0,0,?)',
    userId,
    now()
  );
  return one(env, 'SELECT * FROM user_coins WHERE user_id = ?', userId);
}

async function adCreditsFor(env, userId) {
  await run(
    env,
    'INSERT OR IGNORE INTO user_ad_credits (user_id, ai_credits, updated_at) VALUES (?,0,?)',
    userId,
    now()
  );
  return one(env, 'SELECT ai_credits FROM user_ad_credits WHERE user_id = ?', userId);
}

function mapAdSettings(row) {
  return {
    personalizedAds: Boolean(row?.personalized_ads ?? 1),
    hideAds: Boolean(row?.hide_ads),
    mutedAdvertisers: adList(row?.muted_advertisers),
    hiddenAds: adList(row?.hidden_ads),
  };
}

/** GET /api/ads/config — the ids and rules the app needs before the first ad. */
async function adConfigRoute(request, env) {
  const units = {};
  const names = {
    ADMOB_BANNER_FEED: 'bannerFeed',
    ADMOB_BANNER_PROFILE: 'bannerProfile',
    ADMOB_BANNER_SHOP: 'bannerShop',
    ADMOB_INTERSTITIAL_PUBLISH: 'interstitialPublish',
    ADMOB_INTERSTITIAL_LIVE_END: 'interstitialLiveEnd',
    ADMOB_REWARDED_AI: 'rewardedAI',
    ADMOB_REWARDED_COINS: 'rewardedCoins',
    ADMOB_NATIVE_FEED: 'nativeFeed',
    ADMOB_NATIVE_REELS: 'nativeReels',
  };
  for (const [key, name] of Object.entries(names)) {
    if (env[key]) units[name] = String(env[key]);
  }
  return json({
    units,
    placements: {
      feedEvery: 5,
      reelsEvery: 8,
      showBannerIn: ['feed', 'profile', 'shop'],
      hideBannerIn: ['live', 'reels', 'stories', 'camera'],
      interstitialMinGapMs: 3 * 60 * 1000,
    },
    rewards: [
      { type: 'COINS', amount: 50, label: '+50 Coins', unit: 'rewardedCoins' },
      { type: 'AI_GENERATION', amount: 1, label: '+1 AI Generation', unit: 'rewardedAI' },
    ],
    dailyRewardLimit: AD_DAILY_REWARD_LIMIT,
  });
}

/** POST /api/ads/impression */
async function adImpressionRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const adUnitId = String(body.adUnitId ?? body.ad_unit_id ?? '').trim().slice(0, 200);
  const placement = String(body.placement ?? '').trim().toLowerCase();
  const type = String(body.type ?? 'NATIVE').trim().toUpperCase();
  if (!adUnitId) throw new HttpError(400, 'missing_ad_unit', 'Say which ad unit was shown');
  if (!AD_PLACEMENTS.has(placement)) throw new HttpError(400, 'invalid_placement', 'Unsupported ad placement');
  if (!AD_TYPES.has(type)) throw new HttpError(400, 'invalid_ad_type', 'Unsupported ad type');
  const rewardType = AD_REWARD_TYPES.has(String(body.rewardType ?? '').toUpperCase())
    ? String(body.rewardType).toUpperCase()
    : null;
  const id = crypto.randomUUID();
  await run(
    env,
    'INSERT INTO ad_impressions (id, user_id, ad_unit_id, placement, type, reward_type, reward_amount, clicked, created_at) VALUES (?,?,?,?,?,?,?,0,?)',
    id,
    user.id,
    adUnitId,
    placement,
    type,
    rewardType,
    Math.max(0, Math.min(10000, Number(body.rewardAmount ?? 0) || 0)),
    now()
  );
  return json({ id }, 201);
}

/** POST /api/ads/click */
async function adClickRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const adUnitId = String(body.adUnitId ?? body.ad_unit_id ?? '').trim().slice(0, 200);
  const placement = String(body.placement ?? '').trim().toLowerCase();
  const type = String(body.type ?? 'NATIVE').trim().toUpperCase();
  if (!adUnitId) throw new HttpError(400, 'missing_ad_unit', 'Say which ad unit was clicked');
  if (!AD_PLACEMENTS.has(placement)) throw new HttpError(400, 'invalid_placement', 'Unsupported ad placement');
  if (!AD_TYPES.has(type)) throw new HttpError(400, 'invalid_ad_type', 'Unsupported ad type');
  const impressionId = String(body.impressionId ?? '').trim();
  if (impressionId) {
    await run(
      env,
      'UPDATE ad_impressions SET clicked = 1 WHERE id = ? AND user_id = ?',
      impressionId,
      user.id
    );
  }
  await run(
    env,
    'INSERT INTO ad_impressions (id, user_id, ad_unit_id, placement, type, reward_type, reward_amount, clicked, created_at) VALUES (?,?,?,?,?,NULL,0,1,?)',
    crypto.randomUUID(),
    user.id,
    adUnitId,
    placement,
    type,
    now()
  );
  return json({ ok: true });
}

/** POST /api/ads/reward/claim — the Worker grants the reward, not the device. */
async function adRewardClaimRoute() {
  // Client-side claims are disabled. Only AdMob's signed SSV callback grants rewards.
  return json({ error: { code: 'server_verification_required', message: 'Rewards are granted after AdMob verifies the completed advert.' } }, 410);
}

/** GET /api/ads/settings */
async function adSettingsRoute(request, env) {
  const user = await requireUser(request, env);
  const row = await adSettingsFor(env, user.id);
  return json(mapAdSettings(row));
}

/** PATCH /api/ads/settings */
async function adSettingsUpdateRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  await adSettingsFor(env, user.id);
  if (typeof body.personalizedAds === 'boolean') {
    await run(
      env,
      'UPDATE ad_settings SET personalized_ads = ?, updated_at = ? WHERE user_id = ?',
      body.personalizedAds ? 1 : 0,
      now(),
      user.id
    );
  }
  if (Array.isArray(body.hiddenAds)) {
    await run(
      env,
      'UPDATE ad_settings SET hidden_ads = ?, updated_at = ? WHERE user_id = ?',
      JSON.stringify(body.hiddenAds.map((item) => String(item)).slice(0, 200)),
      now(),
      user.id
    );
  }
  if (Array.isArray(body.mutedAdvertisers)) {
    await run(
      env,
      'UPDATE ad_settings SET muted_advertisers = ?, updated_at = ? WHERE user_id = ?',
      JSON.stringify(body.mutedAdvertisers.map((item) => String(item)).slice(0, 200)),
      now(),
      user.id
    );
  }
  const row = await one(env, 'SELECT * FROM ad_settings WHERE user_id = ?', user.id);
  return json(mapAdSettings(row));
}

/** POST /api/ads/premium/remove-ads — the ad-free entitlement for this account. */
async function adRemoveAdsRoute(request, env) {
  const user = await requireUser(request, env);
  await adSettingsFor(env, user.id);
  await run(env, 'UPDATE ad_settings SET hide_ads = 1, updated_at = ? WHERE user_id = ?', now(), user.id);
  return json({ adsRemoved: true, premiumUntil: null });
}

/** POST /api/ads/hide — hide one advert for this account only. */
async function adHideRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const adUnitId = String(body.adUnitId ?? '').trim().slice(0, 200);
  const placement = String(body.placement ?? 'feed').trim().toLowerCase();
  const row = await adSettingsFor(env, user.id);
  const hidden = adList(row?.hidden_ads);
  if (adUnitId && !hidden.includes(adUnitId)) hidden.push(adUnitId);
  await run(
    env,
    'UPDATE ad_settings SET hidden_ads = ?, updated_at = ? WHERE user_id = ?',
    JSON.stringify(hidden),
    now(),
    user.id
  );
  await run(
    env,
    'INSERT INTO ad_impressions (id, user_id, ad_unit_id, placement, type, reward_type, reward_amount, clicked, created_at) VALUES (?,?,?,?,?,NULL,0,0,?)',
    crypto.randomUUID(),
    user.id,
    adUnitId || 'unknown',
    AD_PLACEMENTS.has(placement) ? placement : 'feed',
    'NATIVE',
    now()
  );
  return json({ ok: true });
}

/** POST /api/ads/report — a reason for one ad, kept for review. */
async function adReportRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const adUnitId = String(body.adUnitId ?? '').trim().slice(0, 200);
  const placement = String(body.placement ?? 'feed').trim().toLowerCase();
  const reason = String(body.reason ?? '').trim().slice(0, 80);
  if (!adUnitId) throw new HttpError(400, 'missing_ad_unit', 'Say which ad was reported');
  if (!reason) throw new HttpError(400, 'missing_reason', 'Choose a reason');
  await run(
    env,
    'INSERT INTO admob_reports (id, user_id, ad_unit_id, placement, reason, details, created_at) VALUES (?,?,?,?,?,?,?)',
    crypto.randomUUID(),
    user.id,
    adUnitId,
    AD_PLACEMENTS.has(placement) ? placement : 'feed',
    reason,
    String(body.details ?? '').slice(0, 500) || null,
    now()
  );
  const row = await adSettingsFor(env, user.id);
  const hidden = adList(row?.hidden_ads);
  if (!hidden.includes(adUnitId)) hidden.push(adUnitId);
  await run(
    env,
    'UPDATE ad_settings SET hidden_ads = ?, updated_at = ? WHERE user_id = ?',
    JSON.stringify(hidden),
    now(),
    user.id
  );
  return json({ ok: true });
}

/** GET /api/ads/earnings — this account's ad numbers. */
async function adEarningsRoute(request, env) {
  const user = await requireUser(request, env);
  const totals = await one(
    env,
    'SELECT COUNT(*) AS impressions, COALESCE(SUM(clicked),0) AS clicks FROM ad_impressions WHERE user_id = ?',
    user.id
  );
  const rewards = await one(
    env,
    'SELECT COUNT(*) AS rewards FROM ad_rewards WHERE user_id = ?',
    user.id
  );
  const coins = await coinsFor(env, user.id);
  const credits = await adCreditsFor(env, user.id);
  const byPlacement = await all(
    env,
    'SELECT placement, COUNT(*) AS impressions, COALESCE(SUM(clicked),0) AS clicks FROM ad_impressions WHERE user_id = ? GROUP BY placement ORDER BY impressions DESC',
    user.id
  );
  const byType = await all(
    env,
    'SELECT type, COUNT(*) AS impressions FROM ad_impressions WHERE user_id = ? GROUP BY type ORDER BY impressions DESC',
    user.id
  );
  const recent = await all(
    env,
    'SELECT id, ad_unit_id, placement, type, clicked, created_at FROM ad_impressions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
    user.id
  );
  return json({
    impressions: Number(totals?.impressions ?? 0),
    clicks: Number(totals?.clicks ?? 0),
    rewards: Number(rewards?.rewards ?? 0),
    coins: Number(coins?.balance ?? 0),
    ai_credits: Number(credits?.ai_credits ?? 0),
    by_placement: byPlacement.map((row) => ({
      placement: row.placement,
      impressions: Number(row.impressions ?? 0),
      clicks: Number(row.clicks ?? 0),
    })),
    by_type: byType.map((row) => ({ type: row.type, impressions: Number(row.impressions ?? 0) })),
    recent: recent.map((row) => ({ ...row, clicked: Boolean(row.clicked) })),
    revenue: {
      available: false,
      note: env.ADMOB_PUBLISHER_ID && env.ADMOB_OAUTH_TOKEN
        ? 'AdMob keys are set. Network revenue is read from the AdMob console for the same date range.'
        : 'AdMob reporting is not connected. Set ADMOB_PUBLISHER_ID and ADMOB_OAUTH_TOKEN to read network revenue.',
    },
  });
}

async function moderationAds(request,env) {
  await requireModerator(request,env);
  const rows=await all(env,`SELECT a.id,a.advertiser_id,a.title,a.description,a.media_url,a.media_type,a.cta_type,a.cta_url,a.budget_cents,a.spent_cents,a.placement,a.status,a.created_at,u.username,u.email,
    EXISTS(SELECT 1 FROM advertiser_payments p WHERE p.ad_id=a.id AND p.status='paid') AS paid
    FROM ads a LEFT JOIN users u ON u.id=a.advertiser_id WHERE a.status IN ('PENDING_REVIEW','ACTIVE','REJECTED')
    ORDER BY CASE a.status WHEN 'PENDING_REVIEW' THEN 0 ELSE 1 END,a.created_at DESC LIMIT 100`);
  return json({ads:rows});
}
async function reviewAd(request,env,params) {
  const moderator=await requireModerator(request,env), body=await request.json().catch(()=>({}));
  const status=String(body.status||'');
  if(!['ACTIVE','REJECTED','PAUSED'].includes(status)) throw new HttpError(400,'invalid_status','Choose ACTIVE, REJECTED or PAUSED');
  const ad=await one(env,'SELECT id,advertiser_id,status FROM ads WHERE id=?',params.id);
  if(!ad) throw new HttpError(404,'ad_not_found','Ad not found');
  if(status==='ACTIVE') {
    const paid=await one(env,"SELECT id FROM advertiser_payments WHERE ad_id=? AND status='paid'",params.id);
    if(!paid) throw new HttpError(409,'payment_required','Advertiser must pay before the campaign can run');
  }
  await run(env,'UPDATE ads SET status=?,updated_at=? WHERE id=?',status,now(),params.id);
  if(status==='ACTIVE') await run(env,"UPDATE boosts SET status='ACTIVE',start_at=COALESCE(start_at,?),end_at=COALESCE(end_at,datetime(?, '+' || duration_days || ' days')) WHERE ad_id=?",now(),now(),params.id);
  else await run(env,'UPDATE boosts SET status=? WHERE ad_id=?',status==='PAUSED'?'PAUSED':'DRAFT',params.id);
  await growthAudit(env,moderator.id,'AD_'+status,'AD',params.id,{reason:String(body.reason||'').slice(0,500)});
  return json({updated:true,id:params.id,status});
3
}

/* -------------------------------------------------------------------------- */
/* AI Creator Studio                                                          */
/* -------------------------------------------------------------------------- */

const AI_DRAFT_TYPES = new Set([
  'CAPTION',
  'HASHTAGS',
  'REEL_EDIT',
  'SUBTITLES',
  'THUMBNAIL',
  'BEST_TIME',
  'AI_HOST',
]);

function parseJsonList(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function openaiRequest(env, path, body) {
  if (!env.OPENAI_API_KEY) {
    throw new HttpError(503, 'ai_unconfigured', 'The AI provider is not configured');
  }
  const response = await fetch('https://api.openai.com/v1/' + path, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + env.OPENAI_API_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const message = String(result?.error?.message ?? '');
    // A key with no credits answers 429. The user gets a plain sentence, not
    // the provider's billing link.
    if (response.status === 429 || /quota|credit|billing/i.test(message)) {
      throw new HttpError(503, 'ai_out_of_credits', 'The AI service is out of credits. Try again later.');
    }
    throw new HttpError(response.status === 401 ? 503 : 502, 'ai_provider_error', (message || 'The AI provider refused this request').slice(0, 300));
  }
  return result;
}

/**
 * Free text from Cloudflare Workers AI.
 *
 * The OpenAI key on this deployment can run out of credits. Text tools then use
 * the Workers AI binding, so captions and hashtags keep working.
 */
async function workersAiText(env, system, prompt, maxTokens = 500) {
  if (!env.AI) return null;
  try {
    const result = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      max_tokens: maxTokens,
    });
    const text = result?.response;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

async function openaiCharacterImage(env, prompt) {
  let failure = null;
  try {
    const result = await openaiRequest(env, 'images/generations', {
      model: 'gpt-image-2.6-flare',
      prompt: String(prompt).slice(0, 1800),
      n: 1,
      size: '1024x1024',
      quality: 'medium',
      output_format: 'jpeg',
      output_compression: 88,
    });
    const base64 = result?.data?.[0]?.b64_json;
    if (typeof base64 !== 'string' || !base64) {
      throw new HttpError(502, 'ai_image_empty_result', 'The AI provider returned no image.');
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch (error) {
    failure = error;
  }
  // The Worker already has a Workers AI binding; use it as a fallback if the
  // OpenAI image model is unavailable, unverified, or out of credits.
  if (env.AI) {
    try {
      const result = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
        prompt: String(prompt).slice(0, 1000),
        steps: 4,
      });
      const base64 = result?.image;
      if (typeof base64 === 'string' && base64) {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return bytes;
      }
    } catch {
      // Preserve the useful OpenAI error if both image providers fail.
    }
  }
  throw failure ?? new HttpError(502, 'ai_image_empty_result', 'The AI provider returned no image.');
}

async function openaiText(env, system, prompt, maxTokens = 500) {
  let failure = null;
  try {
    const result = await openaiRequest(env, 'chat/completions', {
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
      temperature: 0.8,
      max_tokens: maxTokens,
    });
    const text = result?.choices?.[0]?.message?.content;
    if (!text) throw new HttpError(502, 'ai_empty_result', 'The AI provider returned no text');
    return String(text).trim();
  } catch (error) {
    failure = error;
  }
  const fallback = await workersAiText(env, system, prompt, maxTokens);
  if (fallback) return fallback;
  throw failure ?? new HttpError(502, 'ai_empty_result', 'The AI provider returned no text');
}

/** Vision JSON from OpenAI (gpt-4o); throws on quota or provider errors. */
async function openaiVisionJson(env, system, prompt, imageDataUrl) {
  const userContent = [{ type: 'text', text: prompt }];
  if (imageDataUrl) userContent.push({ type: 'image_url', image_url: { url: imageDataUrl, detail: 'low' } });
  const result = await openaiRequest(env, 'chat/completions', {
    model: 'gpt-4o',
    temperature: 0.2,
    max_tokens: 600,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent },
    ],
  });
  return result?.choices?.[0]?.message?.content ?? null;
}

/** Small poster/thumbnail copy for vision; videos themselves are never sent as images. */
async function reelPosterDataUrl(env, post) {
  if (!env.FILES) return null;
  for (const key of [post.poster_key, post.thumb_key, post.preview_key].filter(Boolean)) {
    try {
      const object = await env.FILES.get(key);
      if (!object) continue;
      const size = Number(object.size ?? 0);
      if (size <= 0 || size > 5 * 1024 * 1024) continue;
      const mime = String(object.httpMetadata?.contentType || (String(key).endsWith('.png') ? 'image/png' : 'image/jpeg')).toLowerCase();
      if (!mime.startsWith('image/')) continue;
      const bytes = new Uint8Array(await object.arrayBuffer());
      if (!bytes.byteLength) continue;
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      return `data:${mime};base64,${btoa(binary)}`;
    } catch { /* try the next image size */ }
  }
  return null;
}

/** Speech transcript from the reel video when it is small enough for Whisper. */
async function reelTranscript(env, post) {
  if (!post.image_key || !env.FILES) return '';
  try {
    const object = await env.FILES.get(post.image_key);
    if (!object) return '';
    const mime = String(object.httpMetadata?.contentType || 'video/mp4').toLowerCase();
    if (!mime.startsWith('video/')) return '';
    const size = Number(object.size ?? 0);
    // Both Whisper endpoints accept up to 25 MB; stay below it with a margin.
    if (size <= 0 || size > 20 * 1024 * 1024) return '';
    const bytes = new Uint8Array(await object.arrayBuffer());
    if (!bytes.byteLength) return '';
    const duration = Math.max(1, Math.min(600, Number(post.duration_ms || 0) / 1000 || 60));
    const textOf = (result) => (result?.cues ?? []).map((cue) => cue?.text).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
    let transcript = '';
    if (env.OPENAI_API_KEY) {
      try {
        const name = String(object.key || post.image_key).split('/').pop() || 'reel.mp4';
        const file = new File([bytes], name, { type: mime });
        transcript = textOf(await openaiTranscribe(env, file, duration, ''));
      } catch { transcript = ''; }
    }
    if (!transcript && env.AI) {
      try { transcript = textOf(await workersAiTranscribe(env, bytes, duration, '')); } catch { transcript = ''; }
    }
    return transcript;
  } catch { return ''; }
}

/**
 * Analyse one reel and store its AI labels. Called after publish and by the
 * scheduled backfill. Never throws when called from background work: the
 * metadata fallback keeps the reel rankable if both AI providers fail.
 */
async function analyzeReelContent(env, postId) {
  if (!env?.DB || (!env.OPENAI_API_KEY && !env.AI)) return null;
  const post = await one(env,
    `SELECT id, user_id, caption, title, tags, media_type, post_kind, image_key, poster_key, thumb_key, preview_key,
            audio_title, audio_artist, duration_ms, created_at
       FROM posts WHERE id = ? AND deleted_at IS NULL`, String(postId)).catch(() => null);
  if (!post) return null;
  if (String(post.media_type ?? '').toLowerCase() !== 'video' && post.post_kind !== 'reel') return null;
  let intelligence = fallbackReelIntelligence(post, topicsFromPost(post));
  let transcript = '';
  let model = 'metadata-fallback';
  try {
    const [imageDataUrl, speech] = await Promise.all([
      reelPosterDataUrl(env, post).catch(() => null),
      reelTranscript(env, post).catch(() => ''),
    ]);
    transcript = speech;
    const { system, prompt } = buildReelIntelligencePrompt(post, { transcript, imageAvailable: Boolean(imageDataUrl) });
    let text = null;
    if (env.OPENAI_API_KEY && imageDataUrl) {
      try {
        text = await openaiVisionJson(env, system, prompt, imageDataUrl);
        if (text) model = 'gpt-4o-vision';
      } catch { text = null; }
    }
    if (!text && env.OPENAI_API_KEY) {
      try {
        const result = await openaiRequest(env, 'chat/completions', {
          model: 'gpt-4o',
          temperature: 0.2,
          max_tokens: 600,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
        });
        text = result?.choices?.[0]?.message?.content ?? null;
        if (text) model = 'gpt-4o-text';
      } catch { text = null; }
    }
    if (!text && env.AI) {
      try {
        text = await workersAiText(env, system, prompt, 600);
        if (text) model = 'workers-ai-llama-3.3';
      } catch { text = null; }
    }
    const parsed = parseReelIntelligenceResponse(text);
    if (parsed) intelligence = parsed;
  } catch (error) {
    console.error('reel AI analysis fallback', String(error?.message ?? error).slice(0, 200));
  }
  const timestamp = now();
  await run(env,
    `INSERT INTO reel_intelligence (post_id, status, topics_json, hashtags_json, visual_tags_json, audio_tags_json, mood, language, summary, transcript, model, analyzed_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(post_id) DO UPDATE SET status=excluded.status, topics_json=excluded.topics_json, hashtags_json=excluded.hashtags_json,
       visual_tags_json=excluded.visual_tags_json, audio_tags_json=excluded.audio_tags_json, mood=excluded.mood, language=excluded.language,
       summary=excluded.summary, transcript=excluded.transcript, model=excluded.model, analyzed_at=excluded.analyzed_at, updated_at=excluded.updated_at`,
    post.id, intelligence.status, JSON.stringify(intelligence.topics ?? []), JSON.stringify(intelligence.hashtags ?? []),
    JSON.stringify(intelligence.visual_tags ?? []), JSON.stringify(intelligence.audio_tags ?? []),
    intelligence.mood ?? null, intelligence.language ?? null, intelligence.summary ?? null,
    transcript ? transcript.slice(0, 1500) : null, model, timestamp, timestamp);
  return intelligence;
}

/** Backfill reels created before AI understanding was enabled (bounded per tick). */
async function backfillReelIntelligence(env, limit = 2) {
  if (!env?.DB || (!env.OPENAI_API_KEY && !env.AI)) return 0;
  const missing = await all(env,
    `SELECT p.id FROM posts p LEFT JOIN reel_intelligence ri ON ri.post_id = p.id
      WHERE p.media_type = 'video' AND p.deleted_at IS NULL
        AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
        AND (ri.post_id IS NULL OR ri.status = 'failed')
      ORDER BY p.created_at DESC LIMIT ?`, Math.max(1, Math.min(5, Number(limit) || 2))).catch(() => []);
  let done = 0;
  for (const row of missing) {
    try { await analyzeReelContent(env, row.id); done += 1; }
    catch (error) { console.error('reel intelligence backfill failed', String(error?.message ?? error).slice(0, 200)); }
  }
  return done;
}

function splitOptions(text, count = 3) {
  const lines = String(text)
    .split('\n')
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim())
    .filter(Boolean);
  return (lines.length ? lines : [String(text)]).slice(0, count);
}

/**
 * A free image from Workers AI. It goes to R2, not into the D1 row, because a
 * base64 image is close to the row size limit.
 */
async function workersAiImage(env, prompt, ctx) {
  if (!env.AI) return null;
  try {
    const result = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: String(prompt).slice(0, 1000),
      steps: 4,
    });
    const base64 = result?.image;
    if (typeof base64 !== 'string' || !base64) return null;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const key = `ai/${ctx.user.id}/${crypto.randomUUID()}.jpg`;
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
    return `${ctx.origin}/media/${key}`;
  } catch {
    return null;
  }
}

async function openaiImage(env, prompt, ctx) {
  let failure = null;
  try {
    const result = await openaiRequest(env, 'images/generations', {
      model: 'dall-e-3',
      prompt,
      n: 1,
      size: '1024x1024',
    });
    const url = result?.data?.[0]?.url;
    if (!url) throw new HttpError(502, 'ai_empty_result', 'The image provider returned no image');
    return String(url);
  } catch (error) {
    failure = error;
  }
  const fallback = await workersAiImage(env, prompt, ctx);
  if (fallback) return fallback;
  throw failure ?? new HttpError(502, 'ai_empty_result', 'The image provider returned no image');
}

/** The three text options a tool answers with. */
async function runTextTool(env, type, body, ctx) {
  const input = String(body.inputText ?? body.text ?? '').trim();
  const media = String(body.inputMediaUrl ?? '').trim();
  if (!input && !media) throw new HttpError(400, 'input_required', 'Write something or attach media first');
  switch (type) {
    case 'CAPTION': {
      const text = await openaiText(
        env,
        'You write short, natural Instagram captions. No hashtags. Three separate lines.',
        `Write 3 caption options for this post: "${input.slice(0, 800)}". One short, one story-telling, one playful.`
      );
      return { outputs: splitOptions(text).map(boundGeneratedCaption) };
    }
    case 'HASHTAGS': {
      const text = await openaiText(
        env,
        'You pick Instagram hashtags. Answer with three lines. Each line is up to 5 hashtags, no commentary.',
        `Three hashtag sets for: "${input.slice(0, 800)}"`
      );
      return { outputs: splitOptions(text).map((line) => boundGeneratedCaption(line.match(hashtagPattern)?.slice(0, 5).join(' ') ?? '')) };
    }
    case 'BEST_TIME': {
      const text = await openaiText(
        env,
        'You are a social media analyst. Answer with exactly 3 lines, each a time window with a one-sentence reason.',
        `Best times to post for an account about: "${input.slice(0, 400)}". Today is ${new Date().toDateString()}.`
      );
      return { outputs: splitOptions(text) };
    }
    case 'REEL_EDIT': {
      const text = await openaiText(
        env,
        'You are a video editor. Answer with 3 short editing plans: cuts, music, text overlays, pacing. Three lines.',
        `Plan 3 edits for a reel about: "${input.slice(0, 600)}"`
      );
      return { outputs: splitOptions(text) };
    }
    case 'SUBTITLES': {
      const text = await openaiText(
        env,
        'You write burned-in subtitles. Answer with 3 plain-text subtitle scripts, punchy and short.',
        `Write 3 subtitle scripts for this clip: "${input.slice(0, 600)}"`
      );
      return { outputs: splitOptions(text) };
    }
    case 'THUMBNAIL': {
      const prompt = `Instagram cover image, bold, high contrast, no text: ${input.slice(0, 500)}`;
      const url = await openaiImage(env, prompt, ctx);
      return { outputs: [url] };
    }
    default:
      throw new HttpError(400, 'unknown_tool', 'Unsupported AI tool');
  }
}

const MAX_EDITOR_TRANSCRIBE_BYTES = 25 * 1024 * 1024;
const MAX_WORKERS_AI_TRANSCRIBE_BYTES = 20 * 1024 * 1024;
const EDITOR_TRANSCRIBE_TYPES = /^(video\/(mp4|quicktime|webm)|audio\/(mpeg|mp3|mp4|m4a|aac|wav|x-wav|webm|ogg|3gpp))$/i;

/** Split a line into words with even timing, used when a model returns no word list. */
function evenWordTimings(text, start, end) {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const span = Math.max(0.05, end - start) / tokens.length;
  return tokens.map((token, index) => ({
    text: token,
    start: start + span * index,
    end: start + span * (index + 1),
  }));
}

function cleanWordTimings(list, fallbackText, start, end) {
  const words = Array.isArray(list)
    ? list
        .map((word) => ({
          text: String(word?.word ?? word?.text ?? '').trim(),
          start: Number(word?.start),
          end: Number(word?.end),
        }))
        .filter((word) => word.text && Number.isFinite(word.start) && Number.isFinite(word.end) && word.end > word.start && word.start >= 0)
        .map((word) => ({ text: word.text.slice(0, 60), start: word.start, end: word.end }))
    : [];
  return words.length ? words : evenWordTimings(fallbackText, start, end);
}

function transcribeCuesFromResult(result, fallbackDuration) {
  const segments = Array.isArray(result?.segments) ? result.segments : [];
  const allWords = Array.isArray(result?.words) ? result.words : [];
  const cues = segments
    .map((segment) => {
      const text = String(segment?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
      const start = Number(segment?.start);
      const end = Number(segment?.end);
      if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end <= start || start < 0) return null;
      const segmentWords = Array.isArray(segment?.words) ? segment.words
        : allWords.filter((word) => Number(word?.start) >= start - 0.05 && Number(word?.end) <= end + 0.05);
      return { text, start, end, words: cleanWordTimings(segmentWords, text, start, end) };
    })
    .filter(Boolean)
    .slice(0, 80);
  if (cues.length) return cues;
  // Older or simple responses can carry text without segments; keep one cue.
  const text = String(result?.text ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const infoDuration = Number(result?.transcription_info?.duration);
  const lastEnd = Number(segments[segments.length - 1]?.end);
  const end = Number.isFinite(infoDuration) && infoDuration > 0
    ? infoDuration
    : Number.isFinite(lastEnd) && lastEnd > 0
      ? lastEnd
      : fallbackDuration;
  const safeEnd = Math.max(0.5, end || 0.5);
  const cleanText = text.slice(0, 200);
  return [{ text: cleanText, start: 0, end: safeEnd, words: cleanWordTimings(allWords, cleanText, 0, safeEnd) }];
}

/** Base64 for the Workers AI audio input. Chunked to avoid argument limits. */
function audioBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Speech-to-text from Cloudflare Workers AI (`whisper-large-v3-turbo`).
 * The OpenAI key can run out of credits or fail; this binding keeps auto
 * captions working. Returns null when the AI binding is not configured.
 */
const TRANSCRIBE_LANGUAGE_CODES = {
  english: 'en', spanish: 'es', french: 'fr', german: 'de', portuguese: 'pt', italian: 'it',
  dutch: 'nl', arabic: 'ar', hindi: 'hi', indonesian: 'id', japanese: 'ja', korean: 'ko',
  chinese: 'zh', turkish: 'tr', russian: 'ru', polish: 'pl', vietnamese: 'vi', thai: 'th',
  ukrainian: 'uk', swedish: 'sv', danish: 'da', norwegian: 'no', finnish: 'fi', greek: 'el',
  hebrew: 'he', czech: 'cs', romanian: 'ro', hungarian: 'hu', malay: 'ms', bengali: 'bn',
  urdu: 'ur', persian: 'fa', tamil: 'ta', filipino: 'tl', tagalog: 'tl', '': 'auto',
};

function normalizeTranscribeLanguage(value) {
  const clean = String(value ?? '').trim().toLowerCase();
  if (!clean) return '';
  if (/^[a-z]{2}(-[a-z]{2})?$/.test(clean)) return clean;
  return TRANSCRIBE_LANGUAGE_CODES[clean] ?? 'auto';
}

function transcribeLanguage(result, requested) {
  return normalizeTranscribeLanguage(result?.language) || normalizeTranscribeLanguage(requested) || 'auto';
}

async function workersAiTranscribe(env, bytes, duration, language = '') {
  if (!env.AI) return null;
  const result = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
    audio: audioBase64(bytes),
    task: 'transcribe',
    vad_filter: true,
    ...(language && language !== 'auto' ? { language } : {}),
  });
  return { cues: transcribeCuesFromResult(result, duration), language: transcribeLanguage(result, language) };
}

async function openaiTranscribe(env, file, duration, language = '') {
  const upstream = new FormData();
  upstream.append('file', file, file.name || 'clip.mp4');
  upstream.append('model', 'whisper-1');
  upstream.append('response_format', 'verbose_json');
  upstream.append('timestamp_granularities[]', 'segment');
  upstream.append('timestamp_granularities[]', 'word');
  if (language && language !== 'auto') upstream.append('language', language);
  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + env.OPENAI_API_KEY },
    body: upstream,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const message = String(result?.error?.message ?? '');
    if (response.status === 429 || /quota|credit|billing/i.test(message)) {
      throw new HttpError(503, 'ai_out_of_credits', 'The AI service is out of credits. Try again later.');
    }
    throw new HttpError(response.status === 401 ? 503 : 502, 'ai_provider_error', (message || 'The speech service refused this request').slice(0, 300));
  }
  return { cues: transcribeCuesFromResult(result, duration), language: transcribeLanguage(result, language) };
}

/**
 * POST /api/editor/transcribe — timed caption cues for the editor's Auto captions.
 * Takes the selected clip as multipart `file` (max 25 MB) and sends it to
 * OpenAI Whisper. If OpenAI is not configured, fails or is out of credits, the
 * Worker retries with Cloudflare Workers AI (`@cf/openai/whisper-large-v3-turbo`).
 * The clip is not stored in R2; only the cue list is returned.
 */
async function transcribeEditorMedia(request, env) {
  await requireUser(request, env);
  if (!env.OPENAI_API_KEY && !env.AI) {
    throw new HttpError(503, 'ai_unconfigured', 'Auto captions are not configured on the server.');
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, 'invalid_body', 'Send the clip as form data.');
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') {
    throw new HttpError(400, 'missing_file', 'Attach a video clip for captions.');
  }
  const type = String(file.type || '');
  if (!EDITOR_TRANSCRIBE_TYPES.test(type)) {
    throw new HttpError(415, 'unsupported_type', 'Auto captions need an MP4, MOV or WebM clip.');
  }
  if (file.size > MAX_EDITOR_TRANSCRIBE_BYTES) {
    throw new HttpError(413, 'too_large', 'This clip is too large for auto captions. Use a clip under 25 MB.');
  }
  if (!file.size) throw new HttpError(400, 'empty_file', 'The clip has no audio.');
  const duration = Math.max(0.1, Math.min(600, Number(form.get('duration')) || 0));
  const language = normalizeTranscribeLanguage(String(form.get('language') || '').slice(0, 32));
  let transcript = null;
  if (env.OPENAI_API_KEY) {
    try {
      transcript = await openaiTranscribe(env, file, duration, language);
    } catch {
      transcript = null; // OpenAI failed; try the Workers AI fallback below.
    }
  }
  // OpenAI succeeded. Empty cues mean no speech, so do not ask a second model.
  if (transcript) return json({ cues: transcript.cues, language: transcript.language });
  if (file.size > MAX_WORKERS_AI_TRANSCRIBE_BYTES) {
    throw new HttpError(503, 'ai_unavailable', 'Auto captions are not available right now. This clip is too large for the backup speech service.');
  }
  try {
    const fallback = await workersAiTranscribe(env, new Uint8Array(await file.arrayBuffer()), duration, language);
    if (fallback) return json({ cues: fallback.cues, language: fallback.language });
  } catch {
    // Both services failed; answer with one clear message.
  }
  throw new HttpError(503, 'ai_unavailable', 'Auto captions are not available right now. Try again later.');
}

async function aiGenerate(request, env, type) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  if (!env.OPENAI_API_KEY) {
    throw new HttpError(503, 'ai_unconfigured', 'The AI Studio needs OPENAI_API_KEY on the server');
  }
  const jobId = `job_${crypto.randomUUID()}`;
  const media = String(body.inputMediaUrl ?? '').trim().slice(0, 1000) || null;
  await run(
    env,
    'INSERT INTO ai_jobs (id, user_id, type, status, progress, input_text, input_media_url, created_at) VALUES (?,?,?,?,?,?,?,?)',
    jobId,
    user.id,
    type,
    'PROCESSING',
    10,
    String(body.inputText ?? '').slice(0, 2000) || null,
    media,
    now()
  );
  try {
    const result = await runTextTool(env, type, body, { user, origin: originOf(request) });
    await run(
      env,
      "UPDATE ai_jobs SET status='DONE', progress=100, result_text=?, result_url=? WHERE id=?",
      JSON.stringify(result.outputs ?? []),
      result.outputs?.[0]?.startsWith?.('http') ? result.outputs[0] : null,
      jobId
    );
    return json({ jobId, type, status: 'DONE', progress: 100, outputs: result.outputs ?? [] });
  } catch (error) {
    const message = error instanceof HttpError ? error.message : 'The AI tool failed';
    await run(env, "UPDATE ai_jobs SET status='FAILED', error=? WHERE id=?", message.slice(0, 300), jobId);
    throw error;
  }
}

async function aiJob(request, env, params) {
  const user = await requireUser(request, env);
  const job = await one(env, 'SELECT * FROM ai_jobs WHERE id = ? AND user_id = ?', params.jobId, user.id);
  if (!job) throw new HttpError(404, 'job_not_found', 'No such job');
  return json({
    id: job.id,
    type: job.type,
    status: job.status,
    progress: Number(job.progress ?? 0),
    outputs: parseJsonList(job.result_text),
    resultUrl: job.result_url ?? null,
    error: job.error ?? null,
    createdAt: job.created_at,
  });
}

function mapDraft(row) {
  return {
    id: row.id,
    type: row.type,
    inputText: row.input_text ?? '',
    inputMediaUrl: row.input_media_url ?? null,
    outputs: parseJsonList(row.outputs),
    selectedOutput: row.selected_output ?? null,
    status: row.status,
    createdAt: row.created_at,
  };
}

async function listAiDrafts(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    'SELECT * FROM ai_drafts WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
    user.id
  );
  return json({ drafts: rows.map(mapDraft) });
}

async function createAiDraft(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const type = String(body.type ?? '').toUpperCase();
  if (!AI_DRAFT_TYPES.has(type)) throw new HttpError(400, 'invalid_type', 'Choose a valid AI tool');
  const id = `draft_${crypto.randomUUID()}`;
  const outputs = Array.isArray(body.outputs) ? body.outputs.slice(0, 5).map(String) : [];
  await run(
    env,
    'INSERT INTO ai_drafts (id, user_id, type, input_text, input_media_url, outputs, selected_output, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    id,
    user.id,
    type,
    String(body.inputText ?? '').slice(0, 4000) || null,
    String(body.inputMediaUrl ?? '').slice(0, 1000) || null,
    JSON.stringify(outputs),
    body.selectedOutput ? String(body.selectedOutput).slice(0, 4000) : null,
    body.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    now()
  );
  const row = await one(env, 'SELECT * FROM ai_drafts WHERE id = ?', id);
  return json({ draft: mapDraft(row) });
}

async function deleteAiDraft(request, env, params) {
  const user = await requireUser(request, env);
  await run(env, 'DELETE FROM ai_drafts WHERE id = ? AND user_id = ?', params.id, user.id);
  return json({ ok: true });
}

async function createAiHost(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  if (!env.OPENAI_API_KEY) {
    throw new HttpError(503, 'ai_unconfigured', 'The AI Studio needs OPENAI_API_KEY on the server');
  }
  const name = String(body.name ?? '').trim().slice(0, 60);
  const personality = String(body.personality ?? '').trim().slice(0, 500);
  if (!name || !personality) throw new HttpError(400, 'host_details_required', 'Add a name and a personality');
  const avatarUrl = await openaiImage(
    env,
    `Friendly social media host avatar, studio portrait, ${personality.slice(0, 200)}, no text`,
    { user, origin: originOf(request) }
  );
  const existing = await one(env, 'SELECT id FROM ai_hosts WHERE user_id = ?', user.id);
  if (existing) {
    await run(
      env,
      'UPDATE ai_hosts SET name=?, avatar_url=?, personality=?, knowledge=? WHERE user_id=?',
      name,
      avatarUrl,
      personality,
      String(body.knowledge ?? '').slice(0, 1000) || null,
      user.id
    );
  } else {
    await run(
      env,
      'INSERT INTO ai_hosts (id, user_id, name, avatar_url, personality, knowledge, created_at) VALUES (?,?,?,?,?,?,?)',
      `host_${crypto.randomUUID()}`,
      user.id,
      name,
      avatarUrl,
      personality,
      String(body.knowledge ?? '').slice(0, 1000) || null,
      now()
    );
  }
  const row = await one(env, 'SELECT * FROM ai_hosts WHERE user_id = ?', user.id);
  return json({ host: mapAiHost(row) });
}

function mapAiHost(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    avatarUrl: row.avatar_url,
    personality: row.personality,
    knowledge: row.knowledge ?? '',
    isActive: Boolean(row.is_active),
    totalLives: Number(row.total_lives ?? 0),
    totalChats: Number(row.total_chats ?? 0),
  };
}

async function getAiHost(request, env) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM ai_hosts WHERE user_id = ?', user.id);
  return json({ host: mapAiHost(row) });
}

async function aiHostChat(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const message = String(body.message ?? '').trim();
  if (!message) throw new HttpError(400, 'message_required', 'Write a message');
  const host = await one(env, 'SELECT * FROM ai_hosts WHERE user_id = ?', user.id);
  if (!host) throw new HttpError(404, 'host_not_found', 'Create your AI host first');
  const reply = await openaiText(
    env,
    `You are ${host.name}, an AI co-host. Personality: ${host.personality}. Facts you may use: ${host.knowledge ?? 'none'}. Keep replies under 40 words. Never claim to be human.`,
    message.slice(0, 500),
    160
  );
  await run(env, 'UPDATE ai_hosts SET total_chats = total_chats + 1 WHERE user_id = ?', user.id);
  return json({ reply });
}

/* -------------------------------------------------------------------------- */
/* Reels: video posts in the same `posts` table                              */
/* -------------------------------------------------------------------------- */

const REEL_SELECT = `SELECT p.id, p.user_id, p.media_type, p.image_key, p.low_key, p.poster_key, p.caption, p.title, p.audience, p.allow_comments, p.allow_reuse, p.content_disclosure, p.ai_generated, p.subscriber_preview_seconds, p.audio_track_id, p.editor_data, p.hide_from_feed, u.is_ai,
         p.audio_title, p.audio_artist, p.audio_artwork_url, p.video_volume, p.music_volume, p.music_muted,
         p.created_at, u.username, u.display_name, u.avatar_key, u.is_verified, u.is_private,
         COALESCE(p.moderation_status, 'approved') AS moderation_status,
         (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
         CASE WHEN COALESCE(p.allow_comments, 1) = 0 THEN 0 ELSE
           (SELECT COUNT(*) FROM comments c ${COMMENT_AUTHORS} WHERE c.post_id = p.id AND ${VISIBLE_COMMENT}) END AS comment_count,
         (SELECT COUNT(*) FROM saves s WHERE s.post_id = p.id) AS save_count,
         (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id) AS view_count,
         EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
         EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) AS saved_by_me
    FROM posts p JOIN users u ON u.id = p.user_id
   WHERE p.media_type = 'video' AND p.deleted_at IS NULL
     AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
     AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
     AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
       OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
     AND ${POST_AUDIENCE_VISIBILITY}`;

function mapReel(request, row, taggedUsers = [], commentPreview = null) {
  const trackId = row.audio_track_id ?? null;
  const original = !trackId || /^orig_|^audio-original-/.test(String(trackId));
  const hasMusic = !original;
  const audioId = trackId ?? `audio-original-${row.username}`;
  return {
    id: row.id,
    user_id: row.user_id ?? null,
    username: row.username,
    display_name: row.display_name ?? row.username,
    is_private: Boolean(row.is_private),
    avatar_url: mediaUrl(request, row.avatar_key),
    is_verified: Number(row.is_verified ?? 0),
    video_url: mediaUrl(request, row.image_key),
    low_url: mediaUrl(request, row.low_key),
    poster_url: mediaUrl(request, row.poster_key ?? row.image_key),
    caption: row.caption ?? '',
    title: row.title ?? null,
    media_type: row.media_type ?? 'video',
    sensitive: (row.moderation_status ?? 'approved') === 'sensitive',
    audio_id: audioId,
    has_editor_template: hasPublicEditorTemplate(row),
    audience: row.audience ?? 'EVERYONE',
    allow_comments: Number(row.allow_comments ?? 1) === 0 ? 0 : 1,
    allow_reuse: Number(row.allow_reuse ?? 0) === 1 ? 1 : 0,
    content_disclosure: row.content_disclosure === 'own_brand' || row.content_disclosure === 'third_party' ? row.content_disclosure : 'none',
    ai_generated: Number(row.ai_generated ?? 0) === 1 ? 1 : 0,
    subscriber_preview_seconds: Math.max(0, Number(row.subscriber_preview_seconds ?? 0) || 0),
    audio_name: original ? 'Original audio' : (row.audio_title || 'Audio'),
    audio_artist: row.audio_artist || row.username,
    has_music: hasMusic,
    audio_video_volume: row.video_volume === null || row.video_volume === undefined ? 1 : Number(row.video_volume),
    audio_music_volume: row.music_volume === null || row.music_volume === undefined ? 1 : Number(row.music_volume),
    audio_music_muted: Number(row.music_muted ?? 0) === 1,
    effects: [],
    created_at: row.created_at,
    likes: Number(row.like_count ?? 0),
    comments: Number(row.comment_count ?? 0),
    saves: Number(row.save_count ?? 0),
    shares: 0,
    views: Number(row.view_count ?? 0),
    liked_by_me: Boolean(row.liked_by_me),
    saved_by_me: Boolean(row.saved_by_me),
    tagged_users: taggedUsers,
    comment_preview: commentPreview,
  };
}

/** Tagged people and latest commenter for a page of reels, fetched in two queries. */
async function reelViewerExtras(env, request, ids) {
  const tagsByReel = new Map();
  const previewsByReel = new Map();
  if (!ids.length) return { tagsByReel, previewsByReel };
  const placeholders = ids.map(() => '?').join(',');
  const tagRows = await all(
    env,
    `SELECT t.post_id, t.x, t.y, t.tag_time, t.tag_track,
            u.id AS user_id, u.username, u.display_name, u.avatar_key, u.is_verified, u.is_private
       FROM post_tags t JOIN users u ON u.id = t.user_id
      WHERE t.post_id IN (${placeholders})
      ORDER BY t.created_at ASC`,
    ...ids
  );
  for (const tag of tagRows) {
    let track = [];
    try { track = JSON.parse(tag.tag_track || '[]'); } catch { track = []; }
    const list = tagsByReel.get(tag.post_id) ?? [];
    list.push({
      user_id: tag.user_id,
      username: tag.username,
      display_name: tag.display_name ?? tag.username,
      avatar_url: mediaUrl(request, tag.avatar_key) ?? '',
      is_verified: Boolean(tag.is_verified),
      is_private: Boolean(tag.is_private),
      x: Number(tag.x ?? 0.5),
      y: Number(tag.y ?? 0.5),
      time: Number(tag.tag_time ?? 0),
      track: Array.isArray(track) ? track : [],
    });
    tagsByReel.set(tag.post_id, list);
  }
  const previewRows = await all(
    env,
    `SELECT post_id, user_id, username, display_name, avatar_key, is_verified, is_ai FROM (
       SELECT c.post_id, c.user_id, COALESCE(ac.handle, cu.username) AS username,
              COALESCE(ac.name, cu.display_name) AS display_name, COALESCE(ac.avatar_key, cu.avatar_key) AS avatar_key,
              cu.is_verified, (ac.id IS NOT NULL) AS is_ai,
              ROW_NUMBER() OVER (PARTITION BY c.post_id ORDER BY c.created_at DESC, c.id DESC) AS rn
         FROM comments c ${COMMENT_AUTHORS}
        WHERE ${VISIBLE_COMMENT} AND c.post_id IN (${placeholders})
     ) WHERE rn = 1`,
    ...ids
  );
  for (const row of previewRows) {
    previewsByReel.set(row.post_id, {
      username: row.username,
      display_name: row.display_name ?? row.username,
      avatar_url: row.avatar_key
        ? (Number(row.is_ai) === 1
          ? `${originOf(request)}/api/ai/character-media/avatar/${encodeURIComponent(row.user_id)}`
          : mediaUrl(request, row.avatar_key, env) ?? '')
        : '',
      is_verified: Boolean(row.is_verified),
    });
  }
  return { tagsByReel, previewsByReel };
}

async function listReels(request, env) {
  const viewer = await currentUser(request, env);
  const url = new URL(request.url);
  const pageParam = url.searchParams.get('page') ?? url.searchParams.get('cursor') ?? 1;
  const page = Math.max(1, Math.min(500, Number(pageParam) || 1));
  const limit = Math.max(1, Math.min(20, Number(url.searchParams.get('limit') ?? 5) || 5));
  const viewerId = viewer?.id ?? '';
  let rows;
  let nextCursor = null;
  if (viewer) {
    const ranked = await rankedSurfaceRows(env, viewer, 'reels', (page - 1) * limit, limit);
    rows = ranked.rows;
    nextCursor = ranked.more ? String(page + 1) : null;
  } else {
    rows = await all(
      env,
      `${REEL_SELECT} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
      ...postSelectParams(viewerId),
      limit,
      (page - 1) * limit
    );
    nextCursor = rows.length === limit ? String(page + 1) : null;
    // Signed-out Reels pages keep the SQL LIMIT/OFFSET boundary above so paging
    // never skips or duplicates rows, then rank and space creators within each page.
    if (rows.length > 1) {
      rows = rankReels(rows, {}, { limit: rows.length, scoreOrder: true, now: now() }).rows;
    }
  }
  const extras = await reelViewerExtras(env, request, rows.map((row) => row.id));
  return json({
    reels: rows.map((row) => mapReel(
      request,
      row,
      extras.tagsByReel.get(row.id) ?? [],
      extras.previewsByReel.get(row.id) ?? null
    )),
    page,
    next_cursor: nextCursor,
  });
}

async function getPostAudio(request, env, params) {
  const viewer = await currentUser(request, env);
  const binds = postSelectParams(viewer?.id);
  const [track, reels, count] = await Promise.all([
    one(env, `${POST_SELECT} AND p.audio_track_id = ? ORDER BY p.created_at DESC LIMIT 1`, ...binds, params.id),
    all(env, `${REEL_SELECT} AND p.audio_track_id = ? ORDER BY p.created_at DESC LIMIT 100`, ...binds, params.id),
    one(env, `SELECT COUNT(*) AS count ${VISIBLE_POSTS}
      AND p.media_type = 'video' AND p.audio_track_id = ?`, ...visiblePostParams(viewer?.id), params.id),
  ]);
  if (!track) throw new HttpError(404, 'audio_not_found', 'Audio not found');
  const original = params.id.startsWith('audio-original-');
  const [reusableSource, ownerRow] = await Promise.all([
    original ? publicAudioSource(env, params.id) : null,
    original ? one(env, 'SELECT a.owner_id, a.source_post_id, u.username, u.avatar_key FROM original_audio a JOIN users u ON u.id = a.owner_id WHERE a.id = ?', params.id) : null,
  ]);
  const reusable = !original || Boolean(reusableSource);
  const usageCount = Number(count?.count ?? 0);
  const coverKey = original ? (ownerRow?.avatar_key || track.avatar_key) : (track.poster_key || track.avatar_key);
  const coverUrl = coverKey ? mediaUrl(request, coverKey) : null;
  return json({
    name: track.audio_title,
    artist: track.audio_artist,
    is_original: original,
    reusable,
    count: usageCount,
    usage_count: usageCount,
    cover_url: coverUrl,
    owner_id: ownerRow?.owner_id ?? null,
    owner_username: ownerRow?.username ?? null,
    source_post_id: ownerRow?.source_post_id ?? null,
    reels: reels.map((row) => mapReel(request, row)),
  });
}

async function publicAudioSource(env, id) {
  const source = await one(env, `SELECT p.image_key FROM original_audio a JOIN posts p ON p.id = a.source_post_id
    JOIN users u ON u.id = a.owner_id AND p.user_id = u.id
    WHERE a.id = ? AND p.deleted_at IS NULL AND COALESCE(p.moderation_status, 'approved') = 'approved'
    AND COALESCE(p.audience, 'EVERYONE') = 'EVERYONE' AND COALESCE(p.allow_downloads, 1) = 1
    AND COALESCE(p.allow_reuse, 0) = 1
    AND COALESCE(u.is_private, 0) = 0 AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
    AND (COALESCE(u.is_ai, 0) = 0 OR EXISTS (SELECT 1 FROM ai_characters c WHERE c.id=u.id AND c.active=1))`, id);
  if (source || !String(id ?? '').startsWith(AUDIO_ORIGINAL_PREFIX)) return source;
  // AI character posts can lend their embedded sound to the editor even when
  // the post predates the original_audio backfill.
  return one(env, `SELECT p.image_key FROM posts p JOIN users u ON u.id = p.user_id
    WHERE p.id = ? AND p.deleted_at IS NULL AND p.media_type = 'video'
    AND COALESCE(p.image_key, '') <> '' AND COALESCE(p.moderation_status, 'approved') = 'approved'
    AND COALESCE(p.audience, 'EVERYONE') = 'EVERYONE'
    AND COALESCE(u.is_ai, 0) = 1
    AND EXISTS (SELECT 1 FROM ai_characters c WHERE c.id = u.id AND c.active = 1)`, String(id).slice(AUDIO_ORIGINAL_PREFIX.length));
}

async function renameOriginalAudio(request, env, params) {
  const user = await requireUser(request, env);
  const trackId = String(params.id ?? '').trim();
  if (!trackId.startsWith(AUDIO_ORIGINAL_PREFIX)) {
    throw new HttpError(400, 'invalid_audio', 'Only original audio tracks can be renamed.');
  }
  const source = await one(env, 'SELECT id, owner_id FROM original_audio WHERE id = ?', trackId);
  if (!source) throw new HttpError(404, 'audio_not_found', 'Audio not found');
  if (source.owner_id !== user.id) {
    throw new HttpError(403, 'forbidden', 'Only the creator of this original audio can rename it.');
  }
  const body = await readJson(request);
  const title = String(body?.title ?? body?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!title) throw new HttpError(400, 'invalid_title', 'Please enter a valid audio title.');
  const artist = body?.artist !== undefined
    ? String(body.artist).trim().replace(/\s+/g, ' ').slice(0, 60)
    : null;
  if (artist) {
    await run(env, 'UPDATE posts SET audio_title = ?, audio_artist = ? WHERE audio_track_id = ?', title, artist, trackId);
  } else {
    await run(env, 'UPDATE posts SET audio_title = ? WHERE audio_track_id = ?', title, trackId);
  }
  return json({ id: trackId, name: title, title, artist: artist ?? user.username, is_original: true });
}

async function streamOriginalAudio(request, env, params) {
  const source = await publicAudioSource(env, params.id);
  if (!source) throw new HttpError(404, 'audio_not_found', 'Audio not found');
  const response = await serveMedia(request, env, { key: source.image_key });
  // Recheck the source post on every request, including after a privacy change.
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function deleteReel(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(
    env,
    "SELECT id, user_id, image_key, poster_key, thumb_key, preview_key, low_key, original_key FROM posts WHERE id = ? AND media_type = 'video'",
    params.id
  );
  if (!row) throw new HttpError(404, 'reel_not_found', 'No such reel on your account');
  const ownsReel = row.user_id === user.id;
  const staff = ownsReel ? false : await isStaffAccount(env, user.email);
  if (!ownsReel && !staff) throw new HttpError(404, 'reel_not_found', 'No such reel on your account');
  const notice = await moderationRemovalNotice(request, staff, user, 'reel');
  try {
    await permanentlyDeletePostMedia(env, row, notice);
  } catch (cause) {
    if (cause instanceof HttpError) throw cause;
    console.error('Permanent reel media deletion failed; tombstone retained for retry', {
      postId: row.id,
      error: String(cause?.message ?? cause),
    });
    throw new HttpError(503, 'media_delete_failed', 'The reel is hidden, but removal is incomplete. Please retry deletion.');
  }
  if (notice) inBackground(request, sendPush(env, row.user_id, user.id, 'moderation_removed', null, { notificationId: notice.id }));
  return json({ deleted: true, permanent: true, media_deleted: true, id: params.id });
}

async function reportReel(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const reel = await one(
    env,
    "SELECT id, user_id FROM posts WHERE id = ? AND media_type = 'video' AND deleted_at IS NULL",
    params.id
  );
  if (!reel) throw new HttpError(404, 'reel_not_found', 'No such reel');
  const reason = String(body.reason ?? 'other').slice(0, 80);
  await run(
    env,
    'INSERT INTO platform_reports (id, reporter_id, target_user_id, content_type, content_id, reason, details, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
    `rep_${crypto.randomUUID()}`,
    user.id,
    reel.user_id,
    'reel',
    params.id,
    reason,
    String(body.details ?? '').slice(0, 1000) || null,
    now(),
    now()
  );
  return json({ ok: true });
}

/* -------------------------------------------------------------------------- */
/* Audio pages: one row per sound, keyed by its audio id                     */
/* -------------------------------------------------------------------------- */

const AUDIO_ORIGINAL_PREFIX = 'audio-original-';
const AUDIO_PAGE_SIZE = 18;

/** Original audio is the creator's own sound, not a catalogue track. */
function isOriginalAudio(audioId, title) {
  const id = String(audioId ?? '');
  return id.startsWith('orig_') || id.startsWith(AUDIO_ORIGINAL_PREFIX) || /^original audio$/i.test(String(title ?? '').trim());
}

/** Every post/reel that uses this audio id, including legacy original-audio reels. */
function audioMatchSql(alias = 'p') {
  return `(${alias}.audio_track_id = ? OR (${alias}.audio_track_id IS NULL AND ${alias}.media_type = 'video' AND ('audio-original-' || u.username) = ?))`;
}

async function resolveAudioRow(env, audioId) {
  const id = String(audioId ?? '').trim().slice(0, 128);
  if (!id) return null;
  const row = await one(
    env,
    `SELECT a.id, a.owner_id, a.title, a.artist, a.artwork_url, a.is_original, a.source_post_id, a.source_key, a.duration, a.created_at,
            u.username, u.avatar_key
       FROM audios a LEFT JOIN users u ON u.id = a.owner_id
      WHERE a.id = ?`,
    id
  );
  if (row) {
    return {
      id: row.id,
      ownerId: row.owner_id,
      title: row.is_original ? 'Original audio' : (row.title || 'Audio'),
      artist: row.artist || row.username || '',
      artworkUrl: row.artwork_url ?? null,
      isOriginal: Boolean(row.is_original),
      sourcePostId: row.source_post_id ?? null,
      sourceKey: row.source_key ?? null,
      duration: row.duration === null || row.duration === undefined ? null : Number(row.duration),
      createdAt: row.created_at ?? null,
      username: row.username || row.artist || '',
      avatarKey: row.avatar_key ?? null,
    };
  }
  // Original-audio ids either name the creator (old rows with no track id) or
  // point at the first post after the legacy audio backfill.
  if (id.startsWith(AUDIO_ORIGINAL_PREFIX)) {
    const migrated = await one(
      env,
      `SELECT p.id, p.user_id, p.image_key, p.created_at, u.username, u.avatar_key
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.audio_track_id = ? AND p.deleted_at IS NULL
        ORDER BY p.created_at ASC LIMIT 1`,
      id
    );
    if (migrated) {
      return {
        id, ownerId: migrated.user_id, title: 'Original audio', artist: migrated.username,
        artworkUrl: null, isOriginal: true, sourcePostId: migrated.id, sourceKey: migrated.image_key,
        duration: null, createdAt: migrated.created_at ?? null, username: migrated.username,
        avatarKey: migrated.avatar_key ?? null,
      };
    }
    const username = id.slice(AUDIO_ORIGINAL_PREFIX.length);
    const owner = await one(env, 'SELECT id, username, avatar_key FROM users WHERE username = ?', username);
    if (!owner) return null;
    return {
      id, ownerId: owner.id, title: 'Original audio', artist: owner.username,
      artworkUrl: null, isOriginal: true, sourcePostId: null, sourceKey: null,
      duration: null, createdAt: null, username: owner.username, avatarKey: owner.avatar_key ?? null,
    };
  }
  // A music track first attached before the audios table existed.
  const post = await one(
    env,
    `SELECT p.id, p.user_id, p.audio_track_id, p.audio_title, p.audio_artist, p.audio_artwork_url, p.created_at,
            u.username, u.avatar_key
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.audio_track_id = ? AND p.deleted_at IS NULL
      ORDER BY p.created_at ASC LIMIT 1`,
    id
  );
  if (!post) return null;
  return {
    id, ownerId: post.user_id, title: post.audio_title || 'Audio', artist: post.audio_artist || post.username,
    artworkUrl: post.audio_artwork_url ?? null, isOriginal: false, sourcePostId: post.id,
    sourceKey: null, duration: null, createdAt: post.created_at ?? null,
    username: post.username, avatarKey: post.avatar_key ?? null,
  };
}

async function audioStats(env, audio, viewerId) {
  const id = viewerId ?? '';
  const row = await one(
    env,
    `SELECT COUNT(*) AS total,
            COALESCE(SUM((SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id)), 0) AS plays
     ${VISIBLE_POSTS}
       AND ${audioMatchSql()}`,
    ...visiblePostParams(id),
    audio.id,
    audio.id
  );
  return { reelsCount: Number(row?.total ?? 0), plays: Number(row?.plays ?? 0) };
}

async function getAudio(request, env, params) {
  const viewer = await currentUser(request, env);
  const audio = await resolveAudioRow(env, params.id);
  if (!audio) throw new HttpError(404, 'audio_not_found', 'No such audio');
  const viewerId = viewer?.id ?? '';
  const stats = await audioStats(env, audio, viewerId);
  let sourceKey = audio.sourceKey;
  let sourcePoster = null;
  if (!sourceKey || !audio.artworkUrl) {
    const first = await one(
      env,
      `SELECT p.id, p.poster_key, p.image_key, p.media_type
         ${VISIBLE_POSTS}
           AND ${audioMatchSql()}
        ORDER BY CASE WHEN p.id = ? THEN 0 ELSE 1 END, p.created_at ASC LIMIT 1`,
      ...visiblePostParams(viewerId), audio.id, audio.id, audio.sourcePostId ?? ''
    );
    if (first) {
      sourcePoster = first.media_type === 'video' ? (first.poster_key || first.image_key) : first.image_key;
      if (!sourceKey && first.media_type === 'video') sourceKey = first.image_key;
    }
  }
  const saved = viewer && audio.id
    ? Boolean(await one(env, 'SELECT 1 AS ok FROM audio_saves WHERE audio_id = ? AND user_id = ?', audio.id, viewer.id))
    : false;
  const streamUrl = audio.isOriginal && sourceKey ? mediaUrl(request, sourceKey, env) : null;
  const artworkUrl = audio.artworkUrl ?? (sourcePoster ? mediaUrl(request, sourcePoster, env) : null);
  const avatarUrl = mediaUrl(request, audio.avatarKey, env) ?? '';
  return json({
    audio: {
      id: audio.id,
      title: audio.isOriginal ? 'Original audio' : audio.title,
      artist: audio.artist,
      username: audio.username || audio.artist,
      owner_id: audio.ownerId,
      avatar_url: avatarUrl,
      artwork_url: artworkUrl,
      is_original: audio.isOriginal,
      reels_count: stats.reelsCount,
      plays: stats.plays,
      stream_url: streamUrl,
      duration: audio.duration,
      saved_by_me: saved,
      created_at: audio.createdAt,
    },
  });
}

function hasPublicEditorTemplate(row) {
  return Boolean(row.editor_data && row.audio_track_id && !Number(row.is_private) && !Number(row.is_ai) && !Number(row.hide_from_feed) &&
    Number(row.allow_reuse ?? 0) === 1 && (row.audience ?? 'EVERYONE') === 'EVERYONE' && (row.moderation_status ?? 'approved') === 'approved' &&
    hasReusableEdits(parseReusableEditorTemplate(parseEditorData(row.editor_data)?.template_v1)));
}

// A public template references a published cover and sanitized edit structure.
// It never copies a user's media or exposes edits on a restricted post.
async function listAudioEditorTemplates(request, env, params) {
  const viewer = await currentUser(request, env);
  const id = viewer?.id ?? '';
  const sourcePost = new URL(request.url).searchParams.get('post') ?? '';
      const rows = await all(env, `SELECT p.id, p.media_type, p.image_key, p.poster_key, p.thumb_key, p.editor_data, p.allow_reuse, u.username
    FROM posts p JOIN users u ON u.id=p.user_id
    WHERE p.audio_track_id=? AND (?='' OR p.id=?) AND p.deleted_at IS NULL
      AND COALESCE(p.moderation_status,'approved')='approved' AND COALESCE(p.audience,'EVERYONE')='EVERYONE'
      AND COALESCE(p.allow_reuse,0)=1
      AND COALESCE(p.hide_from_feed,0)=0 AND COALESCE(u.is_private,0)=0
      AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL AND COALESCE(u.is_ai,0)=0
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE
        (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=?))
      AND json_extract(CASE WHEN json_valid(p.editor_data) THEN p.editor_data ELSE '{}' END, '$.template_v1.version')=1
    ORDER BY p.created_at DESC, p.id DESC LIMIT 24`, params.id, sourcePost, sourcePost, id, id);
  const templates = rows.flatMap((row) => {
    const structure = parseReusableEditorTemplate(parseEditorData(row.editor_data)?.template_v1);
    if (!hasReusableEdits(structure)) return [];
    const cover = row.poster_key || row.thumb_key || (row.media_type === 'image' ? row.image_key : null);
    return [{ id: row.id, name: row.username, artwork_url: cover ? mediaUrl(request, cover, env) : null, structure }];
  });
  // Administrators can seed media-free starter structures in the Worker configuration.
  if (!sourcePost && !templates.length && env.EDITOR_OFFICIAL_TEMPLATES) {
    let official;
    try {
      official = typeof env.EDITOR_OFFICIAL_TEMPLATES === 'string' ? JSON.parse(env.EDITOR_OFFICIAL_TEMPLATES) : env.EDITOR_OFFICIAL_TEMPLATES;
    } catch { official = []; }
    if (Array.isArray(official)) {
      for (const [index, candidate] of official.slice(0, 24).entries()) {
        const structure = parseReusableEditorTemplate(candidate?.structure);
        if (!hasReusableEdits(structure)) continue;
        const name = typeof candidate.name === 'string' ? candidate.name.trim().slice(0, 60) : '';
        if (name) templates.push({ id: `official:${index}`, name, artwork_url: null, structure });
      }
    }
  }
  const response = json({ templates });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function listAudioReels(request, env, params) {
  const viewer = await currentUser(request, env);
  const audio = await resolveAudioRow(env, params.id);
  if (!audio) throw new HttpError(404, 'audio_not_found', 'No such audio');
  const viewerId = viewer?.id ?? '';
  const url = new URL(request.url);
  const pageParam = url.searchParams.get('page') ?? url.searchParams.get('cursor') ?? 1;
  const page = Math.max(1, Math.min(500, Number(pageParam) || 1));
  const limit = Math.max(1, Math.min(30, Number(url.searchParams.get('limit') ?? AUDIO_PAGE_SIZE) || AUDIO_PAGE_SIZE));
  const rows = await all(
    env,
    `SELECT p.id, p.user_id, p.media_type, p.image_key, p.poster_key, p.caption, p.title, p.audio_track_id,
            p.audio_title, p.audio_artist, p.audio_artwork_url, p.video_volume, p.music_volume, p.music_muted,
            p.created_at, u.username, u.display_name, u.avatar_key, u.is_verified, u.is_private,
            COALESCE(p.moderation_status, 'approved') AS moderation_status,
            (SELECT COUNT(*) FROM post_views v WHERE v.post_id = p.id) AS view_count,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
            CASE WHEN COALESCE(p.allow_comments, 1) = 0 THEN 0 ELSE
              (SELECT COUNT(*) FROM comments c ${COMMENT_AUTHORS} WHERE c.post_id = p.id AND ${VISIBLE_COMMENT}) END AS comment_count,
            EXISTS(SELECT 1 FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_me,
            EXISTS(SELECT 1 FROM saves s WHERE s.post_id = p.id AND s.user_id = ?) AS saved_by_me
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE p.deleted_at IS NULL
        AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND (COALESCE(u.is_private, 0) = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
        AND ${POST_AUDIENCE_VISIBILITY}
        AND ${audioMatchSql()}
      ORDER BY CASE WHEN ? = 1 AND p.id = ? THEN 0 WHEN ? = 1 AND p.user_id = ? THEN 1 ELSE 2 END,
               view_count DESC, p.created_at DESC, p.id DESC
      LIMIT ? OFFSET ?`,
    viewerId, viewerId, viewerId, viewerId,
    ...audienceParams(viewerId),
    audio.id, audio.id,
    audio.isOriginal ? 1 : 0, audio.sourcePostId ?? '', audio.isOriginal ? 1 : 0, audio.ownerId ?? '',
    limit, (page - 1) * limit
  );
  // The badge marks the creator's original post among the visible rows.
  const creatorPostId = audio.isOriginal
    ? (rows.find((row) => row.id === audio.sourcePostId)?.id
        || rows.find((row) => row.user_id === audio.ownerId)?.id
        || rows[0]?.id
        || null)
    : null;
  return json({
    reels: rows.map((row, index) => ({
      ...mapReel(request, row, [], null),
      media_type: row.media_type ?? 'video',
      is_original_creator: Boolean(audio.isOriginal && (row.id === creatorPostId || (index === 0 && !creatorPostId))),
    })),
    page,
    next_cursor: rows.length === limit ? String(page + 1) : null,
  });
}

async function saveAudio(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const audio = await resolveAudioRow(env, params.id);
  if (!audio) throw new HttpError(404, 'audio_not_found', 'No such audio');
  if (body.saved) {
    await run(env, 'INSERT OR IGNORE INTO audio_saves (audio_id, user_id, created_at) VALUES (?,?,?)', audio.id, user.id, now());
  } else {
    await run(env, 'DELETE FROM audio_saves WHERE audio_id = ? AND user_id = ?', audio.id, user.id);
  }
  return json({ saved: Boolean(body.saved) });
}

async function reportAudio(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const audio = await resolveAudioRow(env, params.id);
  if (!audio) throw new HttpError(404, 'audio_not_found', 'No such audio');
  const reason = String(body.reason ?? 'audio').slice(0, 80);
  await run(
    env,
    'INSERT INTO platform_reports (id, reporter_id, target_user_id, content_type, content_id, reason, details, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
    `rep_${crypto.randomUUID()}`, user.id, audio.ownerId, 'audio', audio.id, reason,
    String(body.details ?? '').slice(0, 1000) || null, now(), now()
  );
  return json({ ok: true });
}

/* -------------------------------------------------------------------------- */
/* Follow requests (private accounts)                                         */
/* -------------------------------------------------------------------------- */

async function userByUsername(env, username) {
  return one(
    env,
    'SELECT id, username, is_private FROM users WHERE username = ? AND deactivated_at IS NULL AND deletion_requested_at IS NULL',
    username
  );
}

/** Finds a pending request by the requester's username or by their user id. */
async function pendingRequestFor(env, ownerId, key) {
  return one(
    env,
    `SELECT r.requester_id, u.username FROM follow_requests r JOIN users u ON u.id = r.requester_id
      WHERE r.target_id = ? AND (u.username = ? OR r.requester_id = ?)`,
    ownerId,
    key,
    key
  );
}

async function requestFollowByUsername(request, env, params) {
  const user = await requireUser(request, env);
  const target = await userByUsername(env, params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such profile');
  if (target.id === user.id) throw new HttpError(400, 'self_follow', 'You cannot follow yourself');
  if (await one(env, 'SELECT 1 AS ok FROM follows WHERE follower_id = ? AND following_id = ?', user.id, target.id)) {
    return json({ requested: false, following: true });
  }
  if (!Number(target.is_private ?? 0)) {
    const inserted = await run(
      env,
      'INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?,?,?)',
      user.id,
      target.id,
      now()
    );
    if (Number(inserted?.meta?.changes ?? 0) > 0) {
      await notify(request, env, target.id, user.id, 'follow');
    }
    return json({ requested: false, following: true });
  }
  await run(
    env,
    'INSERT OR IGNORE INTO follow_requests (requester_id, target_id, created_at) VALUES (?,?,?)',
    user.id,
    target.id,
    now()
  );
  return json({ requested: true, following: false });
}

async function cancelFollowRequest(request, env, params) {
  const user = await requireUser(request, env);
  const target = await userByUsername(env, params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such profile');
  await run(env, 'DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', user.id, target.id);
  return json({ cancelled: true });
}

async function respondFollowRequest(request, env, params, accept) {
  const owner = await requireUser(request, env);
  const pending = await pendingRequestFor(env, owner.id, params.username);
  if (!pending) throw new HttpError(404, 'request_not_found', 'No pending request from this account');
  await run(env, 'DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', pending.requester_id, owner.id);
  if (accept) {
    await run(
      env,
      'INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?,?,?)',
      pending.requester_id,
      owner.id,
      now()
    );
  }
  return json({ ok: true, accepted: Boolean(accept), username: pending.username });
}

async function listFollowRequests(request, env) {
  const owner = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT r.requester_id, r.created_at, u.username, u.display_name, u.avatar_key
       FROM follow_requests r JOIN users u ON u.id = r.requester_id
      WHERE r.target_id = ? ORDER BY r.created_at DESC LIMIT 100`,
    owner.id
  );
  return json({
    requests: rows.map((row) => ({
      id: row.requester_id,
      username: row.username,
      display_name: row.display_name ?? row.username,
      avatar_url: mediaUrl(request, row.avatar_key),
      created_at: row.created_at,
    })),
  });
}

async function listSentFollowRequests(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT r.created_at, u.username
       FROM follow_requests r JOIN users u ON u.id = r.target_id
      WHERE r.requester_id = ? ORDER BY r.created_at DESC LIMIT 100`,
    user.id
  );
  return json({
    requests: rows.map((row) => ({ username: row.username, created_at: row.created_at })),
  });
}

/**
 * DELETE /api/follow/request/:username
 * The owner declines an incoming request; the requester cancels an outgoing one.
 */
async function deleteFollowRequest(request, env, params) {
  const owner = await requireUser(request, env);
  const pending = await pendingRequestFor(env, owner.id, params.username);
  if (pending) return respondFollowRequest(request, env, params, false);
  return cancelFollowRequest(request, env, params);
}

/** POST /api/follow/accept with `{ username }` in the body. */
async function acceptFollowByBody(request, env) {
  // Auth first: an anonymous caller must get 401, not a validation error.
  await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const key = String(body.username ?? body.id ?? '').trim();
  if (!key) throw new HttpError(400, 'username_required', 'Say which request to accept');
  return respondFollowRequest(request, env, { username: key }, true);
}

/** POST /api/follow/:username — follow, or ask when the account is private. */
async function followByUsername(request, env, params) {
  return requestFollowByUsername(request, env, params);
}

async function unfollowByUsername(request, env, params) {
  const user = await requireUser(request, env);
  const target = await userByUsername(env, params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such profile');
  await run(env, 'DELETE FROM follows WHERE follower_id = ? AND following_id = ?', user.id, target.id);
  await run(env, 'DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', user.id, target.id);
  return json({ following: false });
}

/* -------------------------------------------------------------------------- */
/* Followers and following lists                                              */
/* -------------------------------------------------------------------------- */

const FOLLOW_LIST_PAGE = 25;

/**
 * GET /api/users/:username/followers?page=1
 * GET /api/users/:username/following?page=1
 *
 * One row per account, with the two flags the list needs for its button:
 *   is_following  the viewer follows this row
 *   is_follower   this row follows the viewer ("Follows you")
 * A private owner answers only its own account and its followers, the same
 * rule the profile uses. Blocked pairs are left out on both sides.
 */
async function followListRows(request, env, params, mode) {
  const viewer = await currentUser(request, env);
  const url = new URL(request.url);
  const asked = Math.floor(Number(url.searchParams.get('page') ?? 1));
  const page = Number.isFinite(asked) && asked > 0 ? asked : 1;
  const owner = await userByUsername(env, params.username);
  if (!owner) throw new HttpError(404, 'not_found', 'No such profile');
  if (!(await canViewPrivateAccount(env, owner.id, viewer?.id ?? null))) {
    throw new HttpError(403, 'private_account', 'Follow this account to see the list');
  }
  const viewerId = viewer?.id ?? '';
  // followers: the follow rows point at the owner. following: they start at it.
  const accountColumn = mode === 'followers' ? 'f.follower_id' : 'f.following_id';
  const ownerColumn = mode === 'followers' ? 'f.following_id' : 'f.follower_id';
  const visible = `u.id != ?
     AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM user_blocks b
                      WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
                         OR (b.blocker_id = u.id AND b.blocked_id = ?))`;
  const rows = await all(
    env,
    `SELECT u.id, u.username, u.display_name, u.bio, u.avatar_key, u.is_verified, u.is_private,
            f.created_at AS followed_at,
            EXISTS(SELECT 1 FROM follows x WHERE x.follower_id = ? AND x.following_id = u.id) AS is_following,
            EXISTS(SELECT 1 FROM follows x WHERE x.follower_id = u.id AND x.following_id = ?) AS is_follower
       FROM follows f JOIN users u ON u.id = ${accountColumn}
      WHERE ${ownerColumn} = ? AND ${visible}
      ORDER BY f.created_at DESC, u.username ASC
      LIMIT ? OFFSET ?`,
    viewerId,
    viewerId,
    owner.id,
    owner.id,
    viewerId,
    viewerId,
    FOLLOW_LIST_PAGE + 1,
    (page - 1) * FOLLOW_LIST_PAGE
  );
  const total = await one(
    env,
    `SELECT COUNT(*) AS count FROM follows f JOIN users u ON u.id = ${accountColumn}
      WHERE ${ownerColumn} = ? AND ${visible}`,
    owner.id,
    owner.id,
    viewerId,
    viewerId
  ).catch(() => null);
  const pageRows = rows.slice(0, FOLLOW_LIST_PAGE);
  return json({
    users: pageRows.map((row) => ({
      id: row.id,
      username: row.username,
      name: row.display_name ?? row.username,
      avatar_url: mediaUrl(request, row.avatar_key),
      // The row shows one short grey line after the name.
      bio: row.bio ?? null,
      is_verified: Number(row.is_verified ?? 0),
      is_private: Number(row.is_private ?? 0),
      is_following: Boolean(row.is_following),
      is_follower: Boolean(row.is_follower),
      followed_at: row.followed_at,
    })),
    total: Number(total?.count ?? 0),
    next_page: rows.length > FOLLOW_LIST_PAGE ? page + 1 : null,
  });
}

/**
 * GET /api/users/:username/following/categories
 *
 * Private, account-owned relationship metadata for the Following categories
 * screen. All values come from D1: follow timestamps, the owner's actual
 * likes/comments on each followed account's posts, recent publishing volume
 * as a stable feed-frequency signal, verification and the saved Close Friends
 * list. No demo usernames or device seed data are used.
 */
async function followingCategories(request, env, params) {
  const viewer = await requireUser(request, env);
  const owner = await userByUsername(env, params.username);
  if (!owner) throw new HttpError(404, 'not_found', 'No such profile');
  if (viewer.id !== owner.id) {
    throw new HttpError(403, 'forbidden', 'Only the account owner can see following categories');
  }

  const rows = await all(env, `
    SELECT u.username, f.created_at AS followed_at, u.is_verified,
      (SELECT MAX(activity.created_at) FROM (
        SELECT l.created_at FROM likes l JOIN posts p ON p.id = l.post_id
          WHERE l.user_id = ? AND p.user_id = u.id AND p.deleted_at IS NULL
        UNION ALL
        SELECT c.created_at FROM comments c JOIN posts p ON p.id = c.post_id
          WHERE c.user_id = ? AND p.user_id = u.id AND c.deleted_at IS NULL AND p.deleted_at IS NULL
      ) activity) AS last_interaction_at,
      (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id
        AND p.deleted_at IS NULL AND p.created_at >= ?) AS recent_post_count,
      EXISTS(
        SELECT 1 FROM user_settings setting, json_each(
          CASE WHEN json_valid(setting.value) AND json_type(setting.value) = 'array'
            THEN setting.value ELSE '[]' END
        ) member
        WHERE setting.user_id = ? AND setting.key = 'closeFriends'
          AND lower(CAST(member.value AS TEXT)) = lower(u.username)
      ) AS close_friend,
      (SELECT COUNT(*) FROM follows mutual
        WHERE mutual.follower_id = u.id
          AND mutual.following_id IN (
            SELECT followed.following_id FROM follows followed WHERE followed.follower_id = ?
          )
      ) AS mutual_count
    FROM follows f JOIN users u ON u.id = f.following_id
    WHERE f.follower_id = ?
      AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM user_blocks b
        WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
           OR (b.blocker_id = u.id AND b.blocked_id = ?))
    ORDER BY f.created_at DESC, u.username ASC
  `,
    owner.id, owner.id,
    new Date(Date.now() - 30 * 86_400_000).toISOString(),
    owner.id, owner.id, owner.id, owner.id, owner.id
  );

  const maxRecentPosts = Math.max(1, ...rows.map((row) => Number(row.recent_post_count ?? 0)));
  const categories = {};
  for (const row of rows) {
    categories[row.username] = {
      followedAt: row.followed_at,
      // No recorded like/comment means no interaction, not a fabricated date.
      lastInteractionAt: row.last_interaction_at ?? '1970-01-01T00:00:00.000Z',
      // Relative recent publishing volume is used as the available D1 signal
      // for how frequently an account can appear in the feed.
      feedWeight: Math.round((Number(row.recent_post_count ?? 0) / maxRecentPosts) * 100),
      mutualFollowers: Number(row.mutual_count ?? 0) > 0
        ? `Followed by ${Number(row.mutual_count)} accounts you follow`
        : '',
      closeFriend: Boolean(row.close_friend),
    };
  }
  return json(categories);
}

/**
 * DELETE /api/followers/:username/remove
 * The owner takes one account off their followers. No notification row is
 * written, and a pending request from that account is dropped too.
 */
async function removeFollowerByUsername(request, env, params) {
  const owner = await requireUser(request, env);
  const target = await userByUsername(env, params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such profile');
  await run(env, 'DELETE FROM follows WHERE follower_id = ? AND following_id = ?', target.id, owner.id);
  await run(env, 'DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', target.id, owner.id);
  return json({ removed: true, username: target.username });
}

/* -------------------------------------------------------------------------- */
/* AR Effects Library — Jeeliz FaceFilter engine + Esogram original effects   */
/* -------------------------------------------------------------------------- */

let arCatalogById;
function getArCatalogById() {
  arCatalogById ??= new Map(AR_EFFECTS.map((effect) => [effect.id, effect]));
  return arCatalogById;
}

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Seed the approved catalogue into D1 without overwriting editorial changes. */
async function ensureArEffectCatalogue(env) {
  const count = await one(env, 'SELECT COUNT(*) AS count FROM ar_effects');
  if (Number(count?.count ?? 0) >= AR_EFFECTS.length) return;
  const timestamp = now();
  const statements = AR_EFFECTS.map((effect) => env.DB.prepare(
    `INSERT OR IGNORE INTO ar_effects
      (id, name, description, category, kind, style, palette, tags, is_new, trending_rank, sort_order, version, engine, engine_version, thumbnail_key, asset_key, status, licence_name, licence_url, commercial_use, attribution, attribution_required, interactive, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    effect.id, effect.name, effect.description, effect.category, effect.kind, effect.style,
    JSON.stringify(effect.palette), JSON.stringify(effect.tags), effect.isNew ? 1 : 0, effect.trendingRank,
    effect.sortOrder, effect.version, effect.engine, effect.engineVersion, effect.thumbnailKey, effect.assetKey,
    effect.licence.name, effect.licence.sourceUrl, effect.licence.commercialUse, effect.licence.attribution,
    effect.licence.attributionRequired ? 1 : 0, effect.interactive ? 1 : 0, timestamp, timestamp,
  ));
  await env.DB.batch(statements);
}

function arPublicEffect(row, favourited = false) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    category: row.category,
    kind: row.kind,
    style: row.style,
    palette: parseJsonArray(row.palette),
    tags: parseJsonArray(row.tags),
    isNew: Boolean(row.is_new),
    trendingRank: Number(row.trending_rank ?? 0),
    sortOrder: Number(row.sort_order ?? 0),
    version: Number(row.version ?? 1),
    engine: row.engine,
    engineVersion: row.engine_version,
    interactive: Boolean(row.interactive),
    thumbnailUrl: `/api/effects/${encodeURIComponent(row.id)}/thumbnail`,
    downloadUrl: `/api/effects/${encodeURIComponent(row.id)}/download`,
    favourited: Boolean(favourited),
    licence: {
      name: row.licence_name,
      sourceUrl: row.licence_url,
      commercialUse: row.commercial_use,
      attribution: row.attribution,
      attributionRequired: Boolean(row.attribution_required),
    },
  };
}

async function arFavouriteIdSet(env, userId) {
  if (!userId) return new Set();
  const rows = await all(env, 'SELECT effect_id FROM ar_effect_favorites WHERE user_id = ?', userId);
  return new Set(rows.map((row) => row.effect_id));
}

async function arApprovedRow(env, id) {
  const row = await one(env, "SELECT * FROM ar_effects WHERE id = ? AND status = 'approved'", id);
  if (!row) throw new HttpError(404, 'effect_not_found', 'That AR effect is not available');
  return row;
}

/** GET /api/effects?category=&search=&page=1&limit=24 */
async function arEffectsRoute(request, env) {
  await ensureArEffectCatalogue(env);
  const url = new URL(request.url);
  const category = (url.searchParams.get('category') ?? '').trim();
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
  const page = Math.max(1, Math.floor(Number(url.searchParams.get('page') ?? 1) || 1));
  const limit = Math.min(60, Math.max(1, Math.floor(Number(url.searchParams.get('limit') ?? 24) || 24)));
  const where = ["status = 'approved'"];
  const args = [];
  if (category) { where.push('category = ?'); args.push(category); }
  if (search) {
    where.push("(lower(name) LIKE ? OR lower(description) LIKE ? OR lower(tags) LIKE ? OR lower(category) LIKE ?)");
    const like = `%${search}%`;
    args.push(like, like, like, like);
  }
  const whereSql = where.join(' AND ');
  const orderSql = category === 'Trending'
    ? 'trending_rank ASC, sort_order ASC'
    : 'sort_order ASC';
  const [rows, countRow] = await Promise.all([
    all(env, `SELECT * FROM ar_effects WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`, ...args, limit, (page - 1) * limit),
    one(env, `SELECT COUNT(*) AS count FROM ar_effects WHERE ${whereSql}`, ...args),
  ]);
  const viewer = await currentUser(request, env).catch(() => null);
  const favourites = await arFavouriteIdSet(env, viewer?.id);
  return json({
    effects: rows.map((row) => arPublicEffect(row, favourites.has(row.id))),
    total: Number(countRow?.count ?? 0),
    page,
    limit,
    category: category || null,
    categories: AR_EFFECT_CATEGORIES,
  });
}

/** GET /api/effects/categories */
async function arEffectCategoriesRoute(request, env) {
  await ensureArEffectCatalogue(env);
  const rows = await all(env, "SELECT category, COUNT(*) AS count FROM ar_effects WHERE status = 'approved' GROUP BY category");
  const counts = Object.fromEntries(rows.map((row) => [row.category, Number(row.count)]));
  return json({
    categories: AR_EFFECT_CATEGORIES.map((name) => ({ name, count: counts[name] ?? 0 })),
    total: AR_EFFECT_CATEGORIES.reduce((sum, name) => sum + (counts[name] ?? 0), 0),
  });
}

/** GET /api/effects/favorites — the signed-in user's favourite AR effects. */
async function arEffectFavoritesRoute(request, env) {
  const user = await requireUser(request, env);
  await ensureArEffectCatalogue(env);
  const rows = await all(env,
    `SELECT e.* FROM ar_effect_favorites f JOIN ar_effects e ON e.id = f.effect_id
     WHERE f.user_id = ? AND e.status = 'approved' ORDER BY f.created_at DESC`, user.id);
  return json({ effects: rows.map((row) => arPublicEffect(row, true)) });
}

/** GET /api/effects/:id */
async function arEffectDetailRoute(request, env, params) {
  await ensureArEffectCatalogue(env);
  const row = await arApprovedRow(env, params.id);
  const viewer = await currentUser(request, env).catch(() => null);
  const favourite = viewer
    ? await one(env, 'SELECT 1 AS ok FROM ar_effect_favorites WHERE user_id = ? AND effect_id = ?', viewer.id, row.id)
    : null;
  const catalogue = getArCatalogById().get(row.id);
  return json({ effect: arPublicEffect(row, Boolean(favourite)), manifest: catalogue ? arEffectManifest(catalogue) : null });
}

/** GET /api/effects/:id/thumbnail — preview first, assets only on download. */
async function arEffectThumbnailRoute(request, env, params) {
  await ensureArEffectCatalogue(env);
  const row = await arApprovedRow(env, params.id);
  const catalogue = getArCatalogById().get(row.id);
  if (catalogue) {
    return new Response(arEffectThumbnailSvg(catalogue), {
      headers: {
        'content-type': 'image/svg+xml; charset=utf-8',
        'cache-control': 'public, max-age=3600',
        etag: `"ar-thumb-v2-${catalogue.id}"`,
        ...CORS,
      },
    });
  }
  const object = row.thumbnail_key ? await env.FILES.get(row.thumbnail_key) : null;
  if (object) {
    const contentType = String(row.thumbnail_key ?? '').endsWith('.svg') ? 'image/svg+xml; charset=utf-8' : 'image/png';
    return new Response(object.body, {
      headers: { 'content-type': contentType, 'cache-control': 'public, max-age=86400', etag: object.httpEtag, ...CORS },
    });
  }
  throw new HttpError(404, 'thumbnail_not_found', 'No preview is available');
}

/** GET /api/effects/engine/:file — shared tracker script and light network. */
async function arEffectEngineRoute(request, env, params) {
  const file = Object.values(AR_ENGINE_FILES).find((entry) => entry.name === params.file);
  if (!file) throw new HttpError(404, 'not_found', 'No such engine file');
  const object = await env.FILES.get(file.key);
  if (!object) throw new HttpError(404, 'not_found', 'Engine asset is not uploaded yet');
  return new Response(object.body, {
    headers: { 'content-type': `${file.contentType}; charset=utf-8`, 'cache-control': 'public, max-age=604800', etag: object.httpEtag, ...CORS },
  });
}

/** GET /api/effects/:id/download — manifest + engine URLs; records the download. */
async function arEffectDownloadRoute(request, env, params) {
  await ensureArEffectCatalogue(env);
  const row = await arApprovedRow(env, params.id);
  const catalogue = getArCatalogById().get(row.id);
  let manifest = catalogue ? arEffectManifest(catalogue) : null;
  const object = row.asset_key ? await env.FILES.get(row.asset_key) : null;
  if (object) {
    try { manifest = JSON.parse(await object.text()); } catch { /* fall back to the D1 catalogue manifest */ }
  }
  if (!manifest) throw new HttpError(404, 'manifest_not_found', 'No effect package is available');
  const viewer = await currentUser(request, env).catch(() => null);
  const url = new URL(request.url);
  await run(env,
    'INSERT INTO ar_effect_downloads (id, user_id, effect_id, platform, version, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    crypto.randomUUID(), viewer?.id ?? null, row.id,
    (url.searchParams.get('platform') ?? request.headers.get('x-esogram-platform') ?? 'unknown').slice(0, 40),
    Number(row.version ?? 1), now());
  const favourite = viewer
    ? await one(env, 'SELECT 1 AS ok FROM ar_effect_favorites WHERE user_id = ? AND effect_id = ?', viewer.id, row.id)
    : null;
  return json({
    effect: arPublicEffect(row, Boolean(favourite)),
    manifest,
    engine: {
      name: row.engine,
      version: row.engine_version,
      scriptUrl: '/api/effects/engine/jeelizFaceFilter.js',
      networkUrl: '/api/effects/engine/NN_4EXPR_1.json',
      licenceUrl: '/api/effects/engine/LICENSE-JEELIZ.txt',
    },
    licence: manifest.licence ?? arPublicEffect(row).licence,
  });
}

/** POST /api/effects/:id/favourite */
async function arEffectFavouriteSaveRoute(request, env, params) {
  const user = await requireUser(request, env);
  await ensureArEffectCatalogue(env);
  const row = await arApprovedRow(env, params.id);
  await run(env, 'INSERT OR IGNORE INTO ar_effect_favorites (user_id, effect_id, created_at) VALUES (?, ?, ?)', user.id, row.id, now());
  return json({ favourited: true, effectId: row.id });
}

/** DELETE /api/effects/:id/favourite */
async function arEffectFavouriteRemoveRoute(request, env, params) {
  const user = await requireUser(request, env);
  await ensureArEffectCatalogue(env);
  const row = await arApprovedRow(env, params.id);
  await run(env, 'DELETE FROM ar_effect_favorites WHERE user_id = ? AND effect_id = ?', user.id, row.id);
  return json({ favourited: false, effectId: row.id });
}

/* -------------------------------------------------------------------------- */
/* Online filters — PhotDev + verified open-source LUT collections in D1/R2   */
/* -------------------------------------------------------------------------- */

// Only these origins are ever fetched. Clients send a filter id, never a URL.
const PHOTDEV_BASE = 'https://api.phot.dev';
const PHOTDEV_CACHE_MS = 24 * 60 * 60 * 1000;
const PHOTDEV_MAX_LUT_BYTES = 14 * 1024 * 1024;
const PHOTDEV_MAX_ZIP_BYTES = 10 * 1024 * 1024;
const OPEN_LUT_SOURCE_MARKER = 'open-luts-v2';
let openSourceById;
function getOpenSourceById() {
  openSourceById ??= new Map(OPEN_LUT_SOURCES.map((entry) => [entry.id, entry]));
  return openSourceById;
}
const OPEN_SOURCE_HOSTS = new Set(['raw.githubusercontent.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']);
const PHOTDEV_SCANS_ATTRIBUTION = 'Film Scans pack derived from RawTherapee Film Simulation Collection by Pat David, Pavlov Dmitry and Michael Ezra (CC BY-SA 4.0)';
const PHOTDEV_REVIEW_ATTRIBUTION = 'PhotDev by Stas Kulesh';
const onlineFilterPending = new Map();
const onlinePreviewPending = new Map();

function photdevCategory(medium, film = '', maker = '') {
  const text = `${film} ${maker} ${medium}`.toLowerCase();
  const rules = [
    [/b&w|black|mono|greyscale|grayscale/, 'Black & White'],
    [/portrait|skin|people|selfie/, 'Portrait'],
    [/landscape|nature|forest|mountain|desert|scenic|sky|sea|water/, 'Landscape'],
    [/food|drink|coffee|kitchen|dessert|breakfast/, 'Food'],
    [/retro|old|1910|1920|1930|1940|1950|1960|1970|1980|home movie|nostalg/, 'Retro'],
    [/vintage|fade|expired|sepia/, 'Vintage'],
    [/warm|amber|golden|sunset|caramel|cherry|desert/, 'Warm'],
    [/cool|blue|nordic|teal|cyan|mint|snow|fog/, 'Cool'],
    [/cinematic|cine|movie|moody|blockbuster|bleach|night city/, 'Cinematic'],
    [/creative|neon|pop|glitch|infrared|lomo|purple|desaturator/, 'Creative'],
    [/natural|clean|neutral|standard/, 'Natural'],
    [/film|negative|slide|reversal|instant|polaroid|kodak|fuji|ilford|agfa|portra|stock/, 'Film'],
  ];
  for (const [pattern, category] of rules) if (pattern.test(text)) return category;
  return 'Film';
}

function photdevId(film) {
  const value = String(film ?? '');
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'filter';
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${slug}-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function photdevLicence(presetId) {
  const approved = String(presetId ?? '').startsWith('scans/');
  return approved ? {
    name: 'CC BY-SA 4.0',
    redistribution: 'approved',
    commercialUse: 'Allowed under CC BY-SA 4.0 with attribution, licence link and share-alike on adaptations.',
    attribution: PHOTDEV_SCANS_ATTRIBUTION,
    sourceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    attributionRequired: true,
  } : {
    name: 'PhotDev API terms (redistribution not stated)',
    redistribution: 'review_required',
    commercialUse: 'Not confirmed by the public PhotDev terms. Served on demand only; not stored for redistribution.',
    attribution: PHOTDEV_REVIEW_ATTRIBUTION,
    sourceUrl: 'https://phot.dev/api/',
    attributionRequired: false,
  };
}

async function photdevFetch(path, accept = 'application/json') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${PHOTDEV_BASE}${path}`, {
      headers: { accept, 'user-agent': 'Esogram/1.0 (+https://esogram.com)' },
      signal: controller.signal,
    });
    if (!response.ok) throw new HttpError(502, 'photdev_unavailable', `PhotDev answered ${response.status}`);
    return response;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, 'photdev_unavailable', 'PhotDev is not reachable right now.');
  } finally {
    clearTimeout(timer);
  }
}

function photdevPublicRow(row) {
  const isOpen = row.source && row.source !== 'photdev';
  const licence = isOpen ? {
    name: row.licence,
    redistribution: row.redistribution_status === 'approved' ? 'approved' : 'review_required',
    commercialUse: row.commercial_use,
    attribution: row.attribution,
    sourceUrl: row.licence_url || row.source_url || undefined,
    attributionRequired: Boolean(row.attribution_required),
  } : photdevLicence(row.preset_id);
  return {
    id: row.id,
    name: row.film,
    maker: row.maker,
    medium: row.medium,
    category: row.category,
    source: row.source || 'photdev',
    sourceUrl: row.source_url || null,
    variants: Number(row.variants ?? 1),
    previewUrl: row.preview_url ?? null,
    lutUrl: `/api/online-filters/${encodeURIComponent(row.id)}/lut`,
    licence,
    downloadStatus: row.download_status,
  };
}

function openSourceStatements(env, stamp) {
  return OPEN_LUT_SOURCES.map((entry) => env.DB.prepare(
    `INSERT INTO photdev_filters (id, film, maker, medium, preset_id, variants, category, preview_url, lut_key, lut_url, lut_size, lut_sha256, licence, attribution, redistribution_status, commercial_use, download_status, updated_at, source, source_url, source_file_url, source_zip_member, source_sha256, licence_url, attribution_required)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET film = excluded.film, maker = excluded.maker, medium = excluded.medium, category = excluded.category, preview_url = excluded.preview_url, licence = excluded.licence, attribution = excluded.attribution, redistribution_status = excluded.redistribution_status, commercial_use = excluded.commercial_use, updated_at = excluded.updated_at, source = excluded.source, source_url = excluded.source_url, source_file_url = excluded.source_file_url, source_zip_member = excluded.source_zip_member, source_sha256 = excluded.source_sha256, licence_url = excluded.licence_url, attribution_required = excluded.attribution_required`
  ).bind(
    entry.id, entry.name, entry.sourceLabel, 'Open LUT', `${entry.source}:${entry.id}`, 1, entry.category,
    entry.previewUrl ? `/api/online-filters/${encodeURIComponent(entry.id)}/preview` : null,
    null, null, null, null, entry.licence, entry.attribution, 'approved', entry.commercialUse,
    'not_downloaded', stamp, entry.source, entry.sourceUrl, entry.fileUrl, entry.zipMember ?? null,
    entry.sha256, entry.licenceUrl, entry.attributionRequired ? 1 : 0
  ));
}

async function ensureOpenLutSources(env, stamp) {
  const marker = await one(env, 'SELECT expires_at FROM photdev_cache WHERE cache_key = ?', OPEN_LUT_SOURCE_MARKER);
  if (marker) return;
  await env.DB.batch(openSourceStatements(env, stamp));
  await run(env, 'INSERT INTO photdev_cache (cache_key, expires_at) VALUES (?,?) ON CONFLICT(cache_key) DO UPDATE SET expires_at = excluded.expires_at', OPEN_LUT_SOURCE_MARKER, 'static');
}

/** Refresh the D1 catalogue from PhotDev at most once per day, and seed approved open LUTs. */
async function ensurePhotDevCatalogue(env, force = false) {
  const stamp = new Date().toISOString();
  await ensureOpenLutSources(env, stamp);
  const cached = await one(env, 'SELECT expires_at FROM photdev_cache WHERE cache_key = ?', 'catalogue');
  const fresh = cached && new Date(cached.expires_at).getTime() > Date.now();
  const count = await one(env, 'SELECT COUNT(*) AS count FROM photdev_filters');
  if (!force && fresh && Number(count?.count ?? 0) > 0) return all(env, 'SELECT * FROM photdev_filters ORDER BY source, maker, film');
  let payload = null;
  try {
    const response = await photdevFetch('/v1/filters');
    payload = await response.json().catch(() => null);
  } catch (err) {
    if (Number(count?.count ?? 0) > 0) return all(env, 'SELECT * FROM photdev_filters ORDER BY source, maker, film');
    throw err;
  }
  if (!payload || !Array.isArray(payload.filters) || payload.filters.length === 0 || payload.filters.length > 500) {
    if (Number(count?.count ?? 0) > 0) return all(env, 'SELECT * FROM photdev_filters ORDER BY source, maker, film');
    throw new HttpError(502, 'photdev_invalid', 'PhotDev returned an unexpected catalogue.');
  }
  const statements = [];
  for (const raw of payload.filters) {
    const film = typeof raw?.film === 'string' ? raw.film.trim().slice(0, 160) : '';
    const maker = typeof raw?.maker === 'string' ? raw.maker.trim().slice(0, 120) : 'Unknown maker';
    const medium = typeof raw?.medium === 'string' ? raw.medium.trim().slice(0, 80) : 'Film';
    const presetId = typeof raw?.preset_id === 'string' ? raw.preset_id.trim().slice(0, 300) : '';
    if (!film || !presetId) continue;
    const licence = photdevLicence(presetId);
    const variants = Array.isArray(raw?.variants) ? raw.variants.length : 1;
    statements.push(env.DB.prepare(
      `INSERT INTO photdev_filters (id, film, maker, medium, preset_id, variants, category, preview_url, lut_key, lut_url, lut_size, lut_sha256, licence, attribution, redistribution_status, commercial_use, download_status, updated_at, source, source_url, source_file_url, source_zip_member, source_sha256, licence_url, attribution_required)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET film = excluded.film, maker = excluded.maker, medium = excluded.medium, preset_id = excluded.preset_id, variants = excluded.variants, category = excluded.category, licence = excluded.licence, attribution = excluded.attribution, redistribution_status = excluded.redistribution_status, commercial_use = excluded.commercial_use, updated_at = excluded.updated_at`
    ).bind(photdevId(film), film, maker, medium, presetId, variants, photdevCategory(medium, film, maker), null, null, null, null, null, licence.name, licence.attribution, licence.redistribution, licence.commercialUse, 'not_downloaded', stamp, 'photdev', 'https://phot.dev/', null, null, null, licence.sourceUrl, licence.attributionRequired ? 1 : 0));
  }
  if (!statements.length && Number(count?.count ?? 0) === 0) throw new HttpError(502, 'photdev_invalid', 'PhotDev returned no usable filters.');
  if (statements.length) await env.DB.batch(statements);
  await run(env, 'INSERT INTO photdev_cache (cache_key, expires_at) VALUES (?,?) ON CONFLICT(cache_key) DO UPDATE SET expires_at = excluded.expires_at',
    'catalogue', new Date(Date.now() + PHOTDEV_CACHE_MS).toISOString());
  return all(env, 'SELECT * FROM photdev_filters ORDER BY source, maker, film');
}

/** GET /api/online-filters?search=&category=&source=&page=1&limit=24 */
async function onlineFiltersRoute(request, env) {
  const url = new URL(request.url);
  const search = String(url.searchParams.get('search') ?? '').trim().slice(0, 80).toLowerCase();
  const category = String(url.searchParams.get('category') ?? '').trim().slice(0, 60);
  const source = String(url.searchParams.get('source') ?? '').trim().slice(0, 40);
  const pageValue = Number(url.searchParams.get('page') ?? 1);
  const limitValue = Number(url.searchParams.get('limit') ?? 24);
  const page = Math.max(1, Math.min(99, Number.isFinite(pageValue) ? Math.floor(pageValue) : 1));
  const limit = Math.max(1, Math.min(48, Number.isFinite(limitValue) ? Math.floor(limitValue) : 24));
  const rows = await ensurePhotDevCatalogue(env);
  const categories = [...new Set(rows.map((row) => row.category))].sort();
  const sources = [...new Set(rows.map((row) => row.source || 'photdev'))].sort();
  const makers = [...new Set(rows.map((row) => row.maker).filter(Boolean))].sort();
  const filtered = rows.filter((row) => {
    const rowSource = row.source || 'photdev';
    if (category && row.category !== category) return false;
    if (source === 'open' ? rowSource === 'photdev' : source && rowSource !== source) return false;
    if (!search) return true;
    return `${row.film} ${row.maker} ${row.medium} ${row.category} ${row.source ?? ''}`.toLowerCase().includes(search);
  });
  const start = (page - 1) * limit;
  return json({
    filters: filtered.slice(start, start + limit).map(photdevPublicRow),
    total: filtered.length,
    page,
    limit,
    categories,
    sources,
    makers,
  });
}

/** Validate any supported .cube text: size 2-65, valid header, enough RGB rows, bounded size. */
function validatePhotDevLut(text) {
  if (typeof text !== 'string' || !text || text.length > PHOTDEV_MAX_LUT_BYTES || text.includes('\u0000')) return null;
  if (/<html|<!doctype/i.test(text.slice(0, 500))) return null;
  const sizeMatch = /LUT_3D_SIZE\s+(\d+)\b/i.exec(text);
  const size = sizeMatch ? Number(sizeMatch[1]) : 0;
  if (!Number.isInteger(size) || size < 2 || size > 65) return null;
  const lines = text.split(/\r?\n/);
  let rows = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || /^[A-Za-z_]/.test(line)) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 3 && parts.slice(0, 3).every((part) => Number.isFinite(Number(part)))) rows += 1;
  }
  if (rows < size * size * size || rows > size * size * size + 64) return null;
  return text;
}

async function photdevSha256Hex(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function trustedSourceUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new HttpError(502, 'untrusted_source', 'Filter source URL is invalid.'); }
  if (url.protocol !== 'https:' || !OPEN_SOURCE_HOSTS.has(url.hostname)) {
    throw new HttpError(502, 'untrusted_source', 'Filter source host is not trusted.');
  }
  return url;
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream !== 'function') throw new HttpError(502, 'zip_unsupported', 'This runtime cannot unpack filter packs.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Read one member from a ZIP archive without loading any other member. */
async function extractZipEntry(bytes, memberName) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const floor = Math.max(0, bytes.length - 65557);
  for (let offset = bytes.length - 22; offset >= floor; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new HttpError(502, 'invalid_zip', 'Filter pack is not a valid ZIP file.');
  const entryCount = view.getUint16(eocd + 10, true);
  const directoryOffset = view.getUint32(eocd + 16, true);
  let cursor = directoryOffset;
  const decoder = new TextDecoder();
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (name === memberName) {
      if (uncompressedSize > PHOTDEV_MAX_LUT_BYTES) throw new HttpError(502, 'lut_too_large', 'Filter file is too large.');
      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) throw new HttpError(502, 'invalid_zip', 'Filter pack entry is invalid.');
      const localName = view.getUint16(localOffset + 26, true);
      const localExtra = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localName + localExtra;
      if (dataStart + compressedSize > bytes.length) throw new HttpError(502, 'invalid_zip', 'Filter pack entry is truncated.');
      const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return compressed.slice();
      if (method === 8) return inflateRaw(compressed);
      throw new HttpError(502, 'invalid_zip', 'Filter pack compression method is not supported.');
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new HttpError(404, 'missing_asset', 'This filter file is not inside its source pack.');
}

/** Download one curated open LUT, verify its SHA-256 and return validated .cube text. */
async function fetchOpenLut(entry) {
  const sourceUrl = trustedSourceUrl(entry.fileUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(sourceUrl.toString(), {
      headers: { accept: entry.zipMember ? 'application/zip, application/octet-stream' : 'text/plain, application/octet-stream', 'user-agent': 'Esogram/1.0 (+https://esogram.com)' },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok) throw new HttpError(502, 'source_unavailable', `Filter source answered ${response.status}.`);
    if (response.url) trustedSourceUrl(response.url);
    const length = Number(response.headers.get('content-length') ?? 0);
    const cap = entry.zipMember ? PHOTDEV_MAX_ZIP_BYTES : PHOTDEV_MAX_LUT_BYTES;
    if (Number.isFinite(length) && length > cap) throw new HttpError(502, 'lut_too_large', 'Filter source file is too large.');
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > cap) throw new HttpError(502, 'lut_too_large', 'Filter source file is too large.');
    let bytes = buffer;
    if (entry.zipMember) bytes = await extractZipEntry(buffer, entry.zipMember);
    if (bytes.byteLength > PHOTDEV_MAX_LUT_BYTES) throw new HttpError(502, 'lut_too_large', 'Filter file is too large.');
    const sha = await photdevSha256Hex(bytes);
    if (entry.sha256 && sha !== entry.sha256) throw new HttpError(502, 'checksum_mismatch', 'Filter file checksum does not match the approved source.');
    const text = new TextDecoder().decode(bytes);
    const valid = validatePhotDevLut(text);
    if (!valid) throw new HttpError(502, 'photdev_invalid_lut', 'The filter source returned an invalid LUT.');
    return { text: valid, sha, size: bytes.byteLength };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, 'source_unavailable', 'Filter source is not reachable right now.');
  } finally {
    clearTimeout(timer);
  }
}

async function storeApprovedLut(env, row, text, sha, size) {
  const key = `online-luts/${sha}.cube`;
  if (env.FILES) {
    const existing = await env.FILES.head(key).catch(() => null);
    if (!existing) await env.FILES.put(key, text, { httpMetadata: { contentType: 'text/plain; charset=utf-8' } });
  }
  await run(env, 'UPDATE photdev_filters SET lut_key = ?, lut_url = ?, lut_size = ?, lut_sha256 = ?, download_status = ?, updated_at = ? WHERE id = ?',
    key, `/api/online-filters/${encodeURIComponent(row.id)}/lut`, size, sha, 'stored', new Date().toISOString(), row.id);
  return key;
}

async function photdevLutResponse(request, env, params) {
  let id = String(params?.id ?? '');
  try { id = decodeURIComponent(id); } catch { /* keep raw id */ }
  id = id.slice(0, 120);
  if (!id) throw new HttpError(400, 'missing_filter', 'Say which filter you want.');
  const row = await one(env, 'SELECT * FROM photdev_filters WHERE id = ?', id);
  if (!row) throw new HttpError(404, 'not_found', 'No such online filter. Refresh the catalogue and try again.');
  const approved = row.redistribution_status === 'approved';
  if (approved && row.lut_key && env.FILES) {
    const object = await env.FILES.get(row.lut_key);
    if (object) {
      return new Response(object.body, {
        headers: {
          ...CORS,
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'public, max-age=86400',
          'x-esogram-licence': 'approved',
          'x-esogram-sha256': row.lut_sha256 || '',
        },
      });
    }
  }
  const isOpen = row.source && row.source !== 'photdev';
  const pendingKey = row.id;
  let task = onlineFilterPending.get(pendingKey);
  if (!task) {
    task = (async () => {
      if (isOpen) {
        const entry = getOpenSourceById().get(row.id);
        if (!entry) throw new HttpError(404, 'not_found', 'This filter source is not in the approved catalogue.');
        if (!approved) throw new HttpError(403, 'not_approved', 'This filter licence is not approved for download.');
        const result = await fetchOpenLut(entry);
        await storeApprovedLut(env, row, result.text, result.sha, result.size);
        return { text: result.text, sha: result.sha, approved: true };
      }
      const response = await photdevFetch(`/v1/lut?preset_id=${encodeURIComponent(row.preset_id)}&size=33`, 'text/plain');
      const body = validatePhotDevLut(await response.text());
      if (!body) throw new HttpError(502, 'photdev_invalid_lut', 'PhotDev returned an invalid LUT.');
      const sha = await photdevSha256Hex(body);
      if (approved) await storeApprovedLut(env, row, body, sha, new Blob([body]).size);
      return { text: body, sha, approved };
    })();
    onlineFilterPending.set(pendingKey, task);
    task.finally(() => { if (onlineFilterPending.get(pendingKey) === task) onlineFilterPending.delete(pendingKey); }).catch(() => {});
  }
  const result = await task;
  return new Response(result.text, {
    headers: {
      ...CORS,
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': result.approved ? 'public, max-age=86400' : 'private, max-age=3600',
      'x-esogram-licence': result.approved ? 'approved' : 'review_required',
      'x-esogram-sha256': result.sha,
    },
  });
}

/** GET /api/online-filters/:id/preview — small source preview image cached in R2. */
async function photdevPreviewRoute(request, env, params) {
  let id = String(params?.id ?? '');
  try { id = decodeURIComponent(id); } catch { /* keep raw id */ }
  const row = await one(env, 'SELECT * FROM photdev_filters WHERE id = ?', id.slice(0, 120));
  const entry = getOpenSourceById().get(id);
  if (!row || !entry?.previewUrl) throw new HttpError(404, 'not_found', 'No preview image for this filter.');
  const key = `online-previews/${row.id}`;
  if (env.FILES) {
    const object = await env.FILES.get(key);
    if (object) return new Response(object.body, { headers: { ...CORS, 'content-type': object.httpMetadata?.contentType || 'image/jpeg', 'cache-control': 'public, max-age=604800' } });
  }
  let task = onlinePreviewPending.get(id);
  if (!task) {
    task = (async () => {
      const sourceUrl = trustedSourceUrl(entry.previewUrl);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(sourceUrl.toString(), { headers: { 'user-agent': 'Esogram/1.0 (+https://esogram.com)' }, signal: controller.signal });
        if (!response.ok) throw new HttpError(502, 'source_unavailable', 'Preview source is not reachable.');
        if (response.url) trustedSourceUrl(response.url);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.byteLength || bytes.byteLength > 2 * 1024 * 1024) throw new HttpError(502, 'preview_too_large', 'Preview image is too large.');
        const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
        if (!isJpeg && !isPng) throw new HttpError(502, 'invalid_preview', 'Preview source is not an image.');
        const type = isPng ? 'image/png' : 'image/jpeg';
        if (env.FILES) await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
        return { bytes, type };
      } catch (err) {
        if (err instanceof HttpError) throw err;
        throw new HttpError(502, 'source_unavailable', 'Preview source is not reachable.');
      } finally {
        clearTimeout(timer);
      }
    })();
    onlinePreviewPending.set(id, task);
    task.finally(() => { if (onlinePreviewPending.get(id) === task) onlinePreviewPending.delete(id); }).catch(() => {});
  }
  const image = await task;
  return new Response(image.bytes, { headers: { ...CORS, 'content-type': image.type, 'cache-control': 'public, max-age=604800' } });
}

async function onlineFilterFavoriteSaveRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const filterId = String(body.filterId ?? '').trim().slice(0, 120);
  if (!filterId) throw new HttpError(400, 'missing_filter', 'Say which filter to favourite.');
  await ensurePhotDevCatalogue(env);
  const row = await one(env, 'SELECT id FROM photdev_filters WHERE id = ?', filterId);
  if (!row) throw new HttpError(404, 'not_found', 'No such online filter.');
  await run(env, 'INSERT INTO online_filter_favorites (id, user_id, filter_id, created_at) VALUES (?,?,?,?) ON CONFLICT(user_id, filter_id) DO NOTHING', crypto.randomUUID(), user.id, filterId, now());
  return json({ favorite: true }, 201);
}

async function onlineFilterFavoriteRemoveRoute(request, env, params) {
  const user = await requireUser(request, env);
  const filterId = String(params?.id ?? '').slice(0, 120);
  await run(env, 'DELETE FROM online_filter_favorites WHERE user_id = ? AND filter_id = ?', user.id, filterId);
  return json({ favorite: false });
}

async function onlineFilterFavoritesRoute(request, env) {
  const user = await requireUser(request, env);
  await ensurePhotDevCatalogue(env);
  const rows = await all(env, 'SELECT f.* FROM online_filter_favorites x JOIN photdev_filters f ON f.id = x.filter_id WHERE x.user_id = ? ORDER BY x.created_at DESC LIMIT 100', user.id);
  return json({ filters: rows.map(photdevPublicRow) });
}

async function onlineFilterRecentSaveRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const filterId = String(body.filterId ?? '').trim().slice(0, 120);
  if (!filterId) throw new HttpError(400, 'missing_filter', 'Say which filter you used.');
  await ensurePhotDevCatalogue(env);
  const row = await one(env, 'SELECT id FROM photdev_filters WHERE id = ?', filterId);
  if (!row) throw new HttpError(404, 'not_found', 'No such online filter.');
  await run(env, 'INSERT INTO online_filter_recents (user_id, filter_id, used_at) VALUES (?,?,?) ON CONFLICT(user_id, filter_id) DO UPDATE SET used_at = excluded.used_at', user.id, filterId, now());
  await run(env, 'DELETE FROM online_filter_recents WHERE user_id = ? AND filter_id NOT IN (SELECT filter_id FROM online_filter_recents WHERE user_id = ? ORDER BY used_at DESC LIMIT 50)', user.id, user.id);
  return json({ recent: true }, 201);
}

async function onlineFilterRecentRoute(request, env) {
  const user = await requireUser(request, env);
  await ensurePhotDevCatalogue(env);
  const rows = await all(env, 'SELECT f.* FROM online_filter_recents x JOIN photdev_filters f ON f.id = x.filter_id WHERE x.user_id = ? ORDER BY x.used_at DESC LIMIT 50', user.id);
  return json({ filters: rows.map(photdevPublicRow) });
}

/* -------------------------------------------------------------------------- */
/* GIPHY — cached trending/search + favorites and recents per account         */
/* -------------------------------------------------------------------------- */

const GIPHY_BASE = 'https://api.giphy.com/v1';
const GIPHY_CACHE_MS = 10 * 60 * 1000;
const GIPHY_PAGE = 24;

const GIPHY_CATEGORIES = [
  { name: 'Reactions', slug: 'reactions' },
  { name: 'Animals', slug: 'animals' },
  { name: 'Emotions', slug: 'emotions' },
  { name: 'Memes', slug: 'memes' },
  { name: 'Food & Drink', slug: 'food-drink' },
  { name: 'Sports', slug: 'sports' },
  { name: 'Entertainment', slug: 'entertainment' },
  { name: 'Actions', slug: 'actions' },
];

function giphyImage(raw) {
  return {
    url: String(raw?.url ?? ''),
    width: raw?.width ? String(raw.width) : undefined,
    height: raw?.height ? String(raw.height) : undefined,
    mp4: raw?.mp4 ? String(raw.mp4) : undefined,
  };
}

/** One GIPHY item in the shape the app stores. */
function giphyItem(raw, isSticker) {
  const images = raw?.images ?? {};
  const rating = ['g', 'pg', 'pg-13', 'r'].includes(String(raw?.rating)) ? String(raw.rating) : 'g';
  return {
    id: String(raw?.id ?? ''),
    title: String(raw?.title ?? 'GIF'),
    username: String(raw?.username ?? ''),
    rating,
    images: {
      fixed_width: giphyImage(images.fixed_width),
      original: giphyImage(images.original),
      preview_gif: giphyImage(images.preview_gif ?? images.fixed_width),
      downsized: giphyImage(images.downsized ?? images.original),
    },
    isSticker: Boolean(isSticker),
    isFavorite: false,
    isRecent: false,
  };
}

/** A stored row (favorites, recents) back to the full item. */
function giphyRow(row, flag) {
  const url = row.gif_url ?? '';
  return {
    id: row.gif_id,
    title: row.title ?? 'GIF',
    username: '',
    rating: 'g',
    images: {
      fixed_width: { url, mp4: row.gif_mp4 ?? undefined },
      original: { url, mp4: row.gif_mp4 ?? undefined },
      preview_gif: { url: row.preview_url ?? url },
      downsized: { url },
    },
    isSticker: Boolean(row.is_sticker),
    isFavorite: flag === 'favorite',
    isRecent: flag === 'recent',
  };
}

async function giphyRequest(env, path, params = {}) {
  const key = String(env.GIPHY_API_KEY ?? '').trim();
  if (!key) throw new HttpError(503, 'giphy_not_configured', 'GIPHY_API_KEY is not set');
  const query = new URLSearchParams({ api_key: key, rating: 'pg-13', lang: 'en', ...params });
  const response = await fetch(`${GIPHY_BASE}${path}?${query.toString()}`);
  if (!response.ok) {
    throw new HttpError(502, 'giphy_error', `GIPHY answered ${response.status}`);
  }
  return response.json();
}

/** One D1 cache row per query for ten minutes; this is the Redis role in D1. */
async function giphyCached(env, path, params = {}) {
  const cacheKey = `${path}?${Object.keys(params)
    .sort()
    .map((name) => `${name}=${params[name]}`)
    .join('&')}`;
  const row = await one(env, 'SELECT payload_json, expires_at FROM giphy_cache WHERE cache_key = ?', cacheKey);
  if (row && new Date(row.expires_at).getTime() > Date.now()) {
    try {
      return JSON.parse(row.payload_json);
    } catch {
      // A broken row is replaced below.
    }
  }
  const data = await giphyRequest(env, path, params);
  const expires = new Date(Date.now() + GIPHY_CACHE_MS).toISOString();
  await run(
    env,
    'INSERT INTO giphy_cache (cache_key, payload_json, expires_at) VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, expires_at = excluded.expires_at',
    cacheKey,
    JSON.stringify(data),
    expires
  );
  return data;
}

function giphyQuery(url) {
  const value = Number(url.searchParams.get('limit') ?? GIPHY_PAGE);
  return String(Math.max(1, Math.min(50, Number.isFinite(value) ? value : GIPHY_PAGE)));
}

/** GET /api/giphy/trending?type=stickers — the first paint of the picker. */
async function giphyTrendingRoute(request, env) {
  const url = new URL(request.url);
  const stickers = url.searchParams.get('type') === 'stickers';
  const data = await giphyCached(env, stickers ? '/stickers/trending' : '/gifs/trending', {
    limit: giphyQuery(url),
    offset: '0',
  });
  return json({ gifs: (data.data ?? []).map((raw) => giphyItem(raw, stickers)) });
}

/** GET /api/giphy/search?q=…&type=gifs|stickers */
async function giphySearchRoute(request, env) {
  const url = new URL(request.url);
  const q = String(url.searchParams.get('q') ?? '').trim().slice(0, 80);
  if (!q) throw new HttpError(400, 'missing_query', 'Type something to search');
  const stickers = url.searchParams.get('type') === 'stickers';
  const data = await giphyCached(env, stickers ? '/stickers/search' : '/gifs/search', {
    q,
    limit: giphyQuery(url),
    offset: '0',
  });
  return json({ gifs: (data.data ?? []).map((raw) => giphyItem(raw, stickers)) });
}

/** GET /api/giphy/gif/:gifId — one GIF for the detail screen and a deep link. */
async function giphyGifRoute(request, env, params) {
  const id = String(params?.id ?? '').slice(0, 120);
  if (!id) throw new HttpError(400, 'missing_gif', 'Say which GIF');
  const data = await giphyCached(env, `/gifs/${encodeURIComponent(id)}`);
  if (!data?.data?.id) throw new HttpError(404, 'not_found', 'No such GIF');
  return json({ gif: giphyItem(data.data, false) });
}

/** GET /api/giphy/categories — the fixed channel shelf under the search. */
async function giphyCategoriesRoute() {
  return json({ categories: GIPHY_CATEGORIES });
}

/** POST /api/giphy/favorite — store one GIF for this account. */
async function giphyFavoriteSaveRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const gif = body.gif ?? body;
  const gifId = String(gif.gifId ?? gif.id ?? '').trim().slice(0, 120);
  const gifUrl = String(gif.gifUrl ?? gif.images?.fixed_width?.url ?? '').trim().slice(0, 500);
  if (!gifId || !gifUrl) throw new HttpError(400, 'missing_gif', 'A GIF needs an id and a url');
  await run(
    env,
    `INSERT INTO giphy_favorites (id, user_id, gif_id, gif_url, gif_mp4, preview_url, title, is_sticker, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, gif_id) DO UPDATE SET gif_url = excluded.gif_url, gif_mp4 = excluded.gif_mp4,
       preview_url = excluded.preview_url, title = excluded.title, is_sticker = excluded.is_sticker`,
    crypto.randomUUID(),
    user.id,
    gifId,
    gifUrl,
    gif.gifMp4 ? String(gif.gifMp4).slice(0, 500) : null,
    gif.previewUrl ? String(gif.previewUrl).slice(0, 500) : null,
    gif.title ? String(gif.title).slice(0, 200) : null,
    gif.isSticker ? 1 : 0,
    now()
  );
  return json({ favorite: true }, 201);
}

/** DELETE /api/giphy/favorite/:gifId */
async function giphyFavoriteRemoveRoute(request, env, params) {
  const user = await requireUser(request, env);
  const gifId = String(params?.id ?? '').slice(0, 120);
  await run(env, 'DELETE FROM giphy_favorites WHERE user_id = ? AND gif_id = ?', user.id, gifId);
  return json({ favorite: false });
}

/** GET /api/giphy/favorites */
async function giphyFavoritesRoute(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    'SELECT * FROM giphy_favorites WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
    user.id
  );
  return json({ favorites: rows.map((row) => giphyRow(row, 'favorite')) });
}

/** POST /api/giphy/recent — the last GIFs this account used. */
async function giphyRecentSaveRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const gif = body.gif ?? body;
  const gifId = String(gif.gifId ?? gif.id ?? '').trim().slice(0, 120);
  const gifUrl = String(gif.gifUrl ?? gif.images?.fixed_width?.url ?? '').trim().slice(0, 500);
  if (!gifId || !gifUrl) throw new HttpError(400, 'missing_gif', 'A GIF needs an id and a url');
  await run(
    env,
    `INSERT INTO giphy_recents (id, user_id, gif_id, gif_url, gif_mp4, preview_url, title, is_sticker, used_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, gif_id) DO UPDATE SET used_at = excluded.used_at,
       gif_url = excluded.gif_url, gif_mp4 = excluded.gif_mp4, preview_url = excluded.preview_url,
       title = excluded.title, is_sticker = excluded.is_sticker`,
    crypto.randomUUID(),
    user.id,
    gifId,
    gifUrl,
    gif.gifMp4 ? String(gif.gifMp4).slice(0, 500) : null,
    gif.previewUrl ? String(gif.previewUrl).slice(0, 500) : null,
    gif.title ? String(gif.title).slice(0, 200) : null,
    gif.isSticker ? 1 : 0,
    now()
  );
  return json({ recent: true }, 201);
}

/** GET /api/giphy/recent */
async function giphyRecentRoute(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    'SELECT * FROM giphy_recents WHERE user_id = ? ORDER BY used_at DESC LIMIT 24',
    user.id
  );
  return json({ recent: rows.map((row) => giphyRow(row, 'recent')) });
}

/* -------------------------------------------------------------------------- */
/* Filters — presets, custom filters, favorites and recents per account        */
/* -------------------------------------------------------------------------- */

const FILTER_CATEGORIES = ['CLASSIC', 'VINTAGE', 'CINEMATIC', 'BEAUTY', 'BLACK_WHITE', 'CUSTOM'];

/** Same ids and numbers as config/filters.ts, so a deep link always resolves. */
const FILTER_SEED = [
  ['original', 'Normal', 'CLASSIC', {}],
  ['clarendon', 'Clarendon', 'CLASSIC', { brightness: 1.06, contrast: 1.2, saturation: 1.16, warmth: 0.04, tintColor: '#3B6EA5', tintIntensity: 0.1 }],
  ['juno', 'Juno', 'CLASSIC', { brightness: 1.04, contrast: 1.1, saturation: 1.3, warmth: 0.2, tintColor: '#FF7A00', tintIntensity: 0.1 }],
  ['gingham', 'Gingham', 'VINTAGE', { brightness: 1.08, contrast: 0.95, saturation: 0.9, fade: 0.14, tintColor: '#F4E7D3', tintIntensity: 0.16 }],
  ['lark', 'Lark', 'BEAUTY', { brightness: 1.1, contrast: 1.05, saturation: 1.1, warmth: 0.05, tintColor: '#87CEEB', tintIntensity: 0.08 }],
  ['moon', 'Moon', 'BLACK_WHITE', { brightness: 1.02, contrast: 1.15, grayscale: 0.35, tintColor: '#8E8E8E', tintIntensity: 0.1 }],
  ['reyes', 'Reyes', 'VINTAGE', { brightness: 1.05, contrast: 0.92, saturation: 0.85, warmth: 0.12, fade: 0.18, sepia: 0.2 }],
  ['valencia', 'Valencia', 'CLASSIC', { brightness: 1.08, contrast: 1.05, saturation: 1.15, warmth: 0.18, fade: 0.08 }],
  ['xpro', 'X-Pro II', 'CLASSIC', { contrast: 1.15, saturation: 1.2, warmth: 0.1, grain: 0.15 }],
  ['lofi', 'Lo-Fi', 'VINTAGE', { contrast: 1.25, saturation: 1.2, vignette: 0.35, grain: 0.1 }],
  ['aden', 'Aden', 'BEAUTY', { brightness: 1.06, contrast: 0.95, saturation: 0.9, tintColor: '#E8B7B0', tintIntensity: 0.12 }],
  ['perpetua', 'Perpetua', 'CLASSIC', { brightness: 1.05, contrast: 1.05, saturation: 0.95, tintColor: '#7FC7B0', tintIntensity: 0.1 }],
  ['nashville', 'Nashville', 'VINTAGE', { brightness: 1.08, contrast: 1.05, warmth: 0.15, fade: 0.06, tintColor: '#E8B7B0', tintIntensity: 0.1 }],
  ['sierra', 'Sierra', 'VINTAGE', { brightness: 1.05, contrast: 0.9, saturation: 0.85, warmth: 0.18, vignette: 0.25 }],
  ['hudson', 'Hudson', 'CLASSIC', { brightness: 1.02, contrast: 1.15, saturation: 0.9, tintColor: '#A8C7E8', tintIntensity: 0.15 }],
  ['kelvin', 'Kelvin', 'BEAUTY', { brightness: 1.1, contrast: 1.05, saturation: 1.25, warmth: 0.25, vignette: 0.18 }],
  ['maven', 'Maven', 'VINTAGE', { brightness: 1.05, saturation: 0.9, sepia: 0.25, vignette: 0.25 }],
  ['stinson', 'Stinson', 'BEAUTY', { brightness: 1.12, contrast: 0.98, saturation: 0.85, fade: 0.1, tintColor: '#C9B7E8', tintIntensity: 0.08 }],
  ['vesper', 'Vesper', 'BEAUTY', { brightness: 1.1, contrast: 1.05, saturation: 1.1, warmth: 0.2 }],
  ['noir', 'Noir', 'BLACK_WHITE', { brightness: 0.98, contrast: 1.25, grayscale: 1, grain: 0.12, vignette: 0.2 }],
  ['silver', 'Silver', 'BLACK_WHITE', { brightness: 1.08, contrast: 0.95, grayscale: 1, fade: 0.12 }],
  ['film', 'Film', 'CINEMATIC', { contrast: 1.1, saturation: 0.9, grain: 0.25, vignette: 0.35, fade: 0.1 }],
  ['teal-orange', 'Teal & Orange', 'CINEMATIC', { contrast: 1.15, saturation: 1.15, warmth: 0.12, tintColor: '#1F8A8A', tintIntensity: 0.12 }],
  ['golden-hour', 'Golden Hour', 'BEAUTY', { brightness: 1.08, saturation: 1.05, warmth: 0.22, tintColor: '#FFC98A', tintIntensity: 0.12 }],
  ['soft-glow', 'Soft Glow', 'BEAUTY', { brightness: 1.12, contrast: 0.9, saturation: 1.05, fade: 0.15 }],
  ['peach', 'Peach', 'BEAUTY', { warmth: 0.15, tintColor: '#FFB7A0', tintIntensity: 0.1 }],
  ['night', 'Night', 'CINEMATIC', { brightness: 0.92, contrast: 1.2, saturation: 0.9, tintColor: '#2B3F8A', tintIntensity: 0.2 }],
];

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback));
}

/** Every param in range, so a saved filter cannot break a preview. */
function filterParams(input) {
  const raw = input && typeof input === 'object' ? input : {};
  return {
    brightness: clampNumber(raw.brightness, 0.4, 1.8, 1),
    contrast: clampNumber(raw.contrast, 0.4, 1.8, 1),
    saturation: clampNumber(raw.saturation, 0, 2, 1),
    warmth: clampNumber(raw.warmth, -1, 1, 0),
    vignette: clampNumber(raw.vignette, 0, 1, 0),
    grain: clampNumber(raw.grain, 0, 1, 0),
    fade: clampNumber(raw.fade, 0, 1, 0),
    sepia: clampNumber(raw.sepia, 0, 1, 0),
    grayscale: clampNumber(raw.grayscale, 0, 1, 0),
    tintColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.tintColor ?? '')) ? String(raw.tintColor) : '#FFFFFF',
    tintIntensity: clampNumber(raw.tintIntensity, 0, 0.6, 0),
  };
}

let filterSeedReady = false;

/** The built-in preset rows, once per isolate. */
async function ensureFilterSeed(env) {
  if (filterSeedReady) return;
  const statements = FILTER_SEED.map(([id, name, category, params]) =>
    env.DB.prepare(
      `INSERT INTO filters (id, name, category, params_json, is_custom, uses_count, is_public, created_at)
       VALUES (?,?,?,?,0,0,1,?) ON CONFLICT(id) DO NOTHING`
    ).bind(id, name, category, JSON.stringify(filterParams(params)), '2026-01-01T00:00:00.000Z')
  );
  if (statements.length) await env.DB.batch(statements);
  filterSeedReady = true;
}

/** The signed-in account, or null for a public read. */
async function filterViewer(request, env) {
  try {
    return await requireUser(request, env);
  } catch {
    return null;
  }
}

async function filterFavoriteIds(env, user) {
  if (!user) return new Set();
  const rows = await all(env, 'SELECT filter_id FROM filter_favorites WHERE user_id = ?', user.id);
  return new Set(rows.map((row) => row.filter_id));
}

/** One filter row in the shape the app stores. */
function filterResponse(row, favoriteIds) {
  let params = {};
  try {
    params = JSON.parse(row.params_json ?? '{}');
  } catch {
    params = {};
  }
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    params: filterParams(params),
    preview_url: row.preview_url ?? null,
    is_custom: Boolean(row.is_custom),
    creator_id: row.creator_id ?? null,
    creator_username: row.creator_username ?? null,
    uses_count: Number(row.uses_count ?? 0),
    is_favorite: favoriteIds.has(row.id),
    is_public: Boolean(row.is_public),
    created_at: row.created_at,
  };
}

const FILTER_SELECT =
  'SELECT f.*, u.username AS creator_username FROM filters f LEFT JOIN users u ON u.id = f.creator_id';

/** GET /api/filters?category=&q=&mode= — built-in presets and public customs. */
async function filtersRoute(request, env) {
  await ensureFilterSeed(env);
  const url = new URL(request.url);
  const category = String(url.searchParams.get('category') ?? '').toUpperCase();
  const q = String(url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 40);
  const viewer = await filterViewer(request, env);
  const favoriteIds = await filterFavoriteIds(env, viewer);

  let sql = `${FILTER_SELECT} WHERE (f.is_custom = 0 OR f.is_public = 1)`;
  const args = [];
  if (FILTER_CATEGORIES.includes(category)) {
    sql += ' AND f.category = ?';
    args.push(category);
  }
  if (q) {
    sql += ' AND lower(f.name) LIKE ?';
    args.push(`%${q}%`);
  }
  sql += ' ORDER BY f.is_custom ASC, f.uses_count DESC, f.created_at ASC LIMIT 150';
  const rows = await all(env, sql, ...args);
  return json({ filters: rows.map((row) => filterResponse(row, favoriteIds)) });
}

/** GET /api/filters/my — the signed-in creator's own filters. */
async function myFiltersRoute(request, env) {
  const user = await requireUser(request, env);
  const favoriteIds = await filterFavoriteIds(env, user);
  const rows = await all(
    env,
    `${FILTER_SELECT} WHERE f.creator_id = ? ORDER BY f.created_at DESC LIMIT 100`,
    user.id
  );
  return json({ filters: rows.map((row) => filterResponse(row, favoriteIds)) });
}

/** GET /api/filters/favorites — the filters this account kept. */
async function favoriteFiltersRoute(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `${FILTER_SELECT} JOIN filter_favorites ff ON ff.filter_id = f.id WHERE ff.user_id = ? ORDER BY ff.created_at DESC LIMIT 100`,
    user.id
  );
  return json({ filters: rows.map((row) => filterResponse(row, new Set(rows.map((item) => item.id)))) });
}

/** GET /api/filters/:filterId — one filter, for a deep link. */
async function filterByIdRoute(request, env, params) {
  await ensureFilterSeed(env);
  const id = String(params?.id ?? '').slice(0, 60);
  if (!id) throw new HttpError(400, 'missing_filter', 'Say which filter');
  const viewer = await filterViewer(request, env);
  const favoriteIds = await filterFavoriteIds(env, viewer);
  const row = await one(env, `${FILTER_SELECT} WHERE f.id = ?`, id);
  if (!row) throw new HttpError(404, 'not_found', 'No such filter');
  if (row.is_custom && !row.is_public) {
    const owner = String(row.creator_id ?? '') === String(viewer?.id ?? '');
    if (!owner) throw new HttpError(403, 'private_filter', 'This filter is private');
  }
  return json({ filter: filterResponse(row, favoriteIds) });
}

/** POST /api/filters/custom — save a creator's own filter. */
async function createFilterRoute(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? '').trim().slice(0, 30);
  if (!name) throw new HttpError(400, 'missing_name', 'Give the filter a name');
  const category = FILTER_CATEGORIES.includes(String(body.category)) ? String(body.category) : 'CUSTOM';
  const id = `f_${crypto.randomUUID()}`;
  const isPublic = body.isPublic === false ? 0 : 1;
  await run(
    env,
    `INSERT INTO filters (id, name, category, params_json, preview_url, is_custom, creator_id, uses_count, is_public, created_at)
     VALUES (?,?,?,?,?,1,?,0,?,?)`,
    id,
    name,
    category,
    JSON.stringify(filterParams(body.params)),
    body.previewUrl ? String(body.previewUrl).slice(0, 500) : null,
    user.id,
    isPublic,
    now()
  );
  const row = await one(env, `${FILTER_SELECT} WHERE f.id = ?`, id);
  return json({ filter: filterResponse(row, new Set()) }, 201);
}

/** POST /api/filters/:filterId/favorite */
async function favoriteFilterRoute(request, env, params) {
  const user = await requireUser(request, env);
  const id = String(params?.id ?? '').slice(0, 60);
  if (!id) throw new HttpError(400, 'missing_filter', 'Say which filter');
  await ensureFilterSeed(env);
  const row = await one(env, 'SELECT id FROM filters WHERE id = ?', id);
  if (!row) throw new HttpError(404, 'not_found', 'No such filter');
  await run(
    env,
    'INSERT INTO filter_favorites (id, user_id, filter_id, created_at) VALUES (?,?,?,?) ON CONFLICT(user_id, filter_id) DO NOTHING',
    crypto.randomUUID(),
    user.id,
    id,
    now()
  );
  return json({ favorite: true }, 201);
}

/** DELETE /api/filters/:filterId/favorite */
async function unfavoriteFilterRoute(request, env, params) {
  const user = await requireUser(request, env);
  const id = String(params?.id ?? '').slice(0, 60);
  await run(env, 'DELETE FROM filter_favorites WHERE user_id = ? AND filter_id = ?', user.id, id);
  return json({ favorite: false });
}

/** POST /api/filters/:filterId/use — one use, for the creator's count. */
async function useFilterRoute(request, env, params) {
  const user = await requireUser(request, env);
  const id = String(params?.id ?? '').slice(0, 60);
  if (!id) throw new HttpError(400, 'missing_filter', 'Say which filter');
  await ensureFilterSeed(env);
  const row = await one(env, 'SELECT id FROM filters WHERE id = ?', id);
  if (!row) throw new HttpError(404, 'not_found', 'No such filter');
  await run(env, 'UPDATE filters SET uses_count = uses_count + 1 WHERE id = ?', id);
  await run(
    env,
    'INSERT INTO filter_recents (id, user_id, filter_id, used_at) VALUES (?,?,?,?) ON CONFLICT(user_id, filter_id) DO UPDATE SET used_at = excluded.used_at',
    crypto.randomUUID(),
    user.id,
    id,
    now()
  );
  const body = await request.json().catch(() => ({}));
  const surface = ['story', 'post', 'reel'].includes(String(body.surface)) ? String(body.surface) : 'story';
  await run(
    env,
    'INSERT INTO story_filter_uses (id, user_id, filter_id, surface, created_at) VALUES (?,?,?,?,?)',
    crypto.randomUUID(),
    user.id,
    id,
    surface,
    now()
  );
  const updated = await one(env, 'SELECT uses_count FROM filters WHERE id = ?', id);
  return json({ uses: Number(updated?.uses_count ?? 0) });
}

/** DELETE /api/filters/:filterId — a creator removes their own custom filter. */
async function deleteFilterRoute(request, env, params) {
  const user = await requireUser(request, env);
  const id = String(params?.id ?? '').slice(0, 60);
  const row = await one(env, 'SELECT id, creator_id, is_custom FROM filters WHERE id = ?', id);
  if (!row) throw new HttpError(404, 'not_found', 'No such filter');
  if (!row.is_custom || String(row.creator_id ?? '') !== String(user.id)) {
    throw new HttpError(403, 'not_owner', 'Only the creator can delete this filter');
  }
  await run(env, 'DELETE FROM filter_favorites WHERE filter_id = ?', id);
  await run(env, 'DELETE FROM filter_recents WHERE filter_id = ?', id);
  await run(env, 'DELETE FROM filters WHERE id = ?', id);
  return json({ deleted: true });
}

/* -------------------------------------------------------------------------- */
/* Photo tags                                                                 */
/* -------------------------------------------------------------------------- */

// One account-scoped settings document; older clients use tagsFrom/manualTagReview.
async function tagSettingsFor(env, userId) {
  const rows = await all(env, "SELECT key,value FROM user_settings WHERE user_id=? AND key IN ('tagApprovalSettings','tagsFrom','manualTagReview')", userId);
  const data = {};
  for (const row of rows) { try { data[row.key] = JSON.parse(row.value); } catch {} }
  const saved = data.tagApprovalSettings;
  if (saved && ['everyone','following','noOne'].includes(saved.whoCanTagYou) && typeof saved.requireTagApproval === 'boolean' && typeof saved.manuallyApproveTags === 'boolean') return saved;
  const manual = typeof data.manualTagReview === 'boolean' ? data.manualTagReview : true;
  return { whoCanTagYou: data.tagsFrom === 'followers' ? 'following' : data.tagsFrom === 'off' ? 'noOne' : 'everyone', requireTagApproval: manual, manuallyApproveTags: manual };
}

async function tagSettings(request, env) {
  const user = await requireUser(request, env);
  if (request.method === 'GET') return json(await tagSettingsFor(env, user.id));
  const body = await request.json().catch(() => ({}));
  if (!['everyone','following','noOne'].includes(body.whoCanTagYou) || typeof body.requireTagApproval !== 'boolean' || typeof body.manuallyApproveTags !== 'boolean' || (!body.requireTagApproval && body.manuallyApproveTags)) throw new HttpError(400, 'invalid_settings', 'Invalid tag settings');
  const value = { whoCanTagYou: body.whoCanTagYou, requireTagApproval: body.requireTagApproval, manuallyApproveTags: body.manuallyApproveTags };
  await persistTagSettings(env, user.id, value);
  return json(value);
}

async function persistTagSettings(env, userId, value) {
  const records = [['tagApprovalSettings', value], ['tagsFrom', value.whoCanTagYou === 'following' ? 'followers' : value.whoCanTagYou === 'noOne' ? 'off' : 'everyone'], ['manualTagReview', value.requireTagApproval]];
  const ts = now();
  await env.DB.batch(records.map(([key, setting]) => env.DB.prepare('INSERT INTO user_settings (user_id,key,value,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id,key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').bind(userId, key, JSON.stringify(setting), ts)));
}

async function tagPermission(env, actorId, usernameOrId) {
  const raw = String(usernameOrId ?? '').trim().replace(/^@/, '');
  const target = await one(env,
    'SELECT id,username FROM users WHERE (lower(username)=? OR id=?) AND deactivated_at IS NULL AND deletion_requested_at IS NULL',
    raw.toLowerCase(), raw);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  if (target.id === actorId) return { target, status: 'approved' };
  const blocked = await one(env, 'SELECT 1 AS hit FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)', target.id, actorId, actorId, target.id);
  if (blocked) throw new HttpError(403, 'tag_forbidden', 'You cannot tag this person');
  const settings = await tagSettingsFor(env, target.id);
  if (settings.whoCanTagYou === 'noOne') throw new HttpError(403, 'tag_forbidden', 'You cannot tag this person, they do not allow tags');
  if (settings.whoCanTagYou === 'following' && !(await one(env, 'SELECT 1 AS hit FROM follows WHERE follower_id=? AND following_id=?', target.id, actorId))) throw new HttpError(403, 'tag_forbidden', 'You cannot tag this person, only people they follow can tag them');
  return { target, status: settings.requireTagApproval ? 'pending' : 'approved' };
}

async function checkTagPermission(request, env, params) {
  const user = await requireUser(request, env);
  await tagPermission(env, user.id, params.username);
  return json({ allowed: true });
}

async function myPendingTags(request, env) {
  const user = await requireUser(request, env);
  const postId = new URL(request.url).searchParams.get('postId') || '';
  const rows = await all(env, `SELECT t.id AS tagId,t.post_id AS postId,t.user_id AS taggedUserId,t.status,t.created_at AS createdAt,
    u.username,u.avatar_key,p.caption,p.image_key,p.poster_key,p.media_type,p.moderation_status
    FROM post_tags t JOIN posts p ON p.id=t.post_id JOIN users u ON u.id=p.user_id
    WHERE t.user_id=? AND (t.status='pending' OR (t.status='approved' AND t.post_id=?)) AND p.deleted_at IS NULL
      AND COALESCE(p.moderation_status,'approved') IN ('approved','sensitive')
      AND (COALESCE(u.is_private,0)=0 OR u.id=? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id=? AND f.following_id=u.id))
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=u.id AND b.blocked_id=?) OR (b.blocked_id=u.id AND b.blocker_id=?))
    ORDER BY t.created_at DESC,t.id DESC`, user.id,postId,user.id,user.id,user.id,user.id);
  return json({ items: rows.map((row) => ({ tagId:row.tagId,postId:row.postId,taggedUserId:row.taggedUserId,status:row.status,createdAt:row.createdAt,username:row.username,avatarUrl:mediaUrl(request,row.avatar_key),previewUrl:row.moderation_status === 'sensitive' ? null : mediaUrl(request,row.media_type === 'video' ? row.poster_key : row.image_key),caption:row.caption,location:null })) });
}

async function decidePendingTags(request, env) {
  const user = await requireUser(request, env), body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.tagIds) ? [...new Set(body.tagIds)] : [];
  if (!ids.length || ids.length > 500 || ids.some((id) => typeof id !== 'string' || !id)) throw new HttpError(400,'invalid_tags','Choose between 1 and 500 tags');
  if (!['approved','declined'].includes(body.status)) throw new HttpError(400,'invalid_decision','Choose approve or decline');
  const statements = [];
  for (const id of ids) {
    const tag = await one(env, 'SELECT id FROM post_tags WHERE id=? AND user_id=? AND status=?', id,user.id,'pending');
    if (!tag) throw new HttpError(409,'tag_changed','A tag is no longer pending. Refresh and try again.');
    if (body.status === 'declined') {
      statements.push(env.DB.prepare("DELETE FROM notifications WHERE user_id=? AND type='tag' AND post_id=(SELECT post_id FROM post_tags WHERE id=? AND user_id=? AND status='pending')").bind(user.id,id,user.id));
      statements.push(env.DB.prepare("DELETE FROM post_tags WHERE id=? AND user_id=? AND status='pending'").bind(id,user.id));
    } else statements.push(env.DB.prepare("UPDATE post_tags SET status='approved' WHERE id=? AND user_id=? AND status='pending'").bind(id,user.id));
  }
  await env.DB.batch(statements);
  return json({ ok:true });
}

async function listPostTags(request, env, params) {
  const viewer = await currentUser(request, env);
  const post = await assertCanViewPost(env, params.id, viewer?.id ?? null);
  const owner = viewer?.id === post.user_id;
  const rows = await all(
    env,
    `SELECT t.id, t.user_id, t.x, t.y, t.status, u.username, u.avatar_key
       FROM post_tags t JOIN users u ON u.id = t.user_id
      WHERE t.post_id = ? AND (t.status = 'approved' OR t.user_id = ? OR ? = 1)
      ORDER BY t.created_at ASC`,
    params.id,
    viewer?.id ?? '',
    owner ? 1 : 0
  );
  return json(rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    username: row.username,
    avatarUrl: mediaUrl(request, row.avatar_key),
    x: Number(row.x),
    y: Number(row.y),
    status: row.status,
  })));
}

async function addPostTag(request, env, params) {
  const user = await requireUser(request, env);
  const post = await one(env, 'SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!post) throw new HttpError(404, 'not_found', 'No such post');
  if (post.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can tag people');
  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? '').trim().toLowerCase().replace(/^@/, '');
  const { target, status } = await tagPermission(env, user.id, username);
  const existing = await one(
    env,
    'SELECT id, status FROM post_tags WHERE post_id = ? AND user_id = ?',
    params.id,
    target.id
  );
  if (existing) return json({ id: existing.id, status: existing.status });
  const x = Math.min(0.92, Math.max(0.08, Number(body.x ?? 0.5) || 0.5));
  const y = Math.min(0.92, Math.max(0.08, Number(body.y ?? 0.5) || 0.5));
  const id = crypto.randomUUID(), created = now();
  const [result] = await env.DB.batch([env.DB.prepare('INSERT INTO post_tags (id,post_id,user_id,tagged_by,x,y,status,created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(post_id,user_id) DO NOTHING')
    .bind(id,params.id,target.id,user.id,x,y,status,created)]);
  if (!result.meta?.changes) {
    const saved = await one(env,'SELECT id,status FROM post_tags WHERE post_id=? AND user_id=?',params.id,target.id);
    if (!saved) throw new HttpError(409,'tag_changed','The tag changed; please try again');
    return json(saved);
  }
  return json({ id, status }, 201);
}

async function removePostTag(request, env, params) {
  const user = await requireUser(request, env);
  const tag = await one(
    env,
    'SELECT t.id, t.user_id, p.user_id AS owner_id FROM post_tags t JOIN posts p ON p.id = t.post_id WHERE t.id = ? AND t.post_id = ?',
    params.tagId,
    params.id
  );
  if (!tag) throw new HttpError(404, 'not_found', 'No such tag');
  if (tag.user_id !== user.id && tag.owner_id !== user.id) {
    throw new HttpError(403, 'not_allowed', 'You cannot remove this tag');
  }
  await env.DB.batch([env.DB.prepare("DELETE FROM notifications WHERE user_id=? AND type='tag' AND post_id=?").bind(tag.user_id,params.id), env.DB.prepare('DELETE FROM post_tags WHERE id=?').bind(tag.id)]);
  return json({ deleted: true });
}

async function approvePostTag(request, env, params) {
  const user = await requireUser(request, env);
  const tag = await one(env, 'SELECT id, user_id FROM post_tags WHERE id = ?', params.id);
  if (!tag) throw new HttpError(404, 'not_found', 'No such tag');
  if (tag.user_id !== user.id) {
    throw new HttpError(403, 'not_allowed', 'Only the tagged person can approve');
  }
  await run(env, "UPDATE post_tags SET status = 'approved' WHERE id = ?", tag.id);
  return json({ approved: true });
}

async function removeMeFromTag(request, env, params) {
  const user = await requireUser(request, env);
  const tag = await one(env, 'SELECT id, user_id FROM post_tags WHERE id = ?', params.id);
  if (!tag) throw new HttpError(404, 'not_found', 'No such tag');
  if (tag.user_id !== user.id) {
    throw new HttpError(403, 'not_allowed', 'Only the tagged person can do this');
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM notifications WHERE user_id=? AND type='tag' AND post_id=(SELECT post_id FROM post_tags WHERE id=? AND user_id=?)").bind(user.id,tag.id,user.id),
    env.DB.prepare('DELETE FROM post_tags WHERE id=? AND user_id=?').bind(tag.id,user.id),
  ]);
  return json({ removed: true });
}

async function taggedPosts(request, env, params) {
  const viewer = await currentUser(request, env);
  const row = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!row) throw new HttpError(404, 'not_found', 'No such profile');
  const viewerId = viewer?.id ?? '';
  if ((await tagSettingsFor(env, row.id)).whoCanTagYou === 'noOne') return json([]);
  const rows = await all(
    env,
    `${POST_SELECT} AND p.id IN (SELECT t.post_id FROM post_tags t WHERE t.user_id = ? AND t.status = 'approved')
      ORDER BY p.created_at DESC LIMIT 60`,
    ...postSelectParams(viewerId),
    row.id
  );
  return json(await mapPosts(request, env, rows, viewer?.id ?? null));
}

/* -------------------------------------------------------------------------- */
/* Blocks and mutes                                                           */
/* -------------------------------------------------------------------------- */

async function blockedList(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT b.blocked_id, b.reason, b.block_and_unfollow, b.created_at,
            u.username, u.display_name, u.avatar_key
       FROM user_blocks b JOIN users u ON u.id = b.blocked_id
      WHERE b.blocker_id = ? ORDER BY b.created_at DESC`,
    user.id
  );
  return json(rows.map((row) => ({
    id: row.blocked_id,
    username: row.username,
    name: row.display_name ?? row.username,
    avatarUrl: mediaUrl(request, row.avatar_key),
    blockedAt: row.created_at,
    reason: row.reason || 'Other',
    blockAndUnfollow: Boolean(row.block_and_unfollow),
  })));
}

async function blockUser(request, env, params) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  if (target.id === user.id) throw new HttpError(400, 'self_block', 'You cannot block yourself');
  const body = await request.json().catch(() => ({}));
  const reason = String(body.reason ?? 'Other').slice(0, 40);
  const unfollow = body.block_and_unfollow === false ? 0 : 1;
  await run(
    env,
    `INSERT INTO user_blocks (blocker_id, blocked_id, reason, block_and_unfollow, created_at)
     VALUES (?,?,?,?,?)
     ON CONFLICT(blocker_id, blocked_id) DO UPDATE SET reason = excluded.reason,
       block_and_unfollow = excluded.block_and_unfollow`,
    user.id,
    target.id,
    reason,
    unfollow,
    now()
  );
  // A block ends the follow in both directions and clears a pending request.
  await run(
    env,
    'DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)',
    user.id,
    target.id,
    target.id,
    user.id
  );
  await run(
    env,
    'DELETE FROM follow_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)',
    user.id,
    target.id,
    target.id,
    user.id
  );
  return json({ blocked: true });
}

async function unblockUser(request, env, params) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  await run(env, 'DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', user.id, target.id);
  return json({ blocked: false });
}

async function blockFlags(request, env, params) {
  const viewer = await currentUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  const viewerId = viewer?.id ?? '';
  const mine = await one(
    env,
    'SELECT 1 AS hit FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?',
    viewerId,
    target.id
  );
  const theirs = await one(
    env,
    'SELECT 1 AS hit FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?',
    target.id,
    viewerId
  );
  return json({ isBlockedByMe: Boolean(mine), hasBlockedMe: Boolean(theirs) });
}

function muteRow(row) {
  return {
    id: row.muted_id,
    username: row.username,
    name: row.display_name ?? row.username,
    avatarUrl: row.avatar_url ?? null,
    mutedAt: row.created_at,
    muteStory: Boolean(row.mute_story),
    mutePosts: Boolean(row.mute_posts),
    muteNotes: Boolean(row.mute_notes),
    muteMessages: Boolean(row.mute_messages),
    muteBroadcast: Boolean(row.mute_broadcast),
  };
}

async function mutedList(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT m.*, u.username, u.display_name, u.avatar_key
       FROM user_mutes m JOIN users u ON u.id = m.muted_id
      WHERE m.muter_id = ? ORDER BY m.created_at DESC`,
    user.id
  );
  return json(rows.map((row) => muteRow({ ...row, avatar_url: mediaUrl(request, row.avatar_key) })));
}

async function muteUser(request, env, params) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  if (target.id === user.id) throw new HttpError(400, 'self_mute', 'You cannot mute yourself');
  const body = await request.json().catch(() => ({}));
  const flag = (value, fallback) => (value === undefined ? fallback : value ? 1 : 0);
  const timestamp = now();
  await run(
    env,
    `INSERT INTO user_mutes (muter_id, muted_id, mute_story, mute_posts, mute_notes, mute_messages, mute_broadcast, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(muter_id, muted_id) DO UPDATE SET mute_story = excluded.mute_story,
       mute_posts = excluded.mute_posts, mute_notes = excluded.mute_notes,
       mute_messages = excluded.mute_messages, mute_broadcast = excluded.mute_broadcast,
       updated_at = excluded.updated_at`,
    user.id,
    target.id,
    flag(body.muteStory, 1),
    flag(body.mutePosts, 1),
    flag(body.muteNotes, 0),
    flag(body.muteMessages, 0),
    flag(body.muteBroadcast, 0),
    timestamp,
    timestamp
  );
  return json({ muted: true });
}

async function patchMute(request, env, params) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  const row = await one(
    env,
    'SELECT * FROM user_mutes WHERE muter_id = ? AND muted_id = ?',
    user.id,
    target.id
  );
  if (!row) throw new HttpError(404, 'not_found', 'That account is not muted');
  const body = await request.json().catch(() => ({}));
  const flag = (value, current) => (value === undefined ? current : value ? 1 : 0);
  await run(
    env,
    `UPDATE user_mutes SET mute_story = ?, mute_posts = ?, mute_notes = ?, mute_messages = ?,
       mute_broadcast = ?, updated_at = ? WHERE muter_id = ? AND muted_id = ?`,
    flag(body.muteStory, row.mute_story),
    flag(body.mutePosts, row.mute_posts),
    flag(body.muteNotes, row.mute_notes),
    flag(body.muteMessages, row.mute_messages),
    flag(body.muteBroadcast, row.mute_broadcast),
    now(),
    user.id,
    target.id
  );
  return json({ muted: true });
}

async function unmuteUser(request, env, params) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  await run(env, 'DELETE FROM user_mutes WHERE muter_id = ? AND muted_id = ?', user.id, target.id);
  return json({ muted: false });
}

/* -------------------------------------------------------------------------- */
/* Verified badge                                                             */
/* -------------------------------------------------------------------------- */

async function verifiedStatus(request, env) {
  const user = await requireUser(request, env);
  if (await isStaffAccount(env, user.email)) {
    if (Number(user.is_verified ?? 0) !== 1) {
      await run(env, 'UPDATE users SET is_verified = 1 WHERE id = ?', user.id);
    }
    return json({ status: 'approved', staff: true, is_verified: true, verified_at: user.created_at ?? null, request: null, subscription: null });
  }
  const latest = await one(env, 'SELECT * FROM verified_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', user.id);
  const subscription = await one(env, 'SELECT * FROM verified_subscriptions WHERE user_id = ?', user.id);
  const isVerified = latest?.status === 'approved' && subscription?.status === 'active';
  await run(env, 'UPDATE users SET is_verified = ? WHERE id = ?', isVerified ? 1 : 0, user.id);
  return json({
    status: latest?.status ?? 'none',
    is_verified: isVerified,
    request: latest ? {
      id: latest.id, full_name: latest.full_name, known_as: latest.known_as,
      category: latest.category, audience: latest.audience,
      links: (latest.links ?? '').split(',').filter(Boolean),
      status: latest.status, note: latest.note, created_at: latest.created_at,
    } : null,
    subscription: subscription ? {
      plan: subscription.plan, payment_method: subscription.payment_method,
      last4: subscription.last4, status: subscription.status,
      started_at: subscription.started_at, cancelled_at: subscription.cancelled_at,
    } : null,
  });
}

async function listVerifiedRequests(request, env) {
  await requireModerator(request, env);
  const rows = await all(env, `SELECT vr.id, vr.user_id, vr.full_name, vr.known_as, vr.category, vr.audience,
      vr.links, vr.status, vr.note, vr.created_at, u.username, u.display_name, u.email,
      vs.status AS subscription_status, vs.plan AS subscription_plan
    FROM verified_requests vr JOIN users u ON u.id = vr.user_id
    LEFT JOIN verified_subscriptions vs ON vs.user_id = vr.user_id
    WHERE vr.status = 'pending' ORDER BY vr.created_at ASC LIMIT 100`);
  return json({ requests: rows });
}

async function moderateVerifiedRequest(request, env, params) {
  const moderator = await requireModerator(request, env);
  const body = await request.json().catch(() => ({}));
  const status = String(body.status ?? '').toLowerCase();
  if (!['approved', 'rejected'].includes(status)) throw new HttpError(400, 'invalid_status', 'Choose approved or rejected');
  const verification = await one(env, 'SELECT id, user_id FROM verified_requests WHERE id = ?', params.id);
  if (!verification) throw new HttpError(404, 'not_found', 'Verification request not found');
  const timestamp = now();
  const note = String(body.note ?? '').trim().slice(0, 1000);
  await run(env, 'UPDATE verified_requests SET status = ?, note = ?, updated_at = ? WHERE id = ?', status, note, timestamp, params.id);
  const subscription = await one(env, 'SELECT status FROM verified_subscriptions WHERE user_id = ?', verification.user_id);
  const isVerified = status === 'approved' && subscription?.status === 'active';
  await run(env, 'UPDATE users SET is_verified = ? WHERE id = ?', isVerified ? 1 : 0, verification.user_id);
  await run(env, 'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)',
    crypto.randomUUID(), moderator.id, verification.user_id,
    status === 'approved' ? 'verified_request_approved' : 'verified_request_rejected', note || null, timestamp);
  return json({ success: true, status, is_verified: isVerified });
}

async function verifiedRequest(request, env) {
  const user = await requireUser(request, env);
  if (await isStaffAccount(env, user.email)) {
    await run(env, 'UPDATE users SET is_verified = 1 WHERE id = ?', user.id);
    throw new HttpError(409, 'staff_verified', 'Staff accounts are verified automatically.');
  }
  const body = await request.json().catch(() => ({}));
  const fullName = String(body.full_name ?? '').trim();
  if (!fullName) throw new HttpError(400, 'missing_name', 'Enter your full name');
  const open = await one(
    env,
    "SELECT id FROM verified_requests WHERE user_id = ? AND status IN ('pending','approved')",
    user.id
  );
  if (open) throw new HttpError(409, 'already_requested', 'You already have a request open');
  const id = crypto.randomUUID();
  const timestamp = now();
  await run(
    env,
    `INSERT INTO verified_requests (id, user_id, full_name, known_as, category, audience, links, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    id,
    user.id,
    fullName.slice(0, 120),
    String(body.known_as ?? '').slice(0, 120),
    String(body.category ?? '').slice(0, 60),
    String(body.audience ?? '').slice(0, 60),
    Array.isArray(body.links) ? body.links.map((item) => String(item).slice(0, 200)).join(',') : '',
    'pending',
    timestamp,
    timestamp
  );
  return json({ id, status: 'pending' }, 201);
}

async function verifiedSubscribe(request, env) {
  const user = await requireUser(request, env);
  if (await isStaffAccount(env, user.email)) {
    await run(env, 'UPDATE users SET is_verified = 1 WHERE id = ?', user.id);
    throw new HttpError(409, 'staff_verified', 'Staff accounts are verified automatically.');
  }
  const body = await request.json().catch(() => ({}));
  const plan = String(body.plan ?? 'monthly');
  const method = String(body.payment_method ?? '');
  const last4 = String(body.last4 ?? '');
  await run(
    env,
    `INSERT INTO verified_subscriptions (user_id, plan, payment_method, last4, status, started_at, cancelled_at)
     VALUES (?,?,?,?,?,?,NULL)
     ON CONFLICT(user_id) DO UPDATE SET plan = excluded.plan, payment_method = excluded.payment_method,
       last4 = excluded.last4, status = 'active', cancelled_at = NULL`,
    user.id,
    plan,
    method,
    last4,
    'active',
    now()
  );
  return json({ subscribed: true, plan });
}

async function verifiedCancel(request, env) {
  const user = await requireUser(request, env);
  if (await isStaffAccount(env, user.email)) {
    throw new HttpError(409, 'staff_verified', 'Staff verification is automatic and cannot be cancelled.');
  }
  await run(
    env,
    "UPDATE verified_subscriptions SET status = 'cancelled', cancelled_at = ? WHERE user_id = ?",
    now(),
    user.id
  );
  return json({ cancelled: true });
}

async function verifiedPayment(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  await run(
    env,
    'UPDATE verified_subscriptions SET payment_method = ?, last4 = ? WHERE user_id = ?',
    String(body.payment_method ?? ''),
    String(body.last4 ?? ''),
    user.id
  );
  return json({ updated: true });
}

async function verifiedAppeal(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text ?? '').trim();
  if (!text) throw new HttpError(400, 'missing_text', 'Write your appeal first');
  const latest = await one(
    env,
    'SELECT id FROM verified_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
    user.id
  );
  if (!latest) throw new HttpError(404, 'not_found', 'You have no request to appeal');
  await run(
    env,
    "UPDATE verified_requests SET status = 'pending', note = ?, updated_at = ? WHERE id = ?",
    text.slice(0, 1000),
    now(),
    latest.id
  );
  return json({ appealed: true, status: 'pending' });
}

/* -------------------------------------------------------------------------- */
/* Discover People                                                            */
/* -------------------------------------------------------------------------- */

function suggestedRow(request, row) {
  return {
    id: row.id,
    username: row.username,
    name: row.display_name ?? row.username,
    avatarUrl: mediaUrl(request, row.avatar_key),
    isVerified: Boolean(Number(row.is_verified ?? 0)),
    reason: 'popular',
    mutualNames: [],
    mutualCount: 0,
    followersCount: Number(row.follower_count ?? 0),
    isFollowing: Boolean(row.is_following),
    isRequested: false,
    category: 'Creator',
    bio: row.bio ?? '',
    isPrivate: Boolean(row.is_private),
    followsYou: Boolean(row.follows_you),
    reasonOverride: row.follows_you ? 'Follows you' : undefined,
  };
}

async function suggestedPeople(request, env) {
  const viewer = await currentUser(request, env);
  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 20), 1), 50);
  const page = Math.max(Number(url.searchParams.get('page') ?? 1), 1);
  const viewerId = viewer?.id ?? '';
  // People the viewer does not follow, is not blocked with, and has not hidden.
  const rows = await all(
    env,
    `SELECT u.id, u.username, u.display_name, u.bio, u.avatar_key, u.is_private, u.is_verified,
            (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS follower_count,
            EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.following_id = ?) AS follows_you
       FROM users u
      WHERE u.id <> ?
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM follow_requests r WHERE r.requester_id = ? AND r.target_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM user_blocks b
                          WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
                             OR (b.blocker_id = u.id AND b.blocked_id = ?))
        AND NOT EXISTS (SELECT 1 FROM suggested_dismissals d WHERE d.user_id = ? AND d.dismissed_id = u.id)
      ORDER BY follows_you DESC, follower_count DESC, u.created_at DESC
      LIMIT ? OFFSET ?`,
    viewerId,
    viewerId,
    viewerId,
    viewerId,
    viewerId,
    viewerId,
    viewerId,
    limit + 1,
    (page - 1) * limit
  );
  let ordered = rows.slice(0, limit).map((row) => ({ ...row, mutual_count: 0, topics: [] }));
  if (viewer) {
    const profile = await getRankingProfile(env, viewer.id);
    const ids = ordered.map((row) => row.id);
    if (ids.length) {
      const marks = ids.map(() => '?').join(',');
      const [postRows, mutualRows] = await Promise.all([
        all(env, `SELECT user_id, caption, tags FROM posts WHERE user_id IN (${marks}) AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 500`, ...ids).catch(() => []),
        all(env, `SELECT following_id AS id, COUNT(*) AS total FROM follows WHERE follower_id IN (${marks}) AND following_id = ? GROUP BY following_id`, ...ids, viewer.id).catch(() => []),
      ]);
      const topicsByUser = new Map();
      for (const post of postRows) {
        const list = topicsByUser.get(post.user_id) ?? [];
        list.push(...topicsFromPost(post));
        topicsByUser.set(post.user_id, list);
      }
      const mutuals = new Map(mutualRows.map((row) => [row.id, Number(row.total ?? 0)]));
      ordered = ordered.map((row) => ({ ...row, topics: [...new Set(topicsByUser.get(row.id) ?? [])], mutual_count: mutuals.get(row.id) ?? 0 }));
      const ranked = rankSuggestedPeople(ordered, profile);
      return json({
        users: ranked.map((row) => ({ ...suggestedRow(request, row), reason: 'interest', reasonOverride: row.ranking.reason })),
        page,
        hasMore: rows.length > limit,
      });
    }
  }
  return json({
    users: ordered.map((row) => suggestedRow(request, row)),
    page,
    hasMore: rows.length > limit,
  });
}

async function suggestedFeed(request, env) {
  const payload = await suggestedPeople(request, env).then((response) => response.json());
  return json({ users: (payload.users ?? []).slice(0, 8) });
}

async function dismissSuggestion(request, env, params) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  await run(
    env,
    'INSERT OR IGNORE INTO suggested_dismissals (user_id, dismissed_id, created_at) VALUES (?,?,?)',
    user.id,
    target.id,
    now()
  );
  return json({ dismissed: true });
}

async function undoDismissSuggestion(request, env, params) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  await run(
    env,
    'DELETE FROM suggested_dismissals WHERE user_id = ? AND dismissed_id = ?',
    user.id,
    target.id
  );
  return json({ dismissed: false });
}

/* -------------------------------------------------------------------------- */
/* Calls                                                                      */
/* -------------------------------------------------------------------------- */

function callPayload(row) {
  let participants = [];
  try {
    participants = row.participants ? JSON.parse(row.participants) : [];
  } catch {
    participants = [];
  }
  return {
    id: row.id,
    threadId: row.thread_id ?? '',
    username: row.peer_username ?? '',
    avatarUrl: row.peer_avatar ?? '',
    type: row.type,
    status: row.status,
    startedAt: row.started_at ?? null,
    endedAt: row.ended_at ?? null,
    duration: Number(row.duration ?? 0),
    direction: row.direction,
    participants: Array.isArray(participants) ? participants : [],
    createdByMe: Boolean(row.created_by_me),
    thumbnail: row.thumbnail ?? undefined,
  };
}

async function startCall(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const threadId = String(body.threadId ?? body.thread_id ?? '').trim();
  if (!threadId) throw new HttpError(400, 'missing_thread', 'A call must belong to a conversation');
  await ensureThreadMember(env, threadId, user.id);
  const peer = await one(env, 'SELECT tm.user_id, u.username, u.avatar_key FROM thread_members tm JOIN users u ON u.id = tm.user_id WHERE tm.thread_id = ? AND tm.user_id != ? LIMIT 1', threadId, user.id);
  if (!peer) throw new HttpError(400, 'missing_recipient', 'No other call participant was found');
  const id = String(body.id ?? '').trim() || crypto.randomUUID();
  // Never let a client-supplied call ID overwrite another call's participants
  // or revive an unrelated invitation after a collision.
  const existing = await one(env, 'SELECT * FROM calls WHERE id = ?', id);
  if (existing) {
    if (existing.user_id !== user.id || existing.thread_id !== threadId || existing.recipient_id !== peer.user_id) {
      throw new HttpError(409, 'call_id_conflict', 'This call identifier is already in use');
    }
    return json(callPayload(existing));
  }
  const type = ['audio', 'video', 'group'].includes(body.type) ? body.type : 'audio';
  const status = ['calling', 'ringing', 'connected'].includes(body.status) ? body.status : 'calling';
  const direction = body.direction === 'incoming' ? 'incoming' : 'outgoing';
  const participants = Array.isArray(body.participants) ? body.participants.map(String).slice(0, 32) : [];
  const ts = now();
  await run(
    env,
    `INSERT INTO calls (id, thread_id, user_id, recipient_id, peer_username, peer_avatar, type, status, started_at, ended_at, duration, direction, participants, created_by_me, thumbnail, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    id,
    threadId,
    user.id,
    peer.user_id,
    peer.username,
    peer.avatar_key ?? null,
    type,
    status,
    body.startedAt ?? body.started_at ?? null,
    body.endedAt ?? body.ended_at ?? null,
    Number(body.duration ?? 0) || 0,
    direction,
    JSON.stringify(participants),
    direction === 'incoming' ? 0 : 1,
    String(body.thumbnail ?? '') || null,
    ts,
    ts
  );
  const row = await one(env, 'SELECT * FROM calls WHERE id = ?', id);
  return json(callPayload(row), 201);
}

/** Pending incoming call invitations for the signed-in user. */
async function incomingCalls(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(env,
    `SELECT c.*, u.username AS peer_username, u.avatar_key AS peer_avatar
       FROM calls c JOIN users u ON u.id = c.user_id
      WHERE c.recipient_id = ? AND c.status IN ('calling','ringing')
      ORDER BY c.created_at DESC LIMIT 10`, user.id);
  return json(rows.map((row) => ({ ...callPayload(row), direction: 'incoming', status: 'ringing', createdByMe: false })));
}

/** WebRTC offer/answer/ICE messages are private to the two call participants. */
async function postCallSignal(request, env, params) {
  const user = await requireUser(request, env);
  const call = await one(env, 'SELECT * FROM calls WHERE id = ?', params.id);
  if (!call || (call.user_id !== user.id && call.recipient_id !== user.id)) throw new HttpError(404, 'not_found', 'No such call');
  if (!['calling','ringing','connected'].includes(call.status)) throw new HttpError(409, 'call_ended', 'This call has ended');
  const body = await request.json().catch(() => ({}));
  const signalType = String(body.type ?? '');
  if (!['offer','answer','ice','hangup'].includes(signalType)) throw new HttpError(400, 'invalid_signal', 'Unsupported call signal');
  const payload = JSON.stringify(body.payload ?? {});
  if (payload.length > 64 * 1024) throw new HttpError(413, 'signal_too_large', 'Call signal is too large');
  const recipientId = call.user_id === user.id ? call.recipient_id : call.user_id;
  const id = crypto.randomUUID();
  await run(env, 'INSERT INTO call_signals (id, call_id, sender_id, recipient_id, signal_type, payload_json, created_at) VALUES (?,?,?,?,?,?,?)',
    id, call.id, user.id, recipientId, signalType, payload, now());
  return json({ id, accepted: true }, 201);
}

async function getCallSignals(request, env, params) {
  const user = await requireUser(request, env);
  const call = await one(env, 'SELECT * FROM calls WHERE id = ?', params.id);
  if (!call || (call.user_id !== user.id && call.recipient_id !== user.id)) throw new HttpError(404, 'not_found', 'No such call');
  const rows = await all(env,
    `SELECT id, sender_id, signal_type, payload_json, created_at FROM call_signals
      WHERE call_id = ? AND recipient_id = ? AND consumed_at IS NULL
      ORDER BY created_at ASC LIMIT 100`, call.id, user.id);
  // Delivery is at-least-once: acknowledge only after applying SDP/ICE data.
  return json(rows.map((row) => {
    let payload = {};
    try { payload = JSON.parse(row.payload_json); } catch { payload = {}; }
    return { id: row.id, senderId: row.sender_id, type: row.signal_type, payload, createdAt: row.created_at };
  }));
}

async function ackCallSignals(request, env, params) {
  const user = await requireUser(request, env);
  const call = await one(env, 'SELECT * FROM calls WHERE id = ?', params.id);
  if (!call || (call.user_id !== user.id && call.recipient_id !== user.id)) throw new HttpError(404, 'not_found', 'No such call');
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))].slice(0, 100) : [];
  if (!ids.length) return json({ acknowledged: 0 });
  const placeholders = ids.map(() => '?').join(',');
  const result = await run(env,
    `UPDATE call_signals SET consumed_at = ? WHERE call_id = ? AND recipient_id = ? AND id IN (${placeholders}) AND consumed_at IS NULL`,
    now(), call.id, user.id, ...ids);
  return json({ acknowledged: Number(result.meta?.changes ?? 0) });
}

/** Accept, decline, miss and end all change one call row. */
async function patchCall(request, env, params, nextStatus) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM calls WHERE id = ?', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such call');
  if (row.user_id !== user.id && row.recipient_id !== user.id) throw new HttpError(403, 'not_participant', 'You are not part of this call');
  const body = await request.json().catch(() => ({}));
  const ts = now();
  const duration = nextStatus === 'ended' ? Math.max(0, Math.round(Number(body.duration ?? row.duration ?? 0))) : Number(row.duration ?? 0);
  const startedAt = nextStatus === 'connected' ? row.started_at ?? ts : row.started_at;
  const endedAt = ['ended', 'declined', 'missed'].includes(nextStatus) ? ts : row.ended_at;
  await run(
    env,
    'UPDATE calls SET status = ?, started_at = ?, ended_at = ?, duration = ?, updated_at = ? WHERE id = ?',
    nextStatus,
    startedAt ?? null,
    endedAt ?? null,
    duration,
    ts,
    row.id
  );
  return json(callPayload({ ...row, status: nextStatus, started_at: startedAt, ended_at: endedAt, duration }));
}

async function callHistory(request, env) {
  const user = await requireUser(request, env);
  const url = new URL(request.url);
  const filter = String(url.searchParams.get('filter') ?? 'all');
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 100) || 100, 1), 200);
  const rows = await all(env, 'SELECT * FROM calls WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', user.id, limit);
  const calls = rows.map(callPayload).filter((call) => {
    if (filter === 'missed') return call.status === 'missed';
    if (filter === 'audio') return call.type === 'audio';
    if (filter === 'video') return call.type === 'video';
    return true;
  });
  return json(calls);
}

/* -------------------------------------------------------------------------- */
/* Favourite accounts                                                         */
/* -------------------------------------------------------------------------- */

async function listFavorites(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT u.id, u.username, u.display_name, u.avatar_key, u.is_verified, f.created_at
       FROM favorite_accounts f JOIN users u ON u.id = f.favorite_id
      WHERE f.user_id = ? ORDER BY f.created_at DESC`,
    user.id
  );
  return json({
    accounts: rows.map((row) => ({
      id: row.id,
      username: row.username,
      name: row.display_name ?? row.username,
      avatarUrl: mediaUrl(request, row.avatar_key),
      isVerified: Boolean(Number(row.is_verified ?? 0)),
      since: row.created_at,
    })),
  });
}

async function setFavoriteAccount(request, env, params, adding) {
  const user = await requireUser(request, env);
  const target = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  if (target.id === user.id) throw new HttpError(400, 'self_favorite', 'You cannot favourite yourself');
  if (adding) {
    await run(env, 'INSERT OR IGNORE INTO favorite_accounts (user_id, favorite_id, created_at) VALUES (?,?,?)', user.id, target.id, now());
  } else {
    await run(env, 'DELETE FROM favorite_accounts WHERE user_id = ? AND favorite_id = ?', user.id, target.id);
  }
  return json({ favorite: Boolean(adding), username: params.username });
}

/* -------------------------------------------------------------------------- */
/* Places                                                                     */
/* -------------------------------------------------------------------------- */

function locationPayload(request, row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address ?? '',
    city: row.city ?? '',
    country: row.country ?? '',
    lat: Number(row.lat ?? 0),
    lng: Number(row.lng ?? 0),
    coordinatesAvailable: row.lat != null && row.lng != null,
    postsCount: Number(row.posts_count ?? 0),
    thumbnailUrl: row.thumbnail_key ? mediaUrl(request, row.thumbnail_key) : undefined,
    custom: Boolean(Number(row.custom ?? 0)),
  };
}

const LOCATION_POST_VISIBLE = `p.location_id = l.id AND p.deleted_at IS NULL AND COALESCE(p.moderation_status,'approved') IN ('approved','sensitive')
  AND COALESCE(pu.is_private,0)=0
  AND NOT EXISTS(SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=pu.id) OR (b.blocker_id=? AND b.blocker_id=pu.id))
  AND (p.user_id=? OR COALESCE(p.audience,'EVERYONE')='EVERYONE'
    OR (p.audience IN ('FRIENDS','FOLLOWERS_ONLY') AND EXISTS(
      SELECT 1 FROM follows pf WHERE pf.follower_id=? AND pf.following_id=p.user_id
        AND EXISTS(SELECT 1 FROM follows pfb WHERE pfb.follower_id=p.user_id AND pfb.following_id=?)))
    OR (p.audience='SUBSCRIBERS' AND EXISTS(SELECT 1 FROM subscriptions sub WHERE sub.subscriber_id=? AND sub.creator_id=p.user_id))
    OR (p.audience='CLOSE_FRIENDS' AND EXISTS(
      SELECT 1 FROM user_settings pref, json_each(CASE WHEN json_valid(pref.value) THEN pref.value ELSE '[]' END) member
      WHERE pref.user_id=p.user_id AND pref.key='closeFriends'
        AND lower(CAST(member.value AS TEXT))=lower(COALESCE((SELECT username FROM users WHERE id=?),'')))))`;
const LOCATION_SELECT = `SELECT l.*, (SELECT COUNT(*) FROM posts p JOIN users pu ON pu.id=p.user_id WHERE ${LOCATION_POST_VISIBLE}) AS posts_count,
  (SELECT p.image_key FROM posts p JOIN users pu ON pu.id=p.user_id WHERE ${LOCATION_POST_VISIBLE} AND COALESCE(p.moderation_status,'approved')='approved' ORDER BY p.created_at DESC LIMIT 1) AS thumbnail_key
  FROM locations l`;
// Two uses of LOCATION_POST_VISIBLE, seven binds each.
const locationParams = (user) => Array(14).fill(user?.id ?? '');

async function searchLocations(request, env) {
  const user = await requireUser(request, env);
  const url = new URL(request.url);
  const q = String(url.searchParams.get('q') ?? '').trim();
  if (!q) {
    const rows = await all(env, `${LOCATION_SELECT} ORDER BY posts_count DESC LIMIT 20`, ...locationParams(user));
    return json(rows.map((row) => locationPayload(request, row)));
  }
  const like = `%${q}%`;
  const rows = await all(
    env,
    `${LOCATION_SELECT} WHERE l.name LIKE ? OR l.address LIKE ? OR l.city LIKE ? ORDER BY posts_count DESC LIMIT 20`,
    ...locationParams(user), like,
    like,
    like
  );
  return json(rows.map((row) => locationPayload(request, row)));
}

function distanceKm(aLat, aLng, bLat, bLng) {
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

async function nearbyLocations(request, env) {
  const user = await requireUser(request, env);
  const url = new URL(request.url);
  // Number(null) is 0, so read the raw text first: a missing point is an error.
  const latParam = url.searchParams.get('lat');
  const lngParam = url.searchParams.get('lng');
  const lat = latParam === null || latParam.trim() === '' ? NaN : Number(latParam);
  const lng = lngParam === null || lngParam.trim() === '' ? NaN : Number(lngParam);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180) {
    throw new HttpError(400, 'invalid_point', 'Send lat and lng as numbers');
  }
  // Scan coordinates in key order so rows beyond the first database page can
  // still be among the nearest. Keep only twenty candidates in memory.
  let lastId = '';
  let nearest = [];
  for (;;) {
    const page = await all(env, 'SELECT id,lat,lng FROM locations WHERE lat IS NOT NULL AND lng IS NOT NULL AND id > ? ORDER BY id LIMIT 500', lastId);
    if (!page.length) break;
    nearest = nearest.concat(page.map((row) => ({ id:row.id, km:distanceKm(lat, lng, Number(row.lat), Number(row.lng)) })))
      .sort((a, b) => a.km - b.km || a.id.localeCompare(b.id)).slice(0, 20);
    lastId = page[page.length - 1].id;
    if (page.length < 500) break;
  }
  if (!nearest.length) return json([]);
  const rows = await all(env, `${LOCATION_SELECT} WHERE l.id IN (${nearest.map(() => '?').join(',')})`, ...locationParams(user), ...nearest.map((item) => item.id));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return json(nearest.filter((item) => byId.has(item.id)).map((item) => ({ ...locationPayload(request, byId.get(item.id)), distanceKm:Number(item.km.toFixed(2)) })));
}

async function getLocation(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, `${LOCATION_SELECT} WHERE l.id = ?`, ...locationParams(user), params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such place');
  return json(locationPayload(request, row));
}

async function locationPosts(request, env, params) {
  const viewer = await currentUser(request, env);
  const sort = new URL(request.url).searchParams.get('sort') === 'top' ? 'like_count DESC, p.created_at DESC, p.id DESC' : 'p.created_at DESC, p.id DESC';
  const rows = await all(
    env,
    `${POST_SELECT} AND p.location_id = ? AND COALESCE((SELECT is_private FROM users WHERE id=p.user_id),0)=0 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.user_id) OR (b.blocked_id=? AND b.blocker_id=p.user_id)) ORDER BY ${sort} LIMIT 60`,
    ...postSelectParams(viewer?.id),
    params.id,
    viewer?.id ?? '', viewer?.id ?? ''
  );
  return json(await mapPosts(request, env, rows, viewer?.id ?? null));
}

async function placePreference(request, env, params, key, field) {
  const user = await requireUser(request, env);
  if (!(await one(env, 'SELECT id FROM locations WHERE id=?', params.id))) throw new HttpError(404, 'not_found', 'No such place');
  if (request.method === 'GET') {
    const row = await one(env, 'SELECT value FROM user_settings WHERE user_id=? AND key=?', user.id, key);
    return json({ [field]:parseStoryList(row?.value).includes(params.id) });
  }
  const add = request.method === 'POST';
  await run(env, `INSERT INTO user_settings (user_id,key,value,updated_at) VALUES (?,?,CASE WHEN ? THEN json_array(?) ELSE '[]' END,?)
    ON CONFLICT(user_id,key) DO UPDATE SET value=(SELECT json_group_array(value) FROM (
      SELECT value FROM json_each(CASE WHEN json_valid(user_settings.value) THEN user_settings.value ELSE '[]' END) WHERE value != ?
      UNION SELECT ? WHERE ?)),updated_at=excluded.updated_at`, user.id,key,add ? 1 : 0,params.id,now(),params.id,params.id,add ? 1 : 0);
  return json({ [field]:add });
}

async function savedPlace(request, env, params) { return placePreference(request, env, params, 'savedPlaces', 'saved'); }
async function followedPlace(request, env, params) { return placePreference(request, env, params, 'followedPlaces', 'following'); }

async function createLocation(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? '').trim().slice(0, 120);
  if (!name) throw new HttpError(400, 'missing_name', 'Enter a place name');
  const lat = body.lat == null ? NaN : Number(body.lat);
  const lng = body.lng == null ? NaN : Number(body.lng);
  if ((Number.isFinite(lat) && Math.abs(lat) > 90) || (Number.isFinite(lng) && Math.abs(lng) > 180)) throw new HttpError(400, 'invalid_point', 'Choose valid coordinates');
  const id = crypto.randomUUID();
  await run(
    env,
    'INSERT INTO locations (id, name, address, city, country, lat, lng, created_by, custom, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    id,
    name,
    String(body.address ?? '').slice(0, 240),
    String(body.city ?? '').slice(0, 120),
    String(body.country ?? '').slice(0, 120),
    Number.isFinite(lat) ? lat : null,
    Number.isFinite(lng) ? lng : null,
    user.id,
    1,
    now()
  );
  const row = await one(env, `${LOCATION_SELECT} WHERE l.id = ?`, ...locationParams(user), id);
  return json(locationPayload(request, row), 201);
}

async function attachPostLocation(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const post = await one(env, 'SELECT user_id FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!post) throw new HttpError(404, 'not_found', 'No such post');
  if (post.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can tag a place');
  const locationId = String(body.location_id ?? body.locationId ?? '').trim();
  if (locationId) {
    const place = await one(env, 'SELECT id FROM locations WHERE id = ?', locationId);
    if (!place) throw new HttpError(404, 'not_found', 'No such place');
  }
  await run(env, 'UPDATE posts SET location_id = ? WHERE id = ?', locationId || null, params.id);
  return json({ ok: true, location_id: locationId || null });
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                      */
/* -------------------------------------------------------------------------- */

async function notePayload(env, row) {
  let music = null;
  try {
    music = row.music_json ? JSON.parse(row.music_json) : null;
  } catch {
    music = null;
  }
  const author = await one(env, 'SELECT username, avatar_key FROM users WHERE id = ?', row.user_id);
  const replies = await one(env, 'SELECT COUNT(*) AS count FROM note_replies WHERE note_id = ?', row.id);
  return {
    id: row.id,
    username: author?.username ?? '',
    avatarUrl: author?.avatar_key ?? '',
    text: row.text ?? '',
    music,
    videoUrl: row.video_url ?? null,
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? null,
    replies: Number(replies?.count ?? 0),
  };
}

async function listNotes(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT * FROM notes WHERE deleted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)
       AND (user_id = ? OR user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))
     ORDER BY created_at DESC LIMIT 50`,
    now(),
    user.id,
    user.id
  );
  return json(await Promise.all(rows.map((row) => notePayload(env, row))));
}

async function createNote(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text ?? '').trim().slice(0, 240);
  const videoUrl = String(body.videoUrl ?? body.video_url ?? '').trim().slice(0, 2048) || null;
  if (!text && !videoUrl) throw new HttpError(400, 'empty_note', 'Write something first');
  const id = crypto.randomUUID();
  const createdAt = now();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await run(
    env,
    'INSERT INTO notes (id, user_id, text, music_json, video_url, created_at, expires_at) VALUES (?,?,?,?,?,?,?)',
    id,
    user.id,
    text,
    body.music ? JSON.stringify(body.music) : null,
    videoUrl,
    createdAt,
    expiresAt
  );
  const row = await one(env, 'SELECT * FROM notes WHERE id = ?', id);
  return json(await notePayload(env, row), 201);
}

async function deleteNote(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT user_id FROM notes WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such note');
  if (row.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the author can delete a note');
  await run(env, 'UPDATE notes SET deleted_at = ? WHERE id = ?', now(), params.id);
  return json({ deleted: true });
}

async function replyToNote(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text ?? '').trim().slice(0, 500);
  if (!text) throw new HttpError(400, 'empty_reply', 'Write a reply first');
  const note = await one(env, 'SELECT id, user_id FROM notes WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!note) throw new HttpError(404, 'not_found', 'No such note');
  const id = crypto.randomUUID();
  await run(env, 'INSERT INTO note_replies (id, note_id, user_id, text, created_at) VALUES (?,?,?,?,?)', id, note.id, user.id, text, now());
  return json({ id, text }, 201);
}

async function noteForUser(request, env, params) {
  await requireUser(request, env);
  const row = await one(
    env,
    `SELECT n.* FROM notes n JOIN users u ON u.id = n.user_id
      WHERE u.username = ? AND n.deleted_at IS NULL AND (n.expires_at IS NULL OR n.expires_at > ?)
      ORDER BY n.created_at DESC LIMIT 1`,
    params.username,
    now()
  );
  if (!row) throw new HttpError(404, 'not_found', 'No note from this account');
  return json(await notePayload(env, row));
}

/* -------------------------------------------------------------------------- */
/* Subscriptions and the account center                                       */
/* -------------------------------------------------------------------------- */

async function mutualFriends(request, env, params) {
  const user = await requireUser(request, env);
  const target = await userByUsername(env, params.username);
  if (!target) throw new HttpError(404, 'not_found', 'No such account');
  const rows = await all(
    env,
    `SELECT u.id, u.username, u.display_name, u.avatar_key, u.is_verified
       FROM users u
      WHERE EXISTS (SELECT 1 FROM follows a WHERE a.follower_id = ? AND a.following_id = u.id)
        AND EXISTS (SELECT 1 FROM follows b WHERE b.follower_id = u.id AND b.following_id = ?)
        AND u.deactivated_at IS NULL AND u.deletion_requested_at IS NULL
      ORDER BY u.display_name COLLATE NOCASE ASC
      LIMIT 100`,
    user.id,
    target.id
  );
  return json({
    count: rows.length,
    users: rows.map((row) => ({
      id: row.id,
      username: row.username,
      display_name: row.display_name ?? row.username,
      avatar_url: mediaUrl(request, row.avatar_key) ?? '',
      is_verified: Number(row.is_verified ?? 0),
    })),
  });
}

async function listSubscriptions(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT s.created_at, u.id, u.username, u.display_name, u.avatar_key, u.is_verified
       FROM subscriptions s JOIN users u ON u.id = s.creator_id
      WHERE s.subscriber_id = ? ORDER BY s.created_at DESC`,
    user.id
  );
  return json({
    creators: rows.map((row) => ({
      id: row.id,
      username: row.username,
      name: row.display_name ?? row.username,
      avatarUrl: mediaUrl(request, row.avatar_key),
      isVerified: Boolean(Number(row.is_verified ?? 0)),
      since: row.created_at,
    })),
  });
}

async function subscribeCreator(request, env, params) {
  const user = await requireUser(request, env);
  const creator = await one(env, 'SELECT id FROM users WHERE username = ?', params.username);
  if (!creator) throw new HttpError(404, 'not_found', 'No such account');
  if (creator.id === user.id) throw new HttpError(400, 'self_subscribe', 'You cannot subscribe to yourself');
  await run(
    env,
    'INSERT OR IGNORE INTO subscriptions (id, subscriber_id, creator_id, created_at) VALUES (?,?,?,?)',
    crypto.randomUUID(),
    user.id,
    creator.id,
    now()
  );
  return json({ subscribed: true });
}

async function unsubscribeCreator(request, env, params) {
  const user = await requireUser(request, env);
  await run(
    env,
    'DELETE FROM subscriptions WHERE subscriber_id = ? AND creator_id IN (SELECT id FROM users WHERE username = ?)',
    user.id,
    params.username
  );
  return json({ subscribed: false });
}

async function accountCenter(request, env) {
  const user = await requireUser(request, env);
  const sessions = await one(env, 'SELECT COUNT(*) AS count FROM auth_sessions WHERE user_id = ? AND revoked_at IS NULL', user.id);
  const devices = await all(
    env,
    'SELECT id, device_name, platform, created_at, last_active_at FROM auth_sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_active_at DESC LIMIT 10',
    user.id
  );
  const subscriptions = await one(env, 'SELECT COUNT(*) AS count FROM subscriptions WHERE subscriber_id = ?', user.id);
  return json({
    accounts: [
      {
        id: user.id,
        username: user.username,
        email: user.email ?? null,
        isVerified: Boolean(Number(user.is_verified ?? 0)),
        createdAt: user.created_at,
      },
    ],
    current_id: user.id,
    sessions: Number(sessions?.count ?? 0),
    devices,
    subscriptions: Number(subscriptions?.count ?? 0),
    status: Number(user.is_verified ?? 0) === 1 ? 'verified' : 'standard',
  });
}

/* -------------------------------------------------------------------------- */
/* Message requests                                                           */
/* -------------------------------------------------------------------------- */

async function listMessageRequests(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT r.id, r.thread_id, r.text, r.status, r.created_at, u.id AS from_id, u.username, u.display_name, u.avatar_key, u.is_verified
       FROM message_requests r JOIN users u ON u.id = r.from_id
      WHERE r.to_id = ? ORDER BY r.created_at DESC LIMIT 100`,
    user.id
  );
  return json({
    requests: rows.map((row) => ({
      id: row.id,
      threadId: row.thread_id,
      text: row.text ?? '',
      status: row.status,
      createdAt: row.created_at,
      from: {
        id: row.from_id,
        username: row.username,
        name: row.display_name ?? row.username,
        avatarUrl: mediaUrl(request, row.avatar_key),
        isVerified: Boolean(Number(row.is_verified ?? 0)),
      },
    })),
  });
}

async function decideMessageRequest(request, env, params, decision) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM message_requests WHERE id = ? AND to_id = ?', params.id, user.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such request');
  await run(
    env,
    'UPDATE message_requests SET status = ?, decided_at = ? WHERE id = ?',
    decision,
    now(),
    row.id
  );
  if (decision === 'accepted') {
    await notify(request, env, row.from_id, user.id, 'message_request_accepted', null, { threadId: row.thread_id });
  }
  return json({ status: decision });
}

/* -------------------------------------------------------------------------- */
/* Chat prefs: archive, pin, mute, theme, wallpaper, quick emoji              */
/* -------------------------------------------------------------------------- */

function prefsPayload(row) {
  return {
    threadId: row.thread_id,
    archived: Boolean(Number(row.archived ?? 0)),
    archivedAt: row.archived_at ?? null,
    pinned: Boolean(Number(row.pinned ?? 0)),
    pinnedAt: row.pinned_at ?? null,
    muted: Boolean(Number(row.muted ?? 0)),
    mutedUntil: row.muted_until ?? null,
    themeId: row.theme_id ?? null,
    wallpaperId: row.wallpaper_id ?? null,
    quickEmoji: row.quick_emoji ?? null,
  };
}

async function threadFlag(request, env, params, key, value) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const stamp = { archived: 'archived_at', pinned: 'pinned_at', muted: 'muted_until' }[key];
  if (!stamp) throw new HttpError(400, 'invalid_flag', 'Unknown setting');
  if (key === 'pinned' && value) {
    const pins = await one(env, 'SELECT COUNT(*) AS count FROM thread_prefs WHERE user_id = ? AND pinned = 1 AND archived = 0 AND thread_id != ?', user.id, params.id);
    if (Number(pins?.count ?? 0) >= 3) throw new HttpError(409, 'pinned_limit', 'You can pin three chats');
  }
  const ts = now();
  await run(env, 'INSERT OR IGNORE INTO thread_prefs (thread_id, user_id, updated_at) VALUES (?,?,?)', params.id, user.id, ts);
  // A mute has no fixed end here: the app sends its own time through PATCH.
  if (key === 'muted') {
    await run(env, 'UPDATE thread_prefs SET muted = ?, updated_at = ? WHERE thread_id = ? AND user_id = ?', value ? 1 : 0, ts, params.id, user.id);
  } else {
    await run(
      env,
      `UPDATE thread_prefs SET ${key} = ?, ${stamp} = ?, updated_at = ? WHERE thread_id = ? AND user_id = ?`,
      value ? 1 : 0,
      value ? ts : null,
      ts,
      params.id,
      user.id
    );
  }
  const row = await one(env, 'SELECT * FROM thread_prefs WHERE thread_id = ? AND user_id = ?', params.id, user.id);
  return json(prefsPayload(row));
}

async function getThreadPrefs(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const row = await one(env, 'SELECT * FROM thread_prefs WHERE thread_id = ? AND user_id = ?', params.id, user.id);
  return json(
    row
      ? prefsPayload(row)
      : { threadId: params.id, archived: false, archivedAt: null, pinned: false, pinnedAt: null, muted: false, mutedUntil: null, themeId: null, wallpaperId: null, quickEmoji: null }
  );
}

async function updateThreadPrefs(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const body = await request.json().catch(() => ({}));
  const before = await one(env, 'SELECT * FROM thread_prefs WHERE thread_id = ? AND user_id = ?', params.id, user.id);
  const status = { ...(before ?? {}) };
  const ts = now();
  const pick = (key) => (body[key] === undefined ? status[key] : body[key]);
  const archived = body.archived === undefined ? Number(status.archived ?? 0) : body.archived ? 1 : 0;
  const pinned = body.pinned === undefined ? Number(status.pinned ?? 0) : body.pinned ? 1 : 0;
  if (pinned && !Number(status.pinned ?? 0)) {
    const pins = await one(env, 'SELECT COUNT(*) AS count FROM thread_prefs WHERE user_id = ? AND pinned = 1 AND archived = 0', user.id);
    if (Number(pins?.count ?? 0) >= 3) throw new HttpError(409, 'pinned_limit', 'You can pin three chats');
  }
  const muted = body.muted === undefined ? Number(status.muted ?? 0) : body.muted ? 1 : 0;
  const archivedAt = archived ? status.archived_at ?? ts : null;
  const pinnedAt = pinned ? status.pinned_at ?? ts : null;
  await run(
    env,
    `INSERT INTO thread_prefs (thread_id, user_id, archived, archived_at, pinned, pinned_at, muted, muted_until, theme_id, wallpaper_id, quick_emoji, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(thread_id, user_id) DO UPDATE SET archived=excluded.archived, archived_at=excluded.archived_at, pinned=excluded.pinned,
       pinned_at=excluded.pinned_at, muted=excluded.muted, muted_until=excluded.muted_until, theme_id=excluded.theme_id,
       wallpaper_id=excluded.wallpaper_id, quick_emoji=excluded.quick_emoji, updated_at=excluded.updated_at`,
    params.id,
    user.id,
    archived,
    archivedAt,
    pinned,
    pinnedAt,
    muted,
    body.mutedUntil ?? body.muted_until ?? (muted ? status.muted_until ?? null : null),
    pick('themeId') ?? pick('theme_id') ?? null,
    pick('wallpaperId') ?? pick('wallpaper_id') ?? null,
    pick('quickEmoji') ?? pick('quick_emoji') ?? null,
    ts
  );
  const row = await one(env, 'SELECT * FROM thread_prefs WHERE thread_id = ? AND user_id = ?', params.id, user.id);
  return json(prefsPayload(row));
}

async function organizedThreads(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(env, 'SELECT * FROM thread_prefs WHERE user_id = ?', user.id);
  const archived = rows.filter((row) => Number(row.archived ?? 0) === 1).map((row) => row.thread_id);
  const pinned = rows
    .filter((row) => Number(row.pinned ?? 0) === 1 && Number(row.archived ?? 0) === 0)
    .map((row) => row.thread_id);
  const muted = rows.filter((row) => Number(row.muted ?? 0) === 1).map((row) => row.thread_id);
  return json({ archived, pinned, muted });
}

/* -------------------------------------------------------------------------- */
/* Chat polls                                                                 */
/* -------------------------------------------------------------------------- */

async function pollPayload(env, row) {
  let options = [];
  try {
    options = JSON.parse(row.options_json);
  } catch {
    options = [];
  }
  const votes = await all(env, 'SELECT v.user_id, v.option_id, u.username FROM chat_poll_votes v JOIN users u ON u.id = v.user_id WHERE v.poll_id = ?', row.id);
  return {
    id: row.id,
    threadId: row.thread_id,
    senderId: row.sender_id,
    question: row.question,
    options: options.map((option) => ({
      id: option.id,
      text: option.text,
      voters: votes.filter((vote) => vote.option_id === option.id).map((vote) => vote.username),
    })),
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? null,
    isClosed: Boolean(row.closed_at),
    allowMultiple: Boolean(Number(row.allow_multiple ?? 0)),
    votedBy: [...new Set(votes.map((vote) => vote.username))],
  };
}

async function createThreadPoll(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const body = await request.json().catch(() => ({}));
  const question = String(body.question ?? '').trim().slice(0, 200);
  const options = (Array.isArray(body.options) ? body.options : []).map(String).map((item) => item.trim()).filter(Boolean).slice(0, 10);
  if (!question) throw new HttpError(400, 'missing_question', 'Write a question');
  if (options.length < 2) throw new HttpError(400, 'missing_options', 'A poll needs two choices or more');
  const id = crypto.randomUUID();
  const durationHours = { '1h': 1, '24h': 24, '7d': 168 }[String(body.duration ?? '')] ?? null;
  const createdAt = now();
  await run(
    env,
    'INSERT INTO chat_polls (id, thread_id, sender_id, question, options_json, allow_multiple, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)',
    id,
    params.id,
    user.id,
    question,
    JSON.stringify(options.map((text) => ({ id: crypto.randomUUID(), text }))),
    body.allowMultiple || body.allow_multiple ? 1 : 0,
    createdAt,
    durationHours ? new Date(Date.now() + durationHours * 3600 * 1000).toISOString() : null
  );
  const row = await one(env, 'SELECT * FROM chat_polls WHERE id = ?', id);
  return json(await pollPayload(env, row), 201);
}

async function listThreadPolls(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const rows = await all(env, 'SELECT * FROM chat_polls WHERE thread_id = ? ORDER BY created_at DESC LIMIT 50', params.id);
  return json(await Promise.all(rows.map((row) => pollPayload(env, row))));
}

async function voteThreadPoll(request, env, params) {
  const user = await requireUser(request, env);
  const poll = await one(env, 'SELECT * FROM chat_polls WHERE id = ?', params.id);
  if (!poll) throw new HttpError(404, 'not_found', 'No such poll');
  await ensureThreadMember(env, poll.thread_id, user.id);
  if (poll.closed_at) throw new HttpError(409, 'poll_closed', 'This poll is closed');
  const body = await request.json().catch(() => ({}));
  const optionId = String(body.option_id ?? body.optionId ?? '').trim();
  let options = [];
  try {
    options = JSON.parse(poll.options_json);
  } catch {
    options = [];
  }
  if (!options.some((option) => option.id === optionId)) throw new HttpError(400, 'invalid_option', 'Pick one of the choices');
  if (!Number(poll.allow_multiple ?? 0)) {
    await run(env, 'DELETE FROM chat_poll_votes WHERE poll_id = ? AND user_id = ?', poll.id, user.id);
  }
  await run(
    env,
    'INSERT OR IGNORE INTO chat_poll_votes (poll_id, user_id, option_id, created_at) VALUES (?,?,?,?)',
    poll.id,
    user.id,
    optionId,
    now()
  );
  return json(await pollPayload(env, poll));
}

async function closeThreadPoll(request, env, params) {
  const user = await requireUser(request, env);
  const poll = await one(env, 'SELECT * FROM chat_polls WHERE id = ?', params.id);
  if (!poll) throw new HttpError(404, 'not_found', 'No such poll');
  if (poll.sender_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the author can close a poll');
  if (!poll.closed_at) await run(env, 'UPDATE chat_polls SET closed_at = ? WHERE id = ?', now(), poll.id);
  const row = await one(env, 'SELECT * FROM chat_polls WHERE id = ?', poll.id);
  return json(await pollPayload(env, row));
}

/* -------------------------------------------------------------------------- */
/* Sticker packs                                                              */
/* -------------------------------------------------------------------------- */

function stickerPackPayload(row, installed) {
  return {
    id: row.id,
    name: row.name,
    creator: row.creator ?? '',
    cover: row.cover ?? '',
    count: Number(row.item_count ?? 0),
    installed: Boolean(installed),
  };
}

async function listStickerPacks(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT p.*, (SELECT COUNT(*) FROM sticker_items i WHERE i.pack_id = p.id) AS item_count,
       EXISTS(SELECT 1 FROM sticker_installs s WHERE s.pack_id = p.id AND s.user_id = ?) AS installed
     FROM sticker_packs p ORDER BY p.created_at ASC LIMIT 100`,
    user.id
  );
  return json({ packs: rows.map((row) => stickerPackPayload(row, Number(row.installed ?? 0))) });
}

async function installedStickerPacks(request, env) {
  const user = await requireUser(request, env);
  const rows = await all(
    env,
    `SELECT p.*, (SELECT COUNT(*) FROM sticker_items i WHERE i.pack_id = p.id) AS item_count
       FROM sticker_installs s JOIN sticker_packs p ON p.id = s.pack_id
      WHERE s.user_id = ? ORDER BY s.created_at DESC`,
    user.id
  );
  return json({ packs: rows.map((row) => stickerPackPayload(row, 1)) });
}

async function createStickerPack(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? '').trim().slice(0, 80);
  if (!name) throw new HttpError(400, 'missing_name', 'Give the pack a name');
  const id = crypto.randomUUID();
  const ts = now();
  await run(env, 'INSERT INTO sticker_packs (id, name, creator, cover, created_at) VALUES (?,?,?,?,?)', id, name, user.username, String(body.cover ?? '').slice(0, 120), ts);
  const stickers = Array.isArray(body.stickers) ? body.stickers.slice(0, 60) : [];
  for (const sticker of stickers) {
    const glyph = String(sticker?.glyph ?? '').trim().slice(0, 8);
    if (!glyph) continue;
    await run(
      env,
      'INSERT INTO sticker_items (id, pack_id, name, glyph, category, keywords) VALUES (?,?,?,?,?,?)',
      crypto.randomUUID(),
      id,
      String(sticker.name ?? glyph).slice(0, 60),
      glyph,
      String(sticker.category ?? 'funny').slice(0, 30),
      Array.isArray(sticker.keywords) ? sticker.keywords.join(',').slice(0, 200) : ''
    );
  }
  await run(env, 'INSERT OR IGNORE INTO sticker_installs (user_id, pack_id, created_at) VALUES (?,?,?)', user.id, id, ts);
  const row = await one(env, 'SELECT p.*, (SELECT COUNT(*) FROM sticker_items i WHERE i.pack_id = p.id) AS item_count FROM sticker_packs p WHERE p.id = ?', id);
  return json({ pack: stickerPackPayload(row, 1) }, 201);
}

async function getStickerPack(request, env, params) {
  await requireUser(request, env);
  const row = await one(env, 'SELECT p.*, (SELECT COUNT(*) FROM sticker_items i WHERE i.pack_id = p.id) AS item_count FROM sticker_packs p WHERE p.id = ?', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such pack');
  const stickers = await all(env, 'SELECT * FROM sticker_items WHERE pack_id = ? ORDER BY name ASC', row.id);
  return json({
    pack: stickerPackPayload(row, 0),
    stickers: stickers.map((sticker) => ({
      id: sticker.id,
      name: sticker.name,
      glyph: sticker.glyph,
      packId: sticker.pack_id,
      packName: row.name,
      category: sticker.category ?? 'funny',
      keywords: (sticker.keywords ?? '').split(',').filter(Boolean),
    })),
  });
}

async function installStickerPack(request, env, params, installing) {
  const user = await requireUser(request, env);
  const pack = await one(env, 'SELECT id FROM sticker_packs WHERE id = ?', params.id);
  if (!pack) throw new HttpError(404, 'not_found', 'No such pack');
  if (installing) {
    await run(env, 'INSERT OR IGNORE INTO sticker_installs (user_id, pack_id, created_at) VALUES (?,?,?)', user.id, pack.id, now());
  } else {
    await run(env, 'DELETE FROM sticker_installs WHERE user_id = ? AND pack_id = ?', user.id, pack.id);
  }
  return json({ installed: Boolean(installing) });
}

async function searchStickers(request, env) {
  await requireUser(request, env);
  const url = new URL(request.url);
  const q = String(url.searchParams.get('q') ?? '').trim();
  const like = `%${q}%`;
  const rows = q
    ? await all(env, 'SELECT * FROM sticker_items WHERE name LIKE ? OR keywords LIKE ? OR glyph = ? LIMIT 60', like, like, q)
    : await all(env, 'SELECT * FROM sticker_items LIMIT 60');
  return json({
    stickers: rows.map((row) => ({
      id: row.id,
      name: row.name,
      glyph: row.glyph,
      packId: row.pack_id,
      category: row.category ?? 'funny',
      keywords: (row.keywords ?? '').split(',').filter(Boolean),
    })),
  });
}

/* -------------------------------------------------------------------------- */
/* Voice messages                                                             */
/* -------------------------------------------------------------------------- */

async function sendVoiceMessage(request, env, params) {
  const user = await requireUser(request, env);
  await ensureThreadMember(env, params.id, user.id);
  const multipart = request.headers.get('content-type')?.startsWith('multipart/form-data');
  const form = multipart ? await request.formData() : null;
  const body = form ? {} : await request.json().catch(() => ({}));
  const caption = String(form?.get('body') ?? body.body ?? '').trim().slice(0, 4000);
  const duration = Math.round(Number(form?.get('duration_ms') ?? body.duration ?? body.duration_ms ?? 0));
  if (!Number.isFinite(duration) || duration < 0 || duration > 15 * 60 * 1000) {
    throw new HttpError(400, 'invalid_duration', 'A voice note is 15 minutes at most');
  }
  const requestId = form ? String(form.get('request_id') ?? '') : '';
  if (form && !/^[a-zA-Z0-9_-]{8,80}$/.test(requestId)) {
    throw new HttpError(400, 'invalid_request_id', 'Missing recording ID');
  }
  const id = form
    ? await sha256Hex(JSON.stringify([user.id, params.id, requestId]))
    : crypto.randomUUID();
  const payload = (row) => ({
    id, thread_id: params.id, body: caption || null, media_url: mediaUrl(request, row.media_key),
    duration: row.duration_ms, created_at: row.created_at,
  });
  if (form) {
    const existing = await one(env, 'SELECT * FROM voice_messages WHERE id = ?', id);
    if (existing?.deleted_at) throw new HttpError(410, 'voice_deleted', 'This recording was deleted');
    if (existing) return json(payload(existing));
  }
  let mediaKey = String(body.media_key ?? body.mediaKey ?? '').trim();
  if (form) {
    const file = form.get('file');
    const type = typeof file !== 'string' ? file?.type?.split(';')[0]?.toLowerCase() : '';
    if (!file || typeof file === 'string' || !isVoiceAudio(type)) {
      throw new HttpError(415, 'unsupported_type', 'Upload an audio recording');
    }
    if (!file.size || file.size > MAX_VOICE_BYTES) throw new HttpError(413, 'invalid_size', 'The recording must be between 1 byte and 20 MB');
    mediaKey = `message/${user.id}/${crypto.randomUUID()}.${type.split('/')[1].replace(/^x-/, '').replace(/^mp4$/, 'm4a')}`;
    await env.FILES.put(mediaKey, file.stream(), { httpMetadata: { contentType: type } });
  } else {
    if (!mediaKey.startsWith(`message/${user.id}/`)) {
      throw new HttpError(400, 'invalid_media', 'Voice notes must be uploaded by the sender');
    }
    const object = await env.FILES.head(mediaKey);
    if (!object || !isVoiceAudio(object.httpMetadata?.contentType) || !object.size || object.size > MAX_VOICE_BYTES) {
      throw new HttpError(415, 'unsupported_type', 'Upload an audio recording');
    }
  }
  const createdAt = now();
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO voice_messages (id, thread_id, sender_id, media_key, duration_ms, waveform_json, created_at) VALUES (?,?,?,?,?,?,?)')
        .bind(id, params.id, user.id, mediaKey, duration, body.waveform ? JSON.stringify(body.waveform) : null, createdAt),
      env.DB.prepare('INSERT INTO messages (id, thread_id, sender_id, body, media_key, created_at, kind, duration_ms) VALUES (?,?,?,?,?,?,?,?)')
        .bind(id, params.id, user.id, caption || null, mediaKey, createdAt, 'voice', duration),
    ]);
  } catch (error) {
    if (form) {
      const existing = await one(env, 'SELECT * FROM voice_messages WHERE id = ?', id);
      if (existing?.media_key !== mediaKey) await env.FILES.delete(mediaKey).catch(() => {});
      if (existing && !existing.deleted_at) return json(payload(existing));
    }
    throw error;
  }
  const recipient = await one(env, 'SELECT user_id FROM thread_members WHERE thread_id = ? AND user_id != ? LIMIT 1', params.id, user.id);
  if (recipient) await notify(request, env, recipient.user_id, user.id, 'message', null, { threadId: params.id }).catch(() => {});
  return json(payload({ media_key: mediaKey, duration_ms: duration, created_at: createdAt }), 201);
}

const MAX_VOICE_BYTES = 20 * 1024 * 1024;
function isVoiceAudio(type) {
  return /^audio\/(mp4|m4a|x-m4a|aac|mpeg|webm|ogg|wav|x-wav)$/.test(type ?? '');
}

async function transcribeVoiceMessage(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, `SELECT v.media_key FROM voice_messages v
    JOIN thread_members tm ON tm.thread_id = v.thread_id AND tm.user_id = ?
    JOIN messages m ON m.id = v.id AND m.thread_id = v.thread_id
    WHERE v.id = ? AND v.deleted_at IS NULL`, user.id, params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such voice note');
  if (!env.DEEPGRAM_API_KEY) throw new HttpError(503, 'transcription_unconfigured', 'Voice transcription is unavailable');
  const object = await env.FILES.get(row.media_key);
  const type = object?.httpMetadata?.contentType;
  if (!object || !isVoiceAudio(type) || !object.size || object.size > MAX_VOICE_BYTES) {
    throw new HttpError(415, 'unsupported_type', 'The recording cannot be transcribed');
  }
  const allowance = await one(env, `INSERT INTO voice_transcription_limits (user_id, day, requests)
    VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET
    requests = CASE WHEN day = excluded.day THEN requests + 1 ELSE 1 END,
    day = excluded.day WHERE day != excluded.day OR requests < 25 RETURNING requests`,
    user.id, now().slice(0, 10));
  if (!allowance) throw new HttpError(429, 'transcription_limit', 'Daily voice transcription limit reached');
  const upstream = await fetch('https://api.deepgram.com/v1/listen?model=nova-3&detect_language=true&smart_format=true', {
    method: 'POST',
    redirect: 'error',
    headers: { authorization: `Token ${env.DEEPGRAM_API_KEY}`, 'content-type': type },
    body: object.body,
    signal: AbortSignal.timeout(45_000),
  }).catch(() => null);
  if (!upstream?.ok) throw new HttpError(502, 'transcription_failed', 'Could not transcribe this recording');
  const data = await upstream.json().catch(() => null);
  const text = data?.results?.channels?.[0]?.alternatives?.[0]?.transcript;
  if (typeof text !== 'string') throw new HttpError(502, 'transcription_failed', 'Could not transcribe this recording');
  return json({ text: text.trim() });
}

async function voiceHistory(request, env) {
  const user = await requireUser(request, env);
  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 100) || 100, 1), 200);
  const rows = await all(
    env,
    `SELECT v.*, t.id AS thread, u.username, u.avatar_key
       FROM voice_messages v JOIN users u ON u.id = v.sender_id LEFT JOIN threads t ON t.id = v.thread_id
      WHERE v.deleted_at IS NULL AND v.thread_id IN (SELECT thread_id FROM thread_members WHERE user_id = ?)
      ORDER BY v.created_at DESC LIMIT ?`,
    user.id,
    limit
  );
  return json(
    rows.map((row) => ({
      id: row.id,
      threadId: row.thread_id,
      username: row.username,
      avatarUrl: mediaUrl(request, row.avatar_key),
      mediaUrl: mediaUrl(request, row.media_key),
      duration: Number(row.duration_ms ?? 0),
      createdAt: row.created_at,
      isMine: row.sender_id === user.id,
    }))
  );
}

async function deleteVoiceMessage(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM voice_messages WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such voice note');
  if (row.sender_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the sender can delete a voice note');
  await run(env, 'UPDATE voice_messages SET deleted_at = ? WHERE id = ?', now(), row.id);
  await run(env, 'DELETE FROM message_reads WHERE message_id = ?', row.id);
  await run(env, 'DELETE FROM messages WHERE id = ?', row.id);
  return json({ deleted: true });
}

async function requireAiCharacterAdmin(request, env) {
  const claims = await requestClaims(request, env);
  if (!claims) throw new HttpError(401, 'unauthorized', 'Sign in first.');
  if (claims.email_verified !== true) {
    throw new HttpError(403, 'staff_verification_required', 'Verify your email before using AI Character Studio.');
  }
  const email = normalizedEmail(claims.email);
  const isAdmin = email === ADMIN_EMAIL;
  const isModerator = !isAdmin && Boolean(await one(env,
    'SELECT id FROM platform_moderators WHERE lower(email) = ? LIMIT 1', email));
  if (!isAdmin && !isModerator) {
    throw new HttpError(403, 'staff_required', 'AI Character Studio is available only to Esogram administrators and moderators.');
  }
  const user = await requireUser(request, env);
  if (isAdmin) await bindAiFollowAdmin(env, user.id, now());
  return { ...user, is_admin: isAdmin };
}

async function requirePlatformAdmin(request, env) {
  const admin = await requireAiCharacterAdmin(request, env);
  if (!admin.is_admin) {
    throw new HttpError(403, 'admin_required', 'Only the Esogram administrator can delete AI character profiles.');
  }
  return admin;
}

async function publishDueScheduledPosts(env) {
  await run(
    env,
    `UPDATE posts
        SET schedule_status = 'published',
            moderation_status = COALESCE(scheduled_moderation_status, 'approved'),
            created_at = scheduled_at
      WHERE schedule_status = 'scheduled'
        AND deleted_at IS NULL
        AND scheduled_at IS NOT NULL
        AND scheduled_at <= ?`,
    now()
  );
}

async function listScheduledPosts(request, env) {
  const user = await requireUser(request, env);
  await publishDueScheduledPosts(env);
  const rows = await all(
    env,
    `SELECT id, caption, media_type, post_kind, image_key, poster_key, thumb_key, scheduled_at, created_at
       FROM posts
      WHERE user_id = ? AND schedule_status = 'scheduled' AND deleted_at IS NULL
      ORDER BY scheduled_at ASC`,
    user.id
  );
  return json({
    items: rows.map((row) => ({
      id: row.id,
      caption: row.caption ?? '',
      media_type: row.media_type,
      post_kind: row.post_kind,
      scheduled_at: row.scheduled_at,
      created_at: row.created_at,
      preview_url: mediaUrl(request, row.media_type === 'video' ? (row.poster_key || row.thumb_key || row.image_key) : (row.thumb_key || row.poster_key || row.image_key), env) ?? '',
    })),
  });
}

async function rescheduleScheduledPost(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const scheduledTime = new Date(String(body.scheduled_at ?? '')).getTime();
  if (!Number.isFinite(scheduledTime) || scheduledTime < Date.now() + 30_000 || scheduledTime > Date.now() + 75 * 24 * 60 * 60 * 1000) {
    throw new HttpError(400, 'invalid_schedule', 'Choose a time from now up to 75 days ahead');
  }
  const row = await one(env, 'SELECT id, user_id, schedule_status FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!row || (row.schedule_status ?? 'published') !== 'scheduled') throw new HttpError(404, 'not_found', 'No such scheduled post');
  if (row.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can change this scheduled post');
  const scheduledAt = new Date(scheduledTime).toISOString();
  await run(env, 'UPDATE posts SET scheduled_at = ? WHERE id = ? AND user_id = ?', scheduledAt, row.id, user.id);
  return json({ id: row.id, scheduled_at: scheduledAt });
}

async function cancelScheduledPost(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT id, user_id, schedule_status FROM posts WHERE id = ? AND deleted_at IS NULL', params.id);
  if (!row || (row.schedule_status ?? 'published') !== 'scheduled') throw new HttpError(404, 'not_found', 'No such scheduled post');
  if (row.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can cancel this scheduled post');
  await run(env, "UPDATE posts SET schedule_status = 'cancelled', deleted_at = ?, pinned_at = NULL WHERE id = ? AND user_id = ?", now(), row.id, user.id);
  return json({ success: true, id: row.id });
}

function playlistSummary(row, itemCount, coverUrl, hasPost = false) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    is_private: Number(row.is_private ?? 0) === 1,
    item_count: Number(itemCount ?? 0),
    cover_url: coverUrl,
    has_post: hasPost,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function playlistCover(env, playlistId, viewerId) {
  const item = await one(
    env,
    `SELECT p.image_key, p.poster_key, p.thumb_key, p.media_type
       FROM playlist_items pi JOIN posts p ON p.id = pi.post_id JOIN users u ON u.id = p.user_id
      WHERE pi.playlist_id = ? AND p.deleted_at IS NULL
        AND COALESCE(p.schedule_status, 'published') != 'scheduled'
        AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
        AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
          OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
        AND ${POST_AUDIENCE_VISIBILITY}
      ORDER BY pi.added_at DESC LIMIT 1`,
    playlistId, ...visiblePostParams(viewerId)
  );
  if (!item) return null;
  return item.media_type === 'video'
    ? (item.poster_key || item.thumb_key || item.image_key || null)
    : (item.thumb_key || item.poster_key || item.image_key || null);
}

async function playlistItemCount(env, playlistId, viewerId) {
  const row = await one(
    env,
    `SELECT COUNT(*) AS total
       FROM playlist_items pi JOIN posts p ON p.id = pi.post_id JOIN users u ON u.id = p.user_id
      WHERE pi.playlist_id = ? AND p.deleted_at IS NULL
        AND COALESCE(p.schedule_status, 'published') != 'scheduled'
        AND COALESCE(p.moderation_status, 'approved') IN ('approved', 'sensitive')
        AND (COALESCE(u.is_private, 0) = 0 OR u.id = ?
          OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))
        AND ${POST_AUDIENCE_VISIBILITY}`,
    playlistId, ...visiblePostParams(viewerId)
  );
  return row?.total ?? 0;
}

async function listPlaylists(request, env) {
  const user = await requireUser(request, env);
  const postId = new URL(request.url).searchParams.get('post_id');
  const rows = await all(env, 'SELECT * FROM playlists WHERE user_id = ? ORDER BY updated_at DESC, created_at DESC', user.id);
  const playlists = [];
  for (const row of rows) {
    const count = await playlistItemCount(env, row.id, user.id);
    const coverKey = await playlistCover(env, row.id, user.id);
    const hasPost = postId
      ? Boolean(await one(env, 'SELECT 1 AS hit FROM playlist_items WHERE playlist_id = ? AND post_id = ?', row.id, postId))
      : false;
    playlists.push(playlistSummary(row, count, mediaUrl(request, coverKey, env) ?? '', hasPost));
  }
  return json({ playlists });
}

async function createPlaylist(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? '').trim();
  if (!name || name.length > 80) throw new HttpError(400, 'invalid_name', 'Use a playlist name from 1 to 80 characters');
  const description = String(body.description ?? '').trim().slice(0, 300);
  const isPrivate = body.is_private === true || body.is_private === 1 || body.is_private === '1' ? 1 : 0;
  const id = crypto.randomUUID();
  const timestamp = now();
  await run(
    env,
    'INSERT INTO playlists (id, user_id, name, description, is_private, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    id, user.id, name, description, isPrivate, timestamp, timestamp
  );
  return json({ playlist: playlistSummary({ id, name, description, is_private: isPrivate, created_at: timestamp, updated_at: timestamp }, 0, '') }, 201);
}

async function updatePlaylist(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM playlists WHERE id = ?', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such playlist');
  if (row.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can change this playlist');
  const body = await request.json().catch(() => ({}));
  const name = body.name === undefined ? row.name : String(body.name).trim();
  if (!name || name.length > 80) throw new HttpError(400, 'invalid_name', 'Use a playlist name from 1 to 80 characters');
  const description = body.description === undefined ? (row.description ?? '') : String(body.description).trim().slice(0, 300);
  const isPrivate = body.is_private === undefined
    ? Number(row.is_private ?? 0)
    : (body.is_private === true || body.is_private === 1 || body.is_private === '1' ? 1 : 0);
  const timestamp = now();
  await run(
    env,
    'UPDATE playlists SET name = ?, description = ?, is_private = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    name, description, isPrivate, timestamp, row.id, user.id
  );
  const coverKey = await playlistCover(env, row.id, user.id);
  const count = await playlistItemCount(env, row.id, user.id);
  return json({ playlist: playlistSummary({ ...row, name, description, is_private: isPrivate, updated_at: timestamp }, count, mediaUrl(request, coverKey, env) ?? '') });
}

async function deletePlaylist(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT id, user_id FROM playlists WHERE id = ?', params.id);
  if (!row) throw new HttpError(404, 'not_found', 'No such playlist');
  if (row.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can delete this playlist');
  await run(env, 'DELETE FROM playlist_items WHERE playlist_id = ?', row.id);
  await run(env, 'DELETE FROM playlists WHERE id = ? AND user_id = ?', row.id, user.id);
  return json({ success: true });
}

async function getPlaylist(request, env, params) {
  const user = await requireUser(request, env);
  const row = await one(env, 'SELECT * FROM playlists WHERE id = ?', params.id);
  if (!row || (Number(row.is_private ?? 0) === 1 && row.user_id !== user.id)) throw new HttpError(404, 'not_found', 'No such playlist');
  const itemIds = await all(env, 'SELECT post_id FROM playlist_items WHERE playlist_id = ? ORDER BY added_at DESC', row.id);
  const rows = itemIds.length
    ? await all(env, `${POST_SELECT} AND p.id IN (${itemIds.map(() => '?').join(',')})`, ...postSelectParams(user.id), ...itemIds.map((item) => item.post_id))
    : [];
  const mapped = await mapPosts(request, env, rows, user.id);
  const order = new Map(itemIds.map((item, index) => [item.post_id, index]));
  mapped.sort((left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
  const coverKey = await playlistCover(env, row.id, user.id);
  const count = await playlistItemCount(env, row.id, user.id);
  return json({
    playlist: playlistSummary(row, count, mediaUrl(request, coverKey, env) ?? ''),
    items: mapped,
  });
}

async function addPlaylistItem(request, env, params) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const postId = String(body.post_id ?? '').trim();
  const playlist = await one(env, 'SELECT id, user_id FROM playlists WHERE id = ?', params.id);
  if (!playlist) throw new HttpError(404, 'not_found', 'No such playlist');
  if (playlist.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can change this playlist');
  const visible = postId ? await one(env, `SELECT p.id ${VISIBLE_POSTS} AND p.id = ?`, ...visiblePostParams(user.id), postId) : null;
  if (!visible) throw new HttpError(404, 'not_found', 'This post is not available');
  const timestamp = now();
  await run(env, 'INSERT OR IGNORE INTO playlist_items (playlist_id, post_id, user_id, added_at) VALUES (?,?,?,?)', playlist.id, postId, user.id, timestamp);
  await run(env, 'UPDATE playlists SET updated_at = ? WHERE id = ?', timestamp, playlist.id);
  return json({ success: true, playlist_id: playlist.id, post_id: postId });
}

async function removePlaylistItem(request, env, params) {
  const user = await requireUser(request, env);
  const playlist = await one(env, 'SELECT id, user_id FROM playlists WHERE id = ?', params.id);
  if (!playlist) throw new HttpError(404, 'not_found', 'No such playlist');
  if (playlist.user_id !== user.id) throw new HttpError(403, 'not_owner', 'Only the owner can change this playlist');
  await run(env, 'DELETE FROM playlist_items WHERE playlist_id = ? AND post_id = ?', playlist.id, params.postId);
  await run(env, 'UPDATE playlists SET updated_at = ? WHERE id = ?', now(), playlist.id);
  return json({ success: true });
}

const ROUTES = [
  ...d1AdminRoutes({ requireAdmin, json, HttpError }),
  ...r2AdminRoutes({ requireAdmin, json }),
  ...aiCharacterRoutes({ requireAdmin: requireAiCharacterAdmin, requirePlatformAdmin, adminEmail: ADMIN_EMAIL, currentUser, all, one, run, json, HttpError, now, generateText: openaiText, generateImage: openaiCharacterImage, inBackground }),
  ['GET', /^\/api\/filters$/, filtersRoute],
  ['GET', /^\/api\/filters\/my$/, myFiltersRoute],
  ['GET', /^\/api\/filters\/favorites$/, favoriteFiltersRoute],
  ['POST', /^\/api\/filters\/custom$/, createFilterRoute],
  ['POST', /^\/api\/filters\/(?<id>[^/]+)\/favorite$/, favoriteFilterRoute],
  ['DELETE', /^\/api\/filters\/(?<id>[^/]+)\/favorite$/, unfavoriteFilterRoute],
  ['POST', /^\/api\/filters\/(?<id>[^/]+)\/use$/, useFilterRoute],
  ['GET', /^\/api\/filters\/(?<id>[^/]+)$/, filterByIdRoute],
  ['DELETE', /^\/api\/filters\/(?<id>[^/]+)$/, deleteFilterRoute],
  ['GET', /^\/api\/online-filters$/, onlineFiltersRoute],
  ['GET', /^\/api\/online-filters\/favorites$/, onlineFilterFavoritesRoute],
  ['POST', /^\/api\/online-filters\/favorite$/, onlineFilterFavoriteSaveRoute],
  ['DELETE', /^\/api\/online-filters\/favorite\/(?<id>[^/]+)$/, onlineFilterFavoriteRemoveRoute],
  ['GET', /^\/api\/online-filters\/recent$/, onlineFilterRecentRoute],
  ['POST', /^\/api\/online-filters\/recent$/, onlineFilterRecentSaveRoute],
  ['GET', /^\/api\/online-filters\/(?<id>[^/]+)\/preview$/, photdevPreviewRoute],
  ['GET', /^\/api\/online-filters\/(?<id>[^/]+)\/lut$/, photdevLutResponse],
  ['GET', /^\/api\/effects$/, arEffectsRoute],
  ['GET', /^\/api\/effects\/categories$/, arEffectCategoriesRoute],
  ['GET', /^\/api\/effects\/favou?rites$/, arEffectFavoritesRoute],
  ['GET', /^\/api\/effects\/engine\/(?<file>[a-zA-Z0-9._-]+)$/, arEffectEngineRoute],
  ['GET', /^\/api\/effects\/(?<id>[^/]+)\/thumbnail$/, arEffectThumbnailRoute],
  ['GET', /^\/api\/effects\/(?<id>[^/]+)\/download$/, arEffectDownloadRoute],
  ['POST', /^\/api\/effects\/(?<id>[^/]+)\/favou?rite$/, arEffectFavouriteSaveRoute],
  ['DELETE', /^\/api\/effects\/(?<id>[^/]+)\/favou?rite$/, arEffectFavouriteRemoveRoute],
  ['GET', /^\/api\/effects\/(?<id>[^/]+)$/, arEffectDetailRoute],
  ['GET', /^\/api\/giphy\/trending$/, giphyTrendingRoute],
  ['GET', /^\/api\/giphy\/search$/, giphySearchRoute],
  ['GET', /^\/api\/giphy\/categories$/, giphyCategoriesRoute],
  ['GET', /^\/api\/giphy\/gif\/(?<id>[^/]+)$/, giphyGifRoute],
  ['POST', /^\/api\/giphy\/favorite$/, giphyFavoriteSaveRoute],
  ['DELETE', /^\/api\/giphy\/favorite\/(?<id>[^/]+)$/, giphyFavoriteRemoveRoute],
  ['GET', /^\/api\/giphy\/favorites$/, giphyFavoritesRoute],
  ['POST', /^\/api\/giphy\/recent$/, giphyRecentSaveRoute],
  ['GET', /^\/api\/giphy\/recent$/, giphyRecentRoute],
  ['GET', /^\/api\/admin\/ads$/, listPlatformAds],
  ['POST', /^\/api\/admin\/ads$/, createPlatformAd],
  ['PATCH', /^\/api\/admin\/ads\/(?<id>[^/]+)$/, updatePlatformAd],
  ['DELETE', /^\/api\/admin\/ads\/(?<id>[^/]+)$/, deletePlatformAd],
  ['POST', /^\/api\/ads$/, createAd],
  ['GET', /^\/api\/ads$/, listMyAds],
  ['GET', /^\/api\/ads\/delivery$/, deliverAds],
  ['GET', /^\/api\/ads\/config$/, adConfigRoute],
  ['GET', /^\/api\/admin\/ai-credit-budget$/, (r,e)=>getAdminAiCreditBudget(r,e,requireAdmin)],
  ['POST', /^\/api\/ads\/impression$/, adImpressionRoute],
  ['POST', /^\/api\/ads\/click$/, adClickRoute],
  ['POST', /^\/api\/ads\/reward\/sessions$/, (r,e)=>createAdRewardSession(r,e,requireUser)],
  ['GET', /^\/api\/ads\/reward\/sessions\/(?<id>[^/]+)$/, (r,e,p)=>getAdRewardSession(r,e,requireUser,p.id)],
  ['POST', /^\/api\/ads\/reward\/sessions\/(?<id>[^/]+)\/cancel$/, (r,e,p)=>cancelAdRewardSession(r,e,requireUser,p.id)],
  ['GET', /^\/api\/webhooks\/admob\/rewarded$/, adMobRewardSsv],
  ['POST', /^\/api\/ads\/reward\/claim$/, adRewardClaimRoute],
  ['GET', /^\/api\/ads\/earnings$/, adEarningsRoute],
  ['GET', /^\/api\/ads\/settings$/, adSettingsRoute],
  ['PATCH', /^\/api\/ads\/settings$/, adSettingsUpdateRoute],
  ['POST', /^\/api\/ads\/premium\/remove-ads$/, adRemoveAdsRoute],
  ['POST', /^\/api\/ads\/hide$/, adHideRoute],
  ['POST', /^\/api\/ads\/report$/, adReportRoute],
  ['POST', /^\/api\/billing\/advertiser-checkout$/, advertiserCheckout],
  ['GET', /^\/api\/moderation\/ads$/, moderationAds],
  ['PATCH', /^\/api\/moderation\/ads\/(?<id>[^/]+)$/, reviewAd],
  ['POST', /^\/api\/ads\/(?<id>[^/]+)\/impression$/, (r,e,p)=>adEvent(r,e,p,'IMPRESSION')],
  ['POST', /^\/api\/ads\/(?<id>[^/]+)\/click$/, (r,e,p)=>adEvent(r,e,p,'CLICK')],
  ['POST', /^\/api\/ads\/(?<id>[^/]+)\/hide$/, hideAd],
  ['POST', /^\/api\/ads\/(?<id>[^/]+)\/report$/, reportAd],
  ['GET', /^\/api\/ads\/(?<id>[^/]+)\/insights$/, listAdInsights],
  ['POST', /^\/api\/boosts$/, createBoost],
  ['POST', /^\/api\/translate$/, translateText],
  ['POST', /^\/api\/translate\/batch$/, translateTextBatch],

  ['GET', /^\/api\/creator\/payouts$/, creatorPayoutStatusRoute],
  ['POST', /^\/api\/creator\/payouts\/onboarding$/, creatorPayoutOnboardingRoute],
  ['GET', /^\/api\/creator\/payouts\/return$/, creatorPayoutReturn],
  ['GET', /^\/api\/creator\/payouts\/refresh$/, creatorPayoutReturn],
  ['POST', /^\/api\/billing\/coin-checkout$/, createCoinCheckoutRoute],
  ['POST', /^\/api\/billing\/subscription-checkout$/, createSubscriptionCheckoutRoute],
  ['POST', /^\/api\/billing\/portal$/, createSubscriptionPortalRoute],
  ['GET', /^\/api\/billing\/subscription$/, subscriptionStatusRoute],
  ['GET', /^\/api\/admin\/moderators$/, listPlatformModerators],
  ['POST', /^\/api\/admin\/moderators$/, addPlatformModerator],
  ['DELETE', /^\/api\/admin\/moderators\/(?<id>[^/]+)$/, removePlatformModerator],
  ['GET', /^\/api\/account\/status$/, accountStatus],
  ['POST', /^\/api\/account\/deactivate$/, deactivateMyAccount],
  ['POST', /^\/api\/account\/delete$/, deleteMyAccount],
  ['POST', /^\/api\/account\/reactivate$/, reactivateMyAccount],
  ['DELETE', /^\/api\/users\/me$/, deleteMyAccount],
  ['POST', /^\/api\/users\/me\/deactivate$/, deactivateMyAccount],
  ['POST', /^\/api\/data\/download$/, requestAccountDataDownload],
  ['POST', /^\/api\/settings\/data-download$/, requestAccountDataDownload],
  ['POST', /^\/api\/webhooks\/resend$/, resendWebhook],
  ['POST', /^\/api\/settings\/report$/, supportReport],
  ['POST', /^\/api\/ai\/caption$/, (r, e) => aiGenerate(r, e, 'CAPTION')],
  ['POST', /^\/api\/ai\/hashtags$/, (r, e) => aiGenerate(r, e, 'HASHTAGS')],
  ['POST', /^\/api\/ai\/reel-edit$/, (r, e) => aiGenerate(r, e, 'REEL_EDIT')],
  ['POST', /^\/api\/ai\/subtitles$/, (r, e) => aiGenerate(r, e, 'SUBTITLES')],
  ['POST', /^\/api\/ai\/thumbnail$/, (r, e) => aiGenerate(r, e, 'THUMBNAIL')],
  ['POST', /^\/api\/ai\/best-time$/, (r, e) => aiGenerate(r, e, 'BEST_TIME')],
  ['POST', /^\/api\/editor\/transcribe$/, transcribeEditorMedia],
  ['GET', /^\/api\/ai\/drafts$/, listAiDrafts],
  ['POST', /^\/api\/ai\/drafts$/, createAiDraft],
  ['DELETE', /^\/api\/ai\/drafts\/(?<id>[^/]+)$/, deleteAiDraft],
  ['GET', /^\/api\/ai\/jobs\/(?<jobId>[^/]+)$/, aiJob],
  ['GET', /^\/api\/ai\/host$/, getAiHost],
  ['POST', /^\/api\/ai\/host\/create$/, createAiHost],
  ['POST', /^\/api\/ai\/host\/chat$/, aiHostChat],
  ['POST', /^\/api\/account\/appeals$/, submitAccountAppeal],
  ['GET', /^\/api\/moderation\/account-appeals$/, moderationAccountAppeals],
  ['GET', /^\/api\/moderation\/account-appeals\/(?<id>[^/]+)\/attachments\/(?<kind>front|back|evidence)$/, moderationAccountAppealAttachment],
  ['PATCH', /^\/api\/moderation\/account-appeals\/(?<id>[^/]+)$/, decideAccountAppeal],
  ['GET', /^\/api\/moderation\/access$/, moderationAccess],
  ['GET', /^\/api\/moderation\/overview$/, moderationOverview],
  ['POST', /^\/api\/moderation\/sightengine\/live-callback$/, sightengineLiveCallback],
  ['GET', /^\/api\/moderation\/ai\/status$/, moderationAiStatus],
  ['GET', /^\/api\/moderation\/ai\/appeals$/, moderationAiAppeals],
  ['GET', /^\/api\/moderation\/ai\/my-appeals$/, listMyContentAppeals],
  ['GET', /^\/api\/moderation\/ai$/, moderationAiQueue],
  ['GET', /^\/api\/moderation\/ai\/(?<id>[^/]+)\/media$/, moderationAiMedia],
  ['PATCH', /^\/api\/moderation\/ai\/(?<id>[^/]+)$/, reviewAiModerationItem],
  ['POST', /^\/api\/moderation\/ai\/(?<id>[^/]+)\/appeal$/, createAiModerationAppeal],
  ['GET', /^\/api\/moderation\/reports$/, moderationReports],
  ['GET', /^\/api\/moderation\/reports\/(?<id>[^/]+)$/, moderationReportDetail],
  ['POST', /^\/api\/reports$/, createPlatformReport],
  ['PATCH', /^\/api\/moderation\/reports\/(?<id>[^/]+)$/, updatePlatformReport],
  ['GET', /^\/api\/moderation\/users$/, moderationUsers],
  ['GET', /^\/api\/moderation\/audit$/, moderationAudit],
  ['POST', /^\/api\/moderation\/users\/(?<id>[^/]+)\/enforcement$/, enforceUser],
  ['POST', /^\/api\/auth\/sessions$/, createAuthSession],
  ['DELETE', /^\/api\/auth\/sessions\/current$/, revokeCurrentAuthSession],
  ['GET', /^\/api\/settings\/sessions$/, listAuthSessions],
  ['DELETE', /^\/api\/settings\/sessions$/, revokeOtherAuthSessions],
  ['DELETE', /^\/api\/settings\/sessions\/(?<id>[^/]+)$/, revokeAuthSession],
  ['GET', /^\/api\/moderation\/login-activity$/, moderationLoginActivity],
  ['POST', /^\/api\/billing\/stripe-webhook$/, handleStripeWebhook],
  ['GET', /^\/api\/billing\/return$/, checkoutReturn],
  ['GET', /^\/api\/billing\/subscription-return$/, subscriptionReturn],
  ['GET', /^\/api\/billing\/cancel$/, checkoutCancel],
  ['GET', /^\/api\/health$/, health],
  ['GET', /^\/api\/live$/, listLiveSessions],
  ['GET', /^\/api\/live\/settings$/, getLiveSettings],
  ['PATCH', /^\/api\/live\/settings$/, updateLiveSettings],
  ['GET', /^\/api\/live\/history$/, getLiveHistory],
  ['POST', /^\/api\/live$/, createLiveSession],
  ['GET', /^\/api\/live\/(?<id>[^/]+)$/, getLiveSession],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/translation-token$/, liveTranslationToken],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/summary$/, getLiveSummary],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/activities$/, getLiveActivities],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/activities$/, updateLiveActivities],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/end$/, endLiveSession],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/comments$/, listLiveComments],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/comments$/, addLiveComment],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/presence$/, getLivePresence],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/join$/, joinLiveSession],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/leave$/, leaveLiveSession],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/hearts$/, getLiveHeartStats],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/hearts$/, sendLiveHeart],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/gifts$/, sendLiveGift],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/gifts\/leaderboard$/, liveGiftLeaderboard],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/moderation$/, moderateLive],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/invites$/, inviteLiveGuest],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/invites$/, listLiveInvites],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/moderation\/blocked$/, listLiveBlockedUsers],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/moderation\/log$/, listLiveModerationLog],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/invites\/(?<inviteId>[^/]+)$/, respondLiveGuestInvite],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/report$/, reportLive],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/replay$/, getLiveReplay],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/replay$/, saveLiveReplay],
  ['GET', /^\/api\/creator\/insights$/, creatorInsights],
  ['GET', /^\/api\/gifts\/balance$/, giftBalance],
  ['GET', /^\/api\/gifts\/history$/, giftHistory],
  ['POST', /^\/api\/gifts\/send$/, giftSend],
  ['POST', /^\/api\/admin\/verified\/grant$/, adminGrantVerified],
  ['POST', /^\/api\/gifts\/buy-coins$/, giftBuyCoins],
  ['DELETE', /^\/api\/live\/history\/(?<id>[^/]+)$/, deleteLiveHistory],
  ['POST', /^\/api\/music\/recommendations$/, autoMusicRecommendations],
  ['POST', /^\/api\/music\/recommendations\/dismiss$/, autoMusicDismissed],
  ['GET', /^\/api\/music\/trending$/, musicTrending],
  ['GET', /^\/api\/music\/tracks\/search$/, musicTrackSearch],
  ['GET', /^\/api\/music\/tracks\/(?<id>[^/]+)\/waveform$/, musicTrackWaveform],
  ['GET', /^\/api\/music\/artists\/search$/, musicArtistSearch],
  ['GET', /^\/api\/music\/tracks\/(?<id>[^/]+)\/stream$/, musicTrackStream],
  ['HEAD', /^\/api\/music\/tracks\/(?<id>[^/]+)\/stream$/, musicTrackStream],
  ['GET', /^\/api\/instagram\/profile$/, instagramProfile],
  ['POST', /^\/api\/auth\/two-factor$/, verifyLoginTwoFactor],
  ['GET', /^\/api\/settings\/translation$/, getTranslationSettings],
  ['PATCH', /^\/api\/settings\/translation$/, saveTranslationSettings],
  ['POST', /^\/api\/live\/(?<id>[^/]+)\/translations$/, translateLiveText],
  ['GET', /^\/api\/live\/(?<id>[^/]+)\/translations$/, listLiveTranslations],
  ['GET', /^\/api\/settings$/, getSettings],
  ['PATCH', /^\/api\/settings\/account$/, saveAccountDetails],
  ['POST', /^\/api\/verify\/phone\/send$/, sendPhoneCode],
  ['POST', /^\/api\/verify\/phone\/check$/, checkPhoneCode],
  ['POST', /^\/api\/verify\/email\/send$/, sendEmailCode],
  ['POST', /^\/api\/verify\/email\/check$/, checkEmailCode],
  ['POST', /^\/api\/settings\/two-factor\/setup$/, setupTwoFactor],
  ['POST', /^\/api\/settings\/two-factor\/backup-codes$/, regenerateBackupCodes],
  ['GET', /^\/api\/settings\/two-factor\/devices$/, listTwoFactorDevices],
  ['DELETE', /^\/api\/settings\/two-factor\/devices\/(?<id>[^/]+)$/, removeTwoFactorDevice],
  ['GET', /^\/api\/settings\/two-factor$/, getTwoFactorState],
  ['POST', /^\/api\/settings\/two-factor$/, enableTwoFactor],
  ['DELETE', /^\/api\/settings\/two-factor$/, disableTwoFactor],
  ['PATCH', /^\/api\/settings\/(?<key>[^/]+)$/, saveSetting],
  ['GET', /^\/api\/auth\/username-available$/, usernameAvailability],
  ['POST', /^\/api\/auth\/register$/, register],
  ['POST', /^\/api\/auth\/link$/, linkAccount],
  ['GET', /^\/api\/me$/, me],
  ['GET', /^\/api\/me\/posts$/, getMyPosts],
  ['DELETE', /^\/api\/me\/posts$/, deleteMyPosts],
  ['PATCH', /^\/api\/me$/, updateMe],
  ['POST', /^\/api\/me\/avatar$/, setAvatar],
  ['POST', /^\/api\/me\/push-token$/, savePushToken],
  ['GET', /^\/api\/users\/(?<username>[^/]+)$/, getUser],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/posts$/, getUserPosts],
  ['POST', /^\/api\/users\/(?<id>[^/]+)\/follow$/, setFollow],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/followers$/, (r, e, p) => followListRows(r, e, p, 'followers')],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/following\/categories$/, followingCategories],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/following$/, (r, e, p) => followListRows(r, e, p, 'following')],
  ['DELETE', /^\/api\/followers\/(?<username>[^/]+)\/remove$/, removeFollowerByUsername],
  ['POST', /^\/api\/follow\/(?<username>[^/]+)\/request$/, requestFollowByUsername],
  ['POST', /^\/api\/follow\/accept$/, acceptFollowByBody],
  ['POST', /^\/api\/follow\/(?<username>[^/]+)$/, followByUsername],
  ['DELETE', /^\/api\/follow\/(?<username>[^/]+)$/, unfollowByUsername],
  ['DELETE', /^\/api\/follow\/request\/(?<username>[^/]+)\/cancel$/, cancelFollowRequest],
  ['DELETE', /^\/api\/follow\/request\/(?<username>[^/]+)$/, deleteFollowRequest],
  ['POST', /^\/api\/follow\/request\/(?<username>[^/]+)\/accept$/, (r, e, p) => respondFollowRequest(r, e, p, true)],
  ['POST', /^\/api\/follow\/request\/(?<username>[^/]+)\/decline$/, (r, e, p) => respondFollowRequest(r, e, p, false)],
  ['GET', /^\/api\/follow\/requests$/, listFollowRequests],
  ['GET', /^\/api\/follow\/requests\/sent$/, listSentFollowRequests],
  ['GET', /^\/api\/notifications\/follow-requests$/, listFollowRequests],
  ['GET', /^\/api\/home$/, home],
  ['GET', /^\/api\/feed\/following$/, followingFeed],
  ['POST', /^\/api\/feed\/following$/, followingFeed],
  ['POST', /^\/api\/feed\/seen$/, markFeedSeen],
  ['GET', /^\/api\/hashtags\/suggestions$/, hashtagSuggestions],
  ['GET', /^\/api\/hashtags\/followed$/, followedHashtags],
  ['GET', /^\/api\/hashtags\/(?<tag>[^/]+)$/, hashtagFeed],
  ['POST', /^\/api\/hashtags\/(?<tag>[^/]+)\/follow$/, followHashtag],
  ['DELETE', /^\/api\/hashtags\/(?<tag>[^/]+)\/follow$/, followHashtag],
  ['POST', /^\/api\/hashtags\/(?<tag>[^/]+)\/mute$/, muteHashtag],
  ['DELETE', /^\/api\/hashtags\/(?<tag>[^/]+)\/mute$/, muteHashtag],
  ['GET', /^\/api\/saved$/, listSavedPosts],
  ['GET', /^\/api\/posts\/counts$/, postCounts],
  ['GET', /^\/api\/posts\/(?<id>[^/]+)$/, getPost],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/like$/, likePost],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/seen$/, markPostSeen],
  ['GET', /^\/api\/posts\/(?<id>[^/]+)\/comments\/hidden$/, listHiddenComments],
  ['GET', /^\/api\/reels\/(?<id>[^/]+)\/comments\/hidden$/, listHiddenComments],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/comments\/off$/, setPostCommentsOff],
  ['PATCH', /^\/api\/posts\/(?<id>[^/]+)\/comment-filters$/, savePostCommentFilters],
  ['POST', /^\/api\/comments\/(?<id>[^/]+)\/report$/, reportCommentEndpoint],
  ['POST', /^\/api\/comments\/(?<id>[^/]+)\/restore$/, restoreComment],
  ['GET', /^\/api\/account\/comment-restriction$/, myCommentRestriction],
  ['POST', /^\/api\/account\/comment-appeals$/, submitCommentRestrictionAppeal],
  ['GET', /^\/api\/moderation\/comments$/, moderationComments],
  ['PATCH', /^\/api\/moderation\/comments\/(?<id>[^/]+)$/, moderationCommentAction],
  ['GET', /^\/api\/moderation\/comment-appeals$/, moderationCommentAppeals],
  ['PATCH', /^\/api\/moderation\/comment-appeals\/(?<id>[^/]+)$/, decideCommentAppeal],
  ['GET', /^\/api\/moderation\/users\/(?<id>[^/]+)\/comment-history$/, moderationUserCommentHistory],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/repost$/, repostPost],
  ['DELETE', /^\/api\/posts\/(?<id>[^/]+)\/repost$/, unrepostPost],
  ['GET', /^\/api\/posts\/(?<id>[^/]+)\/reposts$/, listPostReposters],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/reposts$/, listUserReposts],
  ['POST', /^\/api\/comments\/(?<id>[^/]+)\/like$/, likeComment],
  ['DELETE', /^\/api\/comments\/(?<id>[^/]+)\/like$/, likeComment],
  ['POST', /^\/api\/comments\/(?<id>[^/]+)\/pin$/, pinComment],
  ['DELETE', /^\/api\/comments\/(?<id>[^/]+)\/pin$/, pinComment],
  ['DELETE', /^\/api\/comments\/(?<id>[^/]+)$/, deleteComment],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/save$/, savePost],
  ['GET', /^\/api\/posts\/(?<id>[^/]+)\/comments$/, listComments],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/comments$/, addComment],
  ['GET', /^\/api\/scheduled-posts$/, listScheduledPosts],
  ['PATCH', /^\/api\/scheduled-posts\/(?<id>[^/]+)$/, rescheduleScheduledPost],
  ['DELETE', /^\/api\/scheduled-posts\/(?<id>[^/]+)$/, cancelScheduledPost],
  ['GET', /^\/api\/playlists$/, listPlaylists],
  ['POST', /^\/api\/playlists$/, createPlaylist],
  ['GET', /^\/api\/playlists\/(?<id>[^/]+)$/, getPlaylist],
  ['PATCH', /^\/api\/playlists\/(?<id>[^/]+)$/, updatePlaylist],
  ['DELETE', /^\/api\/playlists\/(?<id>[^/]+)$/, deletePlaylist],
  ['POST', /^\/api\/playlists\/(?<id>[^/]+)\/items$/, addPlaylistItem],
  ['DELETE', /^\/api\/playlists\/(?<id>[^/]+)\/items\/(?<postId>[^/]+)$/, removePlaylistItem],
  ['POST', /^\/api\/posts$/, createPost],
  ['DELETE', /^\/api\/posts\/(?<id>[^/]+)$/, deletePost],
  ['PATCH', /^\/api\/posts\/(?<id>[^/]+)$/, updatePost],
  ['PATCH', /^\/api\/posts\/(?<id>[^/]+)\/privacy$/, updatePostPrivacy],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/pin$/, setPostPinned],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/reuse$/, reusePost],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/mutual$/, mutualFriends],

  ['GET', /^\/api\/tag-settings$/, tagSettings],
  ['PUT', /^\/api\/tag-settings$/, tagSettings],
  ['GET', /^\/api\/tags\/eligibility\/(?<username>[^/]+)$/, checkTagPermission],
  ['GET', /^\/api\/tags\/pending$/, myPendingTags],
  ['POST', /^\/api\/tags\/decisions$/, decidePendingTags],
  ['GET', /^\/api\/posts\/(?<id>[^/]+)\/tags$/, listPostTags],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/tags$/, addPostTag],
  ['DELETE', /^\/api\/posts\/(?<id>[^/]+)\/tags\/(?<tagId>[^/]+)$/, removePostTag],
  ['GET', /^\/api\/profile\/(?<username>[^/]+)\/tagged$/, taggedPosts],
  ['POST', /^\/api\/tags\/(?<id>[^/]+)\/approve$/, approvePostTag],
  ['POST', /^\/api\/tags\/(?<id>[^/]+)\/remove-me$/, removeMeFromTag],
  ['GET', /^\/api\/blocked$/, blockedList],
  ['POST', /^\/api\/block\/(?<username>[^/]+)$/, blockUser],
  ['DELETE', /^\/api\/block\/(?<username>[^/]+)$/, unblockUser],
  ['GET', /^\/api\/users\/(?<username>[^/]+)\/block-flags$/, blockFlags],
  ['GET', /^\/api\/muted$/, mutedList],
  ['POST', /^\/api\/mute\/(?<username>[^/]+)$/, muteUser],
  ['PATCH', /^\/api\/mute\/(?<username>[^/]+)$/, patchMute],
  ['DELETE', /^\/api\/mute\/(?<username>[^/]+)$/, unmuteUser],
  ['GET', /^\/api\/moderation\/verified$/, listVerifiedRequests],
  ['PATCH', /^\/api\/moderation\/verified\/(?<id>[^/]+)$/, moderateVerifiedRequest],
  ['GET', /^\/api\/verified\/status$/, verifiedStatus],
  ['POST', /^\/api\/verified\/request$/, verifiedRequest],
  ['POST', /^\/api\/verified\/subscribe$/, verifiedSubscribe],
  ['POST', /^\/api\/verified\/cancel$/, verifiedCancel],
  ['POST', /^\/api\/verified\/payment$/, verifiedPayment],
  ['POST', /^\/api\/verified\/appeal$/, verifiedAppeal],
  ['GET', /^\/api\/favorites$/, listFavorites],
  ['POST', /^\/api\/favorites\/(?<username>[^/]+)$/, (r, e, p) => setFavoriteAccount(r, e, p, true)],
  ['DELETE', /^\/api\/favorites\/(?<username>[^/]+)$/, (r, e, p) => setFavoriteAccount(r, e, p, false)],
  ['GET', /^\/api\/suggested$/, suggestedPeople],
  ['GET', /^\/api\/suggested\/feed$/, suggestedFeed],
  ['POST', /^\/api\/suggested\/(?<username>[^/]+)\/dismiss$/, dismissSuggestion],
  ['POST', /^\/api\/suggested\/(?<username>[^/]+)\/undo-dismiss$/, undoDismissSuggestion],
  ['GET', /^\/api\/discover\/locations\/(?<id>[^/]+)$/, discoverLocation],
  ['GET', /^\/api\/discover\/explore$/, discoverExplore],
  ['GET', /^\/api\/discover\/search$/, discoverSearch],
  ['GET', /^\/api\/discover\/hashtags\/(?<tag>[^/]+)$/, discoverHashtag],
  ['GET', /^\/api\/explore$/, explore],
  ['POST', /^\/api\/ranking\/signal$/, rankingSignal],
  ['GET', /^\/api\/ranking\/interests$/, rankingInterests],
  ['POST', /^\/api\/ranking\/reset$/, rankingReset],
  ['DELETE', /^\/api\/ranking\/interests\/(?<topic>[^/]+)$/, rankingRemoveTopic],
  ['GET', /^\/api\/ranking\/explain\/(?<id>[^/]+)$/, rankingExplain],
  ['GET', /^\/api\/ranking\/onboarding$/, onboardingState],
  ['POST', /^\/api\/ranking\/onboarding$/, saveOnboardingState],
  ['POST', /^\/api\/ranking\/locale$/, rankingLocale],
  ['GET', /^\/api\/search$/, search],
  ['GET', /^\/api\/search\/suggestions$/, suggestions],
  ['GET', /^\/api\/stories\/privacy-capabilities$/, async (_request, env) => {
    let photoPosition = false;
    try {
      await one(env, 'SELECT photo_x, photo_y FROM stories LIMIT 1');
      photoPosition = true;
    } catch { /* Older databases cannot preserve photo positioning. */ }
    return json({ visibility_enforced: true, photo_position: photoPosition });
  }],
  ['GET', /^\/api\/stories\/mention-eligibility\/(?<username>[^/]+)$/, checkStoryMention],
  ['GET', /^\/api\/stories\/id\/(?<id>[^/]+)$/, storyById],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/reshare$/, reshareStory],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/archive-reshare$/, reshareArchivedStory],
  ['POST', /^\/api\/stories\/privacy\/(?<list>close-friends|hidden)\/(?<username>[^/]+)$/, (r, e, p) => setStoryAudienceMember(r, e, p, true)],
  ['DELETE', /^\/api\/stories\/privacy\/(?<list>close-friends|hidden)\/(?<username>[^/]+)$/, (r, e, p) => setStoryAudienceMember(r, e, p, false)],
  ['GET', /^\/api\/stories$/, listStories],
  ['POST', /^\/api\/stories$/, createStory],
  ['DELETE', /^\/api\/stories\/(?<id>[^/]+)$/, deleteStory],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/poster$/, setStoryPoster],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/seen$/, markStorySeen],
  ['GET', /^\/api\/stories\/feed$/, storyFeed],
  ['GET', /^\/api\/stories\/(?<id>[^/]+)\/viewers$/, storyViewers],
  ['GET', /^\/api\/stories\/(?<id>[^/]+)\/likes$/, storyLikes],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/view$/, markStorySeen],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/react$/, reactStory],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/like$/, reactStory],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/reply$/, storyReply],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/poll\/vote$/, storyPollVote],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/quiz$/, storyQuiz],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/question$/, storyQuestionAnswer],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/question\/answer$/, storyQuestionAnswer],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/slider$/, storySlider],
  ['POST', /^\/api\/stories\/(?<id>[^/]+)\/sticker$/, (r, e) => json({ ok: true })],
  ['GET', /^\/api\/me\/story-archive$/, listStoryArchive],
  ['DELETE', /^\/api\/me\/story-archive$/, deleteStoryArchive],
  ['GET', /^\/api\/archive$/, listRequestedStoryArchive],
  ['POST', /^\/api\/highlights$/, createHighlight],
  ['GET', /^\/api\/highlights\/(?<userId>[^/]+)$/, listHighlights],
  ['GET', /^\/api\/highlights\/(?<userId>[^/]+)\/(?<id>[^/]+)$/, getHighlight],
  ['PATCH', /^\/api\/highlights\/(?<id>[^/]+)$/, updateHighlight],
  ['DELETE', /^\/api\/highlights\/(?<id>[^/]+)$/, deleteHighlight],
  ['GET', /^\/api\/stories\/(?<username>[^/]+)$/, storiesByUser],
  ['GET', /^\/api\/notifications$/, notifications],
  ['GET', /^\/api\/audio\/(?<id>[^/]+)\/reels$/, listAudioReels],
  ['POST', /^\/api\/audio\/(?<id>[^/]+)\/save$/, saveAudio],
  ['DELETE', /^\/api\/audio\/(?<id>[^/]+)\/save$/, saveAudio],
  ['POST', /^\/api\/audio\/(?<id>[^/]+)\/report$/, reportAudio],
  ['GET', /^\/api\/audio\/(?<id>[^/]+)$/, getAudio],
  ['GET', /^\/api\/audio\/(?<id>[^/]+)\/editor-templates$/, listAudioEditorTemplates],
  ['GET', /^\/api\/reels\/audio\/(?<id>[\w-]+)$/, getPostAudio],
  ['PATCH', /^\/api\/reels\/audio\/(?<id>audio-original-[\w-]+)$/, renameOriginalAudio],
  ['GET', /^\/api\/reels\/audio\/(?<id>audio-original-[\w-]+)\/stream$/, streamOriginalAudio],
  ['HEAD', /^\/api\/reels\/audio\/(?<id>audio-original-[\w-]+)\/stream$/, streamOriginalAudio],
  ['GET', /^\/api\/reels$/, listReels],
  ['GET', /^\/api\/reels\/(?<id>[^/]+)\/comments$/, listComments],
  ['POST', /^\/api\/reels\/(?<id>[^/]+)\/comments$/, addComment],
  ['POST', /^\/api\/reels\/(?<id>[^/]+)\/like$/, likePost],
  ['DELETE', /^\/api\/reels\/(?<id>[^/]+)\/like$/, likePost],
  ['POST', /^\/api\/reels\/(?<id>[^/]+)\/repost$/, repostPost],
  ['DELETE', /^\/api\/reels\/(?<id>[^/]+)\/repost$/, unrepostPost],
  ['GET', /^\/api\/reels\/(?<id>[^/]+)\/reposts$/, listPostReposters],
  ['POST', /^\/api\/reels\/(?<id>[^/]+)\/save$/, savePost],
  ['DELETE', /^\/api\/reels\/(?<id>[^/]+)\/save$/, savePost],
  ['POST', /^\/api\/reels\/(?<id>[^/]+)\/report$/, reportReel],
  ['DELETE', /^\/api\/reels\/(?<id>[^/]+)$/, deleteReel],
  ['POST', /^\/api\/notifications\/read$/, markNotificationsRead],
  ['PATCH', /^\/api\/notifications\/read-all$/, markNotificationsRead],
  ['PATCH', /^\/api\/notifications\/(?<id>[^/]+)\/read$/, markOneNotificationRead],
  ['DELETE', /^\/api\/notifications\/(?<id>[^/]+)$/, deleteNotification],
  ['GET', /^\/api\/threads$/, listThreads],
  ['POST', /^\/api\/threads$/, createThread],
  ['GET', /^\/api\/threads\/privacy-capabilities$/, () => json({ photo_blocks_enforced: true })],
  ['GET', /^\/api\/threads\/(?<id>[^/]+)\/messages$/, threadMessages],
  ['DELETE', /^\/api\/threads\/(?<id>[^/]+)\/messages\/(?<messageId>[^/]+)$/, deleteThreadMessage],
  ['DELETE', /^\/api\/threads\/(?<id>[^/]+)\/messages$/, clearThreadMessages],
  ['DELETE', /^\/api\/threads\/(?<id>[^/]+)$/, deleteThread],
  ['GET', /^\/api\/threads\/(?<id>[^/]+)\/typing$/, threadTyping],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/read$/, markThreadRead],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/messages$/, sendMessage],
  ['GET', /^\/api\/threads\/organized$/, organizedThreads],
  ['GET', /^\/api\/threads\/(?<id>[^/]+)\/prefs$/, getThreadPrefs],
  ['PATCH', /^\/api\/threads\/(?<id>[^/]+)\/prefs$/, updateThreadPrefs],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/theme$/, updateThreadPrefs],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/wallpaper$/, updateThreadPrefs],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/emoji$/, updateThreadPrefs],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/archive$/, (r, e, p) => threadFlag(r, e, p, 'archived', true)],
  ['DELETE', /^\/api\/threads\/(?<id>[^/]+)\/archive$/, (r, e, p) => threadFlag(r, e, p, 'archived', false)],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/pin$/, (r, e, p) => threadFlag(r, e, p, 'pinned', true)],
  ['DELETE', /^\/api\/threads\/(?<id>[^/]+)\/pin$/, (r, e, p) => threadFlag(r, e, p, 'pinned', false)],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/mute$/, (r, e, p) => threadFlag(r, e, p, 'muted', true)],
  ['DELETE', /^\/api\/threads\/(?<id>[^/]+)\/mute$/, (r, e, p) => threadFlag(r, e, p, 'muted', false)],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/polls$/, createThreadPoll],
  ['GET', /^\/api\/threads\/(?<id>[^/]+)\/polls$/, listThreadPolls],
  ['POST', /^\/api\/polls\/(?<id>[^/]+)\/vote$/, voteThreadPoll],
  ['POST', /^\/api\/polls\/(?<id>[^/]+)\/close$/, closeThreadPoll],
  ['POST', /^\/api\/threads\/(?<id>[^/]+)\/voice$/, sendVoiceMessage],
  ['GET', /^\/api\/voice\/history$/, voiceHistory],
  ['POST', /^\/api\/voice\/(?<id>[^/]+)\/transcribe$/, transcribeVoiceMessage],
  ['DELETE', /^\/api\/voice\/(?<id>[^/]+)$/, deleteVoiceMessage],
  ['GET', /^\/api\/calls\/history$/, callHistory],
  ['GET', /^\/api\/calls\/incoming$/, incomingCalls],
  ['POST', /^\/api\/calls\/(?<id>[^/]+)\/signals$/, postCallSignal],
  ['GET', /^\/api\/calls\/(?<id>[^/]+)\/signals$/, getCallSignals],
  ['POST', /^\/api\/calls\/(?<id>[^/]+)\/signals\/ack$/, ackCallSignals],
  ['POST', /^\/api\/calls\/start$/, startCall],
  ['POST', /^\/api\/calls\/(?<id>[^/]+)\/accept$/, (r, e, p) => patchCall(r, e, p, 'connected')],
  ['POST', /^\/api\/calls\/(?<id>[^/]+)\/decline$/, (r, e, p) => patchCall(r, e, p, 'declined')],
  ['POST', /^\/api\/calls\/(?<id>[^/]+)\/missed$/, (r, e, p) => patchCall(r, e, p, 'missed')],
  ['POST', /^\/api\/calls\/(?<id>[^/]+)\/end$/, (r, e, p) => patchCall(r, e, p, 'ended')],
  ['GET', /^\/api\/locations\/search$/, searchLocations],
  ['GET', /^\/api\/locations\/nearby$/, nearbyLocations],
  ['GET', /^\/api\/locations\/(?<id>[^/]+)\/saved$/, savedPlace],
  ['POST', /^\/api\/locations\/(?<id>[^/]+)\/saved$/, savedPlace],
  ['DELETE', /^\/api\/locations\/(?<id>[^/]+)\/saved$/, savedPlace],
  ['GET', /^\/api\/locations\/(?<id>[^/]+)\/follow$/, followedPlace],
  ['POST', /^\/api\/locations\/(?<id>[^/]+)\/follow$/, followedPlace],
  ['DELETE', /^\/api\/locations\/(?<id>[^/]+)\/follow$/, followedPlace],
  ['GET', /^\/api\/locations\/(?<id>[^/]+)\/posts$/, locationPosts],
  ['GET', /^\/api\/locations\/(?<id>[^/]+)$/, getLocation],
  ['POST', /^\/api\/locations$/, createLocation],
  ['POST', /^\/api\/posts\/(?<id>[^/]+)\/location$/, attachPostLocation],
  ['GET', /^\/api\/notes$/, listNotes],
  ['POST', /^\/api\/notes$/, createNote],
  ['DELETE', /^\/api\/notes\/(?<id>[^/]+)$/, deleteNote],
  ['POST', /^\/api\/notes\/(?<id>[^/]+)\/reply$/, replyToNote],
  ['GET', /^\/api\/notes\/(?<username>[^/]+)$/, noteForUser],
  ['GET', /^\/api\/subscriptions$/, listSubscriptions],
  ['POST', /^\/api\/subscriptions\/(?<username>[^/]+)$/, subscribeCreator],
  ['DELETE', /^\/api\/subscriptions\/(?<username>[^/]+)$/, unsubscribeCreator],
  ['GET', /^\/api\/account\/center$/, accountCenter],
  ['GET', /^\/api\/message-requests$/, listMessageRequests],
  ['POST', /^\/api\/message-requests\/(?<id>[^/]+)\/accept$/, (r, e, p) => decideMessageRequest(r, e, p, 'accepted')],
  ['POST', /^\/api\/message-requests\/(?<id>[^/]+)\/decline$/, (r, e, p) => decideMessageRequest(r, e, p, 'declined')],
  ['GET', /^\/api\/stickers\/packs$/, listStickerPacks],
  ['POST', /^\/api\/stickers\/packs$/, createStickerPack],
  ['GET', /^\/api\/stickers\/installed$/, installedStickerPacks],
  ['GET', /^\/api\/stickers\/search$/, searchStickers],
  ['GET', /^\/api\/stickers\/packs\/(?<id>[^/]+)$/, getStickerPack],
  ['POST', /^\/api\/stickers\/packs\/(?<id>[^/]+)\/install$/, (r, e, p) => installStickerPack(r, e, p, true)],
  ['DELETE', /^\/api\/stickers\/packs\/(?<id>[^/]+)\/install$/, (r, e, p) => installStickerPack(r, e, p, false)],
  ['POST', /^\/api\/uploads$/, upload],
  ['GET', /^\/media\/(?<key>.+)$/, serveMedia],
  ['HEAD', /^\/media\/(?<key>.+)$/, serveMedia],
];

/**
 * Delete a Firebase Authentication identity after the 30-day recovery window.
 * FIREBASE_SERVICE_ACCOUNT_JSON is a Worker secret containing the Firebase
 * project's service-account JSON (never commit this value to the repository).
 */
function base64UrlJson(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replaceAll('+', '-').replaceAll('/', '_');
}

async function firebaseAdminAccessToken(serviceAccount) {
  const pem = String(serviceAccount.private_key ?? '').split('\\n').join('\n');
  const body = pem.replace('-----BEGIN PRIVATE KEY-----', '').replace('-----END PRIVATE KEY-----', '').split(/\s+/).join('');
  const binary = atob(body);
  const keyBytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    'pkcs8', keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false, ['sign']
  );
  const issuedAt = Math.floor(Date.now() / 1000);
  const unsigned = base64UrlJson({ alg: 'RS256', typ: 'JWT' }) + '.' +
    base64UrlJson({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/identitytoolkit',
      aud: 'https://oauth2.googleapis.com/token',
      iat: issuedAt,
      exp: issuedAt + 3600,
    });
  const signature = new Uint8Array(await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)
  ));
  let binarySignature = '';
  for (const byte of signature) binarySignature += String.fromCharCode(byte);
  const assertion = unsigned + '.' + btoa(binarySignature)
    .replace(/=/g, '').replaceAll('+', '-').replaceAll('/', '_');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) throw new Error('Firebase service-account token exchange failed');
  const result = await response.json();
  if (!result.access_token) throw new Error('Firebase service-account token missing');
  return result.access_token;
}

async function deleteFirebaseIdentity(env, firebaseUid) {
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(String(env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''));
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing or invalid');
  }
  if (!serviceAccount?.client_email || !serviceAccount?.private_key || !serviceAccount?.project_id) {
    throw new Error('Firebase service-account JSON is missing required fields');
  }
  if (env.FIREBASE_PROJECT_ID && serviceAccount.project_id !== env.FIREBASE_PROJECT_ID) {
    throw new Error('Firebase service-account project does not match FIREBASE_PROJECT_ID');
  }
  const accessToken = await firebaseAdminAccessToken(serviceAccount);
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(serviceAccount.project_id)}/accounts:delete`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ localId: firebaseUid }),
    }
  );
  if (response.ok) return;
  const detail = await response.text().catch(() => '');
  // A retry after Firebase succeeded but D1/R2 cleanup failed is idempotent.
  if (response.status === 400 && /USER_NOT_FOUND|user not found/i.test(detail)) return;
  throw new Error(`Firebase identity deletion failed (HTTP ${response.status})`);
}

async function purgeExpiredAccountRequests(env) {
  const cutoff = new Date(Date.now() - DELETION_WINDOW_DAYS * DAY_MS).toISOString();
  const due = await all(env,
    `SELECT id, COALESCE(firebase_uid, id) AS firebase_uid
       FROM users
      WHERE deletion_requested_at IS NOT NULL
        AND deletion_requested_at <= ?
      ORDER BY deletion_requested_at ASC
      LIMIT 25`,
    cutoff
  );
  for (const account of due) {
    try {
      // Remove the login identity first; D1/R2 cleanup is retried safely if
      // any later storage operation fails.
      await deleteFirebaseIdentity(env, account.firebase_uid);
      await purgeAccount(env, account.id);
    } catch (error) {
      console.error('scheduled account deletion failed', {
        userId: account.id,
        error: String(error?.message ?? error).slice(0, 240),
      });
    }
  }
}

export default {
  async scheduled(_event, env) {
    await ensureSchema(env);
    // Finish account deletions only after the full 30-day recovery window.
    // Per-account failures are logged and retried on the next five-minute tick.
    await purgeExpiredAccountRequests(env);
    // Clean pre-2026 AI highlights once per tick before the jobs that may sync.
    await purgePreCutoffAiHighlights(env).catch(() => {});
    const results = await Promise.allSettled([
      archiveExpiredStories(env),
      pruneExpiredStories(env),
      pruneOrphanAiHighlightCovers(env),
      publishDueScheduledPosts(env),
      pruneAutoMusic(env.DB),
      publishDueAiCharacterPosts(env),
      runAiCharacterSocialActivity(env, undefined, ADMIN_EMAIL),
      syncConnectedAiCharacters(env, undefined, HttpError),
      refreshAiCharacterStories(env),
      syncDueAiCharacterHighlights(env),
      backfillReelIntelligence(env, 2),
    ]);
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  },
  async fetch(request, env, ctx) {
    // Push delivery uses this to finish after the response is sent.
    requestContexts.set(request, ctx);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    try {
      const url = new URL(request.url);
      const websiteHost = url.hostname === 'esogram.com' || url.hostname === 'www.esogram.com';
      const backendPath = url.pathname === '/api' || url.pathname.startsWith('/api/') ||
        url.pathname === '/media' || url.pathname.startsWith('/media/');
      // Serve public pages only from the canonical HTTPS apex host.
      // Keep API/media routes on either hostname untouched for older clients.
      if (websiteHost && !backendPath &&
          (request.method === 'GET' || request.method === 'HEAD') &&
          (url.protocol !== 'https:' || url.hostname !== 'esogram.com')) {
        const canonicalUrl = new URL(request.url);
        canonicalUrl.protocol = 'https:';
        canonicalUrl.hostname = 'esogram.com';
        canonicalUrl.port = '';
        return Response.redirect(canonicalUrl.toString(), 301);
      }
      if (websiteHost && !backendPath && (request.method === 'GET' || request.method === 'HEAD') && env.ASSETS) {
        return await env.ASSETS.fetch(request);
      }
      // Older installed clients posted outside /api. Normalize before session,
      // enforcement and two-factor checks, not just at handler dispatch.
      if (request.method === 'POST' && ['/report/problem', '/api/report/problem'].includes(url.pathname)) {
        url.pathname = '/api/settings/report';
      }
      // Probe D1 on every health request, without replaying migrations on
      // every cold isolate. New databases and migration diagnostics still
      // go through the full initialization path.
      if (request.method === 'GET' && url.pathname === '/api/health' &&
          !url.searchParams.has('migration') && !request.headers.has('authorization')) {
        const tables = await one(env, `SELECT COUNT(*) AS present FROM sqlite_master
          WHERE type='table' AND name IN ('support_reports','support_email_notifications','resend_webhook_events')`);
        if (tables?.present === 3) return health(request, env);
      }
      await ensureSchema(env);
      const recoveryRoute =
        (request.method === 'GET' && url.pathname === '/api/account/status') ||
        (request.method === 'POST' && url.pathname === '/api/account/appeals');
      const sessionBootstrap = request.method === 'POST' && url.pathname === '/api/auth/sessions';
      if (url.pathname.startsWith('/api/') && !recoveryRoute) {
        const claims = await requestClaims(request, env);
        if (claims && !sessionBootstrap) {
          // Older installed clients do not send the session header. Keep them
          // working during the app-update transition; every current client
          // registers a D1 session and is strictly checked whenever it sends one.
          const sessionToken = request.headers.get('x-esogram-session') ?? '';
          if (sessionToken) {
            const sessionHash = await hashSessionToken(sessionToken);
            const activeSession = await one(env, "SELECT id FROM auth_sessions WHERE user_id=? AND token_hash=? AND revoked_at IS NULL AND datetime(last_active_at)>datetime('now','-90 days')", claims.sub, sessionHash);
            if (!activeSession) throw new HttpError(401, 'session_revoked', 'This device session has been signed out. Sign in again.');
            await run(env, 'UPDATE auth_sessions SET last_active_at=? WHERE id=?', now(), activeSession.id);
          }
          const user = await userForClaims(claims, env);
          if (user) {
            const restriction = await activeAccountEnforcement(env, user.id);
            if (restriction) throw new HttpError(403, 'account_disabled', 'This Esogram account is disabled');
            const isSessionLogout = request.method === 'DELETE' && url.pathname === '/api/auth/sessions/current';
            if (!isSessionLogout) await enforceTwoFactor(request, env, claims, user);
          }
        }
      }
      if (request.method === 'GET' && url.pathname === '/api/home') {
        const snapshot = await homeFromSnapshot(request, env, url);
        if (snapshot) return snapshot;
      }
      for (const [method, pattern, handler] of ROUTES) {
        if (method !== request.method) continue;
        const match = pattern.exec(url.pathname);
        if (!match) continue;
        const response = await handler(request, env, match.groups ?? {});
        if (request.method !== 'GET' && response.ok && HOME_INVALIDATING_PATH.test(url.pathname)) {
          await clearHomeSnapshots(env);
        }
        return response;
      }
      return json({ error: { code: 'not_found', message: 'No such endpoint' } }, 404);
    } catch (res) {
      return error(res);
    }
  },
};

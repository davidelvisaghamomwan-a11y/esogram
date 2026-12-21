// One verified platform owner, never a name or caller-supplied user ID.
export const AI_ADMIN_FOLLOW_SCHEMA = `CREATE TABLE IF NOT EXISTS ai_admin_follow_owner (
  id INTEGER PRIMARY KEY CHECK(id=1), user_id TEXT NOT NULL
)`;

const adminJoin = `FROM ai_admin_follow_owner cfg JOIN users admin ON admin.id=cfg.user_id
  WHERE cfg.id=1 AND COALESCE(admin.is_ai,0)=0 AND admin.deactivated_at IS NULL
    AND admin.deletion_requested_at IS NULL`;

const blockedPair = `EXISTS (SELECT 1 FROM user_blocks b
  WHERE (b.blocker_id=admin.id AND b.blocked_id=c.id) OR (b.blocker_id=c.id AND b.blocked_id=admin.id))`;

const prepare = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);

export async function getAiFollowAdmin(env, adminEmail) {
  if (!adminEmail) return null;
  // An account that already verified this address may be bound before its
  // first visit to Studio. The authenticated Admin path also records the ID.
  await prepare(env, `INSERT OR IGNORE INTO ai_admin_follow_owner (id,user_id)
    SELECT 1,id FROM users WHERE COALESCE(is_ai,0)=0 AND firebase_uid IS NOT NULL
      AND lower(email)=? AND lower(verified_email)=? AND email_verified=1
      AND deactivated_at IS NULL AND deletion_requested_at IS NULL`, adminEmail, adminEmail).run();
  return prepare(env, `SELECT admin.id,admin.username ${adminJoin}`).first();
}

export async function bindAiFollowAdmin(env, ownerId, timestamp) {
  const result = await prepare(env, `INSERT INTO ai_admin_follow_owner (id,user_id)
    SELECT 1,id FROM users WHERE id=? AND COALESCE(is_ai,0)=0
    ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id WHERE user_id<>excluded.user_id`, ownerId).run();
  if (Number(result.meta?.changes ?? 0)) await repairAiAdminFollows(env, timestamp);
}

export function adminFollowStatements(env, timestamp, characterId = null) {
  // Restoring missing mirrors also makes older paused characters appear in
  // the Admin followers list. A valid Admin block takes precedence.
  return [
    prepare(env, `INSERT OR IGNORE INTO users (id,username,display_name,bio,avatar_key,is_ai,role,created_at)
      SELECT c.id,c.handle,c.name,c.bio,c.avatar_key,1,'user',c.created_at FROM ai_characters c
      WHERE (? IS NULL OR c.id=?) AND EXISTS(SELECT 1 ${adminJoin})`, characterId, characterId),
    prepare(env, `DELETE FROM follows WHERE following_id=(SELECT admin.id ${adminJoin})
      AND follower_id IN (SELECT c.id FROM ai_characters c CROSS JOIN users admin
        WHERE admin.id=follows.following_id AND (? IS NULL OR c.id=?) AND ${blockedPair})`, characterId, characterId),
    prepare(env, `INSERT OR IGNORE INTO follows (follower_id,following_id,created_at)
      SELECT c.id,admin.id,? FROM ai_characters c JOIN users ai ON ai.id=c.id AND ai.is_ai=1
      CROSS JOIN ai_admin_follow_owner cfg JOIN users admin ON admin.id=cfg.user_id
      WHERE cfg.id=1 AND COALESCE(admin.is_ai,0)=0 AND admin.deactivated_at IS NULL AND admin.deletion_requested_at IS NULL
        AND (? IS NULL OR c.id=?) AND NOT ${blockedPair}`, timestamp, characterId, characterId),
  ];
}

export async function repairAiAdminFollows(env, timestamp, characterId = null) {
  const results = await env.DB.batch(adminFollowStatements(env, timestamp, characterId));
  return Number(results[2]?.meta?.changes ?? 0);
}

export async function aiAdminFollowStatus(env, adminEmail) {
  const admin = await getAiFollowAdmin(env, adminEmail);
  if (!admin) return { admin: null, total: 0, following: 0, missing: [] };
  const { results = [] } = await prepare(env, `SELECT c.id,c.handle,c.name,
    EXISTS (SELECT 1 FROM follows f WHERE f.follower_id=c.id AND f.following_id=admin.id) AS follows_admin,
    ${blockedPair} AS blocked
    FROM ai_characters c CROSS JOIN users admin WHERE admin.id=? ORDER BY lower(c.name),c.id`, admin.id).all();
  const missing = results.filter((c) => !c.follows_admin || c.blocked);
  return { admin, total: results.length, following: results.length - missing.length, missing };
}

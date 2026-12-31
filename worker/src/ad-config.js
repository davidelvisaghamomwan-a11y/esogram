const DEFAULT_CONFIG = Object.freeze({
  homeFeedEnabled: true,
  reelsEnabled: true,
  feedEvery: 5,
  reelsEvery: 8,
  rewardedEnabled: false,
  dailyRewardLimit: 5,
  coinReward: 50,
  aiGenerationReward: 1,
});

let configSchemaReady;

async function ensureConfigTable(env) {
  if (!configSchemaReady) configSchemaReady = env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS platform_ad_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      config_json TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    )
  `).run();
  await configSchemaReady;
}

export async function readPlatformAdConfig(env) {
  await ensureConfigTable(env);
  const row = await env.DB.prepare(
    'SELECT config_json FROM platform_ad_config WHERE id = 1'
  ).first();
  if (!row?.config_json) return { ...DEFAULT_CONFIG };
  try {
    const saved = JSON.parse(row.config_json);
    return { ...DEFAULT_CONFIG, ...saved };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function platformAdConfigRoutes({ requireAdmin, json, HttpError }) {
  async function getConfig(request, env) {
    await requireAdmin(request, env);
    return json({ config: await readPlatformAdConfig(env) });
  }

  async function updateConfig(request, env) {
    const admin = await requireAdmin(request, env);
    const body = await request.json().catch(() => ({}));
    const current = await readPlatformAdConfig(env);
    const next = { ...current };

    for (const key of ['homeFeedEnabled', 'reelsEnabled', 'rewardedEnabled']) {
      if (Object.prototype.hasOwnProperty.call(body, key)) {
        if (typeof body[key] !== 'boolean') {
          throw new HttpError(400, 'invalid_ad_config', key + ' must be true or false');
        }
        if (key === 'rewardedEnabled' && body[key] === true) {
          throw new HttpError(409, 'reward_verification_required', 'Rewarded ads cannot be enabled until the Worker verifies a genuine ad-network reward callback');
        }
        next[key] = body[key];
      }
    }

    const integerRules = {
      feedEvery: [2, 20],
      reelsEvery: [2, 20],
      dailyRewardLimit: [0, 10],
      coinReward: [1, 500],
      aiGenerationReward: [1, 5],
    };
    for (const [key, [min, max]] of Object.entries(integerRules)) {
      if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
      const value = Number(body[key]);
      if (!Number.isInteger(value) || value < min || value > max) {
        throw new HttpError(400, 'invalid_ad_config', key + ' must be an integer between ' + min + ' and ' + max);
      }
      next[key] = value;
    }

    await env.DB.prepare(`
      INSERT INTO platform_ad_config (id, config_json, updated_by, updated_at)
      VALUES (1, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        config_json = excluded.config_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `).bind(JSON.stringify(next), admin.id, new Date().toISOString()).run();

    await env.DB.prepare(
      "INSERT INTO growth_audit (id, actor_id, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, 'PLATFORM_AD_CONFIG_UPDATED', 'AD_CONFIG', 'global', ?, ?)"
    ).bind(crypto.randomUUID(), admin.id, JSON.stringify(next), new Date().toISOString()).run();

    return json({ config: next, saved: true });
  }

  return [
    ['GET', new RegExp('^/api/admin/ads/config$'), getConfig],
    ['PATCH', new RegExp('^/api/admin/ads/config$'), updateConfig],
  ];
}

/**
 * Effects API routes: catalogue, effect detail with posts, and save toggle.
 *
 * Returns null when the request is not an effects route, so the main Worker
 * router can keep its existing 404 fallback.
 */

type DbStatement = {
  bind(...values: unknown[]): DbStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
};

type EffectsEnv = {
  DB: {
    prepare(sql: string): DbStatement;
  };
};

type EffectRow = Record<string, unknown>;

const JSON_CT = 'application/json; charset=utf-8';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,range,x-esogram-session,x-2fa-device',
  'access-control-expose-headers': 'accept-ranges,content-length,content-range,etag',
  'access-control-max-age': '86400',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': JSON_CT, 'cache-control': 'no-store', ...CORS },
  });
}

function routeError(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

async function all<T>(env: EffectsEnv, sql: string, ...args: unknown[]): Promise<T[]> {
  const result = await env.DB.prepare(sql).bind(...args).all<T>();
  return result.results ?? [];
}

async function one<T>(env: EffectsEnv, sql: string, ...args: unknown[]): Promise<T | null> {
  return env.DB.prepare(sql).bind(...args).first<T>();
}

/**
 * Handle /effects routes. The main Worker passes the signed-in user id when a
 * valid token is present, or null for an anonymous request.
 */
export async function handleEffectsRoutes(
  req: Request,
  url: URL,
  env: EffectsEnv,
  userId: string | null,
): Promise<Response | null> {
  const path = url.pathname.replace(/^\/api(?=\/effects(?:\/|$))/, '').replace(/\/+$/, '') || '/';
  const viewerId = typeof userId === 'string' && userId.trim() ? userId.trim() : '';

  // GET /effects?category=trending&q=&savedOnly=0
  if (req.method === 'GET' && path === '/effects') {
    const savedOnly = url.searchParams.get('savedOnly') === '1';
    const category = (url.searchParams.get('category') ?? '').trim();
    const q = (url.searchParams.get('q') ?? '').trim();

    if (savedOnly) {
      if (!viewerId) return routeError(401, 'unauthorized', 'Sign in first');
      const where = ['s.user_id = ?', 'e.is_active = 1'];
      const args: unknown[] = [viewerId];
      if (category && category !== 'trending') {
        where.push('e.category = ?');
        args.push(category);
      }
      if (q) {
        const like = `%${q}%`;
        where.push('(e.name LIKE ? COLLATE NOCASE OR e.creator_handle LIKE ? COLLATE NOCASE)');
        args.push(like, like);
      }
      const items = await all<EffectRow>(
        env,
        `SELECT e.*, 1 AS is_saved
           FROM effect_saves s
           JOIN effects e ON e.id = s.effect_id
          WHERE ${where.join(' AND ')}
          ORDER BY e.uses_count DESC
          LIMIT 60`,
        ...args,
      );
      return json({ items });
    }

    const where = ['e.is_active = 1'];
    const args: unknown[] = [];
    if (category && category !== 'trending') {
      where.push('e.category = ?');
      args.push(category);
    }
    if (q) {
      const like = `%${q}%`;
      where.push('(e.name LIKE ? COLLATE NOCASE OR e.creator_handle LIKE ? COLLATE NOCASE)');
      args.push(like, like);
    }
    const items = await all<EffectRow>(
      env,
      `SELECT e.*,
              CASE WHEN ? <> '' AND EXISTS (
                SELECT 1 FROM effect_saves s WHERE s.effect_id = e.id AND s.user_id = ?
              ) THEN 1 ELSE 0 END AS is_saved
         FROM effects e
        WHERE ${where.join(' AND ')}
        ORDER BY e.uses_count DESC
        LIMIT 60`,
      viewerId,
      viewerId,
      ...args,
    );
    return json({ items });
  }

  // POST /effects/:id/save
  const saveMatch = /^\/effects\/([^/]+)\/save$/.exec(path);
  if (req.method === 'POST' && saveMatch) {
    if (!viewerId) return routeError(401, 'unauthorized', 'Sign in first');
    const rawId = saveMatch[1];
    let effectKey = rawId;
    try { effectKey = decodeURIComponent(rawId); } catch { /* Keep the raw path value. */ }
    const effect = await one<{ id: string }>(
      env,
      'SELECT id FROM effects WHERE is_active = 1 AND (id = ? OR slug = ?) LIMIT 1',
      effectKey,
      effectKey,
    );
    if (!effect) return routeError(404, 'not_found', 'No such effect');

    const existing = await one<{ hit: number }>(
      env,
      'SELECT 1 AS hit FROM effect_saves WHERE user_id = ? AND effect_id = ?',
      viewerId,
      effect.id,
    );
    if (existing) {
      await env.DB.prepare('DELETE FROM effect_saves WHERE user_id = ? AND effect_id = ?')
        .bind(viewerId, effect.id)
        .run();
      return json({ saved: false });
    }
    await env.DB.prepare(
      'INSERT OR IGNORE INTO effect_saves (user_id, effect_id, created_at) VALUES (?,?,?)',
    )
      .bind(viewerId, effect.id, Math.floor(Date.now() / 1000))
      .run();
    return json({ saved: true });
  }

  // GET /effects/:id?limit=18&offset=0
  const detailMatch = /^\/effects\/([^/]+)$/.exec(path);
  if (req.method === 'GET' && detailMatch) {
    const rawId = detailMatch[1];
    let effectKey = rawId;
    try { effectKey = decodeURIComponent(rawId); } catch { /* Keep the raw path value. */ }

    const effect = await one<EffectRow>(
      env,
      `SELECT e.*,
              CASE WHEN ? <> '' AND EXISTS (
                SELECT 1 FROM effect_saves s WHERE s.effect_id = e.id AND s.user_id = ?
              ) THEN 1 ELSE 0 END AS is_saved
         FROM effects e
        WHERE e.is_active = 1 AND (e.id = ? OR e.slug = ?)
        LIMIT 1`,
      viewerId,
      viewerId,
      effectKey,
      effectKey,
    );
    if (!effect) return routeError(404, 'not_found', 'No such effect');

    const rawLimit = Number(url.searchParams.get('limit') ?? 18);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 36) : 18;
    const rawOffset = Number(url.searchParams.get('offset') ?? 0);
    const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;

    const posts = await all<Record<string, unknown>>(
      env,
      'SELECT * FROM posts WHERE effect_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
      effect.id,
      limit,
      offset,
    );
    const nextOffset = posts.length === limit ? offset + limit : null;
    return json({ effect, posts, nextOffset });
  }

  return null;
}

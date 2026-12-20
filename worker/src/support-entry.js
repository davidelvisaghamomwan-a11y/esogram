import app from './index.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,range,x-esogram-session,x-2fa-device',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

async function one(env, sql, ...values) {
  return env.DB.prepare(sql).bind(...values).first();
}

async function all(env, sql, ...values) {
  const result = await env.DB.prepare(sql).bind(...values).all();
  return result.results ?? [];
}

async function run(env, sql, ...values) {
  return env.DB.prepare(sql).bind(...values).run();
}

async function ensureSupportSchema(env) {
  await run(env, `CREATE TABLE IF NOT EXISTS support_replies (
    id TEXT PRIMARY KEY,
    report_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK(sender_role IN ('user','moderator')),
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`);
  await run(env, 'CREATE INDEX IF NOT EXISTS idx_support_replies_report ON support_replies(report_id, created_at)');
}

async function callApp(request, env, ctx, path) {
  const headers = new Headers();
  for (const name of ['authorization', 'x-esogram-session', 'x-2fa-device']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return app.fetch(new Request(new URL(path, request.url), { method: 'GET', headers }), env, ctx);
}

/** Reuse the main Worker's verified Firebase/session checks and moderator allowlist. */
async function authenticate(request, env, ctx, moderator = false) {
  if (moderator) {
    const access = await callApp(request, env, ctx, '/api/moderation/overview');
    if (!access.ok) return { response: access };
  }
  const response = await callApp(request, env, ctx, '/api/me');
  if (!response.ok) return { response };
  const payload = await response.json();
  if (!payload?.user?.id) return { response: json({ error: { code: 'profile_missing', message: 'Your Esogram profile is unavailable.' } }, 404) };
  return { user: payload.user };
}

async function repliesFor(env, ids) {
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  return all(env, `SELECT r.id,r.report_id,r.sender_id,r.sender_role,r.message,r.created_at,
      u.username,u.username AS moderator_username,u.display_name
    FROM support_replies r LEFT JOIN users u ON u.id=r.sender_id
    WHERE r.report_id IN (${placeholders})
    ORDER BY r.created_at ASC`, ...ids);
}

function attachReplies(rows, replies) {
  const grouped = new Map();
  for (const reply of replies) {
    const list = grouped.get(reply.report_id) ?? [];
    list.push(reply);
    grouped.set(reply.report_id, list);
  }
  return rows.map((row) => ({ ...row, replies: grouped.get(row.id) ?? [] }));
}

async function userSupport(request, env, ctx) {
  const auth = await authenticate(request, env, ctx);
  if (auth.response) return auth.response;
  await ensureSupportSchema(env);
  const rows = await all(env, `SELECT id,topic,message,has_screenshot,status,created_at
    FROM support_reports WHERE user_id=? ORDER BY created_at DESC LIMIT 50`, auth.user.id);
  return json({ requests: attachReplies(rows, await repliesFor(env, rows.map((row) => row.id))) });
}

async function addUserReply(request, env, ctx, id) {
  const auth = await authenticate(request, env, ctx);
  if (auth.response) return auth.response;
  await ensureSupportSchema(env);
  const ticket = await one(env, 'SELECT id FROM support_reports WHERE id=? AND user_id=?', id, auth.user.id);
  if (!ticket) return json({ error: { code: 'not_found', message: 'Support request not found.' } }, 404);
  const body = await request.json().catch(() => ({}));
  const message = String(body.message ?? '').trim();
  if (message.length < 2 || message.length > 4000) {
    return json({ error: { code: 'invalid_message', message: 'Write between 2 and 4,000 characters.' } }, 400);
  }
  const replyId = 'spr_' + crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await run(env, 'INSERT INTO support_replies (id,report_id,sender_id,sender_role,message,created_at) VALUES (?,?,?,?,?,?)',
    replyId, id, auth.user.id, 'user', message, createdAt);
  await run(env, "UPDATE support_reports SET status='open' WHERE id=? AND user_id=?", id, auth.user.id);
  return json({ ok: true, id: replyId, created_at: createdAt }, 201);
}

async function moderationSupport(request, env, ctx) {
  const auth = await authenticate(request, env, ctx, true);
  if (auth.response) return auth.response;
  await ensureSupportSchema(env);
  const status = new URL(request.url).searchParams.get('status') ?? 'all';
  if (!['all', 'open', 'reviewing', 'in_progress', 'resolved', 'dismissed'].includes(status)) {
    return json({ error: { code: 'invalid_status', message: 'Choose a valid support status.' } }, 400);
  }
  const where = status === 'all' ? '' : 'WHERE r.status=?';
  const values = status === 'all' ? [] : [status];
  const rows = await all(env, `SELECT r.id,r.user_id,r.topic,r.message,r.has_screenshot,r.status,r.created_at,
      u.username,u.display_name,u.email,
      (SELECT COUNT(*) FROM support_replies x WHERE x.report_id=r.id) AS reply_count
    FROM support_reports r LEFT JOIN users u ON u.id=r.user_id
    ${where} ORDER BY r.created_at DESC LIMIT 100`, ...values);
  const tickets = attachReplies(rows, await repliesFor(env, rows.map((row) => row.id)));
  return json({ tickets, requests: tickets });
}

async function addModeratorReply(request, env, ctx, id) {
  const auth = await authenticate(request, env, ctx, true);
  if (auth.response) return auth.response;
  await ensureSupportSchema(env);
  const ticket = await one(env, 'SELECT id,user_id FROM support_reports WHERE id=?', id);
  if (!ticket) return json({ error: { code: 'not_found', message: 'Support request not found.' } }, 404);
  const body = await request.json().catch(() => ({}));
  const message = String(body.message ?? '').trim();
  if (message.length < 2 || message.length > 4000) {
    return json({ error: { code: 'invalid_message', message: 'Write between 2 and 4,000 characters.' } }, 400);
  }
  const replyId = 'spr_' + crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await run(env, 'INSERT INTO support_replies (id,report_id,sender_id,sender_role,message,created_at) VALUES (?,?,?,?,?,?)',
    replyId, id, auth.user.id, 'moderator', message, createdAt);
  await run(env, "UPDATE support_reports SET status='reviewing' WHERE id=?", id);
  await run(env, 'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)',
    crypto.randomUUID(), auth.user.id, ticket.user_id, 'support_reply', 'Replied to support request ' + id, createdAt);
  return json({ ok: true, id: replyId, created_at: createdAt }, 201);
}

async function updateSupportStatus(request, env, ctx, id) {
  const auth = await authenticate(request, env, ctx, true);
  if (auth.response) return auth.response;
  await ensureSupportSchema(env);
  const ticket = await one(env, 'SELECT id,user_id,status FROM support_reports WHERE id=?', id);
  if (!ticket) return json({ error: { code: 'not_found', message: 'Support request not found.' } }, 404);
  const body = await request.json().catch(() => ({}));
  const reply = String(body.reply ?? '').trim();
  let status = String(body.status ?? ticket.status ?? 'open');
  if (reply.length > 4000 || (reply && reply.length < 2)) {
    return json({ error: { code: 'invalid_message', message: 'Write between 2 and 4,000 characters.' } }, 400);
  }
  if (reply && !body.status && status === 'open') status = 'reviewing';
  if (!['open', 'reviewing', 'in_progress', 'resolved', 'dismissed'].includes(status)) {
    return json({ error: { code: 'invalid_status', message: 'Choose a valid support status.' } }, 400);
  }
  const createdAt = new Date().toISOString();
  if (reply) {
    await run(env, 'INSERT INTO support_replies (id,report_id,sender_id,sender_role,message,created_at) VALUES (?,?,?,?,?,?)',
      'spr_' + crypto.randomUUID(), id, auth.user.id, 'moderator', reply, createdAt);
    await run(env, 'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)',
      crypto.randomUUID(), auth.user.id, ticket.user_id, 'support_reply', 'Replied to support request ' + id, createdAt);
  }
  if (status !== ticket.status) {
    await run(env, 'UPDATE support_reports SET status=? WHERE id=?', status, id);
    await run(env, 'INSERT INTO moderation_audit (id,moderator_id,target_user_id,action,reason,created_at) VALUES (?,?,?,?,?,?)',
      crypto.randomUUID(), auth.user.id, ticket.user_id, 'support_' + status, 'Updated support request ' + id, createdAt);
  }
  return json({ ok: true, status, replied: Boolean(reply) });
}

function matchId(path, pattern) {
  const match = pattern.exec(path);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}

export default {
  async scheduled(event, env, ctx) {
    return app.scheduled(event, env, ctx);
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return app.fetch(request, env, ctx);

    if (request.method === 'GET' && url.pathname === '/api/settings/support') {
      return userSupport(request, env, ctx);
    }
    const userReplyId = request.method === 'POST'
      ? matchId(url.pathname, /^\/api\/settings\/support\/([^/]+)\/replies$/)
      : null;
    if (userReplyId) return addUserReply(request, env, ctx, userReplyId);

    if (request.method === 'GET' && url.pathname === '/api/moderation/support') {
      return moderationSupport(request, env, ctx);
    }
    const moderatorReplyId = request.method === 'POST'
      ? matchId(url.pathname, /^\/api\/moderation\/support\/([^/]+)\/replies$/)
      : null;
    if (moderatorReplyId) return addModeratorReply(request, env, ctx, moderatorReplyId);

    const statusId = request.method === 'PATCH'
      ? matchId(url.pathname, /^\/api\/moderation\/support\/([^/]+)$/)
      : null;
    if (statusId) return updateSupportStatus(request, env, ctx, statusId);

    return app.fetch(request, env, ctx);
  },
};

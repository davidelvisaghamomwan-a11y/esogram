import { resolveCreatorAttributionToken } from './creator-ad-attribution.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

async function validSignature(secret, rawBody, signature) {
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expected = bytesToHex(digest);
  const supplied = signature.replace(/^sha256=/i, '').trim().toLowerCase();
  if (expected.length !== supplied.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i += 1) mismatch |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return mismatch === 0;
}

async function ensureRevenueSchema(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS creator_ad_revenue_events (
    event_id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    currency TEXT NOT NULL,
    net_amount_minor INTEGER NOT NULL,
    creator_share_minor INTEGER NOT NULL,
    share_percent REAL NOT NULL,
    report_reference TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    source_row_id TEXT,
    network_code TEXT,
    report_period_start TEXT,
    report_period_end TEXT,
    reconciliation_reference TEXT
  )`).run();
  const columns = await env.DB.prepare('PRAGMA table_info(creator_ad_revenue_events)').all();
  const known = new Set((columns.results || []).map((column) => column.name));
  const migrations = [
    ['source_row_id', 'TEXT'],
    ['network_code', 'TEXT'],
    ['report_period_start', 'TEXT'],
    ['report_period_end', 'TEXT'],
    ['reconciliation_reference', 'TEXT'],
  ];
  for (const [name, type] of migrations) {
    if (!known.has(name)) await env.DB.prepare(`ALTER TABLE creator_ad_revenue_events ADD COLUMN ${name} ${type}`).run();
  }
  await env.DB.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_ad_revenue_source_row
    ON creator_ad_revenue_events(provider, network_code, source_row_id, report_period_start, report_period_end)`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS creator_cash_ledger (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'eur',
    entry_type TEXT NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE(source_type, source_id, creator_id)
  )`).run();
}

/**
 * Trusted reporting-backend callback. This is deliberately not a Google callback:
 * a reporting importer must reconcile a report against Google's finalized statement,
 * then sign this exact payload. Never call from the mobile app.
 *
 * Required JSON:
 * { event_id, attribution_token, provider: "google_ad_manager", currency,
 *   net_amount_minor, finalized: true, occurred_at, report_reference,
 *   source_row_id, network_code, report_period_start, report_period_end,
 *   reconciliation_reference, reconciled: true }
 *
 * Signature: HMAC-SHA256(raw request body), hex in x-esogram-signature.
 */
export async function ingestCreatorAdRevenue(request, env) {
  const rawBody = await request.text();
  if (!await validSignature(env.CREATOR_AD_REVENUE_WEBHOOK_SECRET, rawBody,
    request.headers.get('x-esogram-signature'))) {
    return json({ error: { code: 'invalid_signature', message: 'Revenue report signature is invalid.' } }, 401);
  }

  let body;
  try { body = JSON.parse(rawBody); } catch {
    return json({ error: { code: 'invalid_json', message: 'Revenue report must be valid JSON.' } }, 400);
  }

  const eventId = String(body?.event_id || '').trim();
  const attributionToken = String(body?.attribution_token || '').trim();
  const provider = String(body?.provider || '').trim().toLowerCase();
  const currency = String(body?.currency || '').trim().toLowerCase();
  const amount = Number(body?.net_amount_minor);
  const occurredAt = String(body?.occurred_at || '').trim();
  const reportReference = String(body?.report_reference || '').trim();
  const sourceRowId = String(body?.source_row_id || '').trim();
  const networkCode = String(body?.network_code || '').trim();
  const periodStart = String(body?.report_period_start || '').trim();
  const periodEnd = String(body?.report_period_end || '').trim();
  const reconciliationReference = String(body?.reconciliation_reference || '').trim();

  let currencyValid = false;
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: currency.toUpperCase() }).format(0);
    currencyValid = true;
  } catch {
    currencyValid = false;
  }
  if (!eventId || eventId.length > 200 || !/^google_ad_manager$/.test(provider) ||
      !/^[a-z]{3}$/.test(currency) || !currencyValid ||
      !Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000000 ||
      body?.finalized !== true || body?.reconciled !== true ||
      !Number.isFinite(Date.parse(occurredAt)) || !reportReference ||
      !sourceRowId || sourceRowId.length > 300 || !/^\d{5,15}$/.test(networkCode) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) ||
      Date.parse(periodStart) > Date.parse(periodEnd) || !reconciliationReference) {
    return json({ error: { code: 'invalid_revenue_event', message: 'A finalized, reconciled Google Ad Manager report row with source and statement references is required.' } }, 400);
  }

  // This hard gate remains closed until live Google reporting and reconciliation tests pass.
  if (env.CREATOR_AD_REVENUE_CREDITS_ENABLED !== 'true') {
    return json({ error: { code: 'creator_cash_credits_disabled', message: 'Creator cash credits are disabled pending production report reconciliation.' } }, 503);
  }

  const creatorId = await resolveCreatorAttributionToken(env, attributionToken);
  if (!creatorId) return json({ error: { code: 'unknown_attribution_token', message: 'The creator attribution token is invalid or expired.' } }, 404);

  const creator = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(creatorId).first();
  if (!creator) return json({ error: { code: 'unknown_creator', message: 'The attribution token references an unknown creator.' } }, 404);

  await ensureRevenueSchema(env);
  const configuredShare = Number(env.CREATOR_AD_REVENUE_SHARE_PERCENT ?? 70);
  const sharePercent = Number.isFinite(configuredShare) ? Math.min(90, Math.max(0, configuredShare)) : 70;
  const creatorShare = Math.floor(amount * sharePercent / 100);
  if (creatorShare < 1) return json({ accepted: false, reason: 'share_below_one_minor_unit' }, 202);

  const receivedAt = new Date().toISOString();
  const batch = await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO creator_ad_revenue_events
      (event_id, creator_id, provider, currency, net_amount_minor, creator_share_minor,
       share_percent, report_reference, occurred_at, received_at, source_row_id,
       network_code, report_period_start, report_period_end, reconciliation_reference)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(eventId, creatorId, provider, currency, amount, creatorShare, sharePercent,
        reportReference, new Date(occurredAt).toISOString(), receivedAt, sourceRowId,
        networkCode, periodStart, periodEnd, reconciliationReference),
    env.DB.prepare(`INSERT OR IGNORE INTO creator_cash_ledger
      (id, creator_id, amount_cents, currency, entry_type, source_type, source_id, status, created_at)
      SELECT ?, ?, ?, ?, 'earning', 'ad_revenue', ?, 'available', ?
      WHERE EXISTS (SELECT 1 FROM creator_ad_revenue_events WHERE event_id = ? AND creator_id = ?)`)
      .bind(crypto.randomUUID(), creatorId, creatorShare, currency, eventId, receivedAt, eventId, creatorId),
  ]);
  if (Number(batch?.[0]?.meta?.changes || 0) === 0) {
    return json({ accepted: true, duplicate: true });
  }

  return json({ accepted: true, duplicate: false, creator_share_minor: creatorShare, currency }, 201);
}

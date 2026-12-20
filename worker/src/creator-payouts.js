const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function stripeKey(env) {
  const key = env.STRIPE_SECRET_KEY;
  if (!key || (!key.startsWith('sk_test_') && !key.startsWith('rk_test_'))) {
    throw new Error('Stripe test secret is not configured');
  }
  return key;
}

async function stripeRequest(env, path, method = 'POST', params, idempotencyKey) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${stripeKey(env)}`,
      ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    },
    ...(method === 'POST' ? { body: params?.toString() || '' } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('Stripe Connect API error', response.status, result?.error?.type, result?.error?.code);
    const error = new Error('Stripe could not complete creator payout setup');
    error.status = response.status;
    throw error;
  }
  return result;
}

async function readBody(request) {
  try { return await request.json(); } catch { return null; }
}


async function ensureCreatorCashLedger(env) {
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
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_creator_cash_ledger_creator
    ON creator_cash_ledger(creator_id, status, created_at DESC)`).run();
}

export async function creatorEarningsSummary(request, env, user) {
  await ensureCreatorCashLedger(env);
  const balances = await env.DB.prepare(`SELECT currency,
    COALESCE(SUM(CASE WHEN status = 'available' AND entry_type = 'earning' THEN amount_cents ELSE 0 END), 0) AS available_minor,
    COALESCE(SUM(CASE WHEN entry_type = 'earning' THEN amount_cents ELSE 0 END), 0) AS lifetime_earned_minor
    FROM creator_cash_ledger WHERE creator_id = ? GROUP BY currency ORDER BY currency`).bind(user.id).all();
  const recent = await env.DB.prepare(`SELECT id, amount_cents, currency, entry_type, source_type, status, created_at
    FROM creator_cash_ledger WHERE creator_id = ? ORDER BY created_at DESC LIMIT 50`).bind(user.id).all();
  const currencies = (balances.results || []).map((row) => ({
    currency: String(row.currency || 'eur').toLowerCase(),
    available_minor: Number(row.available_minor || 0),
    lifetime_earned_minor: Number(row.lifetime_earned_minor || 0),
  }));
  const eur = currencies.find((row) => row.currency === 'eur');
  return json({
    currency: 'eur',
    available_cents: eur?.available_minor || 0,
    lifetime_earned_cents: eur?.lifetime_earned_minor || 0,
    balances: currencies,
    entries: recent.results || [],
    cash_earnings_enabled: currencies.some((row) => row.available_minor > 0),
    withdrawals_enabled: false,
    message: 'Verified ad revenue is recorded by currency. Withdrawals will be enabled when an approved payout route is configured for your country. Gift coins are not cash.',
  });
}

export async function creatorPayoutStatus(request, env, user) {
  const row = await env.DB.prepare(`SELECT stripe_account_id, country, details_submitted,
    charges_enabled, payouts_enabled, requirements_due_json, created_at, updated_at
    FROM creator_payout_accounts WHERE user_id = ?`).bind(user.id).first();
  if (!row) return json({ connected: false, onboarding_required: true });
  const account = await stripeRequest(env, `accounts/${encodeURIComponent(row.stripe_account_id)}`, 'GET');
  const due = account.requirements?.currently_due || [];
  const updatedAt = new Date().toISOString();
  await env.DB.prepare(`UPDATE creator_payout_accounts SET details_submitted = ?,
    charges_enabled = ?, payouts_enabled = ?, requirements_due_json = ?, updated_at = ?
    WHERE user_id = ?`)
    .bind(account.details_submitted ? 1 : 0, account.charges_enabled ? 1 : 0,
      account.payouts_enabled ? 1 : 0, JSON.stringify(due), updatedAt, user.id).run();
  return json({
    connected: true,
    country: row.country,
    details_submitted: Boolean(account.details_submitted),
    charges_enabled: Boolean(account.charges_enabled),
    payouts_enabled: Boolean(account.payouts_enabled),
    requirements_due: due,
    onboarding_complete: Boolean(account.details_submitted && account.payouts_enabled),
  });
}

export async function createCreatorPayoutOnboarding(request, env, user) {
  const body = await readBody(request);
  const country = String(body?.country || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    return json({ error: { code: 'invalid_country', message: 'Enter your two-letter country code, for example IT.' } }, 400);
  }
  let row = await env.DB.prepare('SELECT stripe_account_id, country FROM creator_payout_accounts WHERE user_id = ?')
    .bind(user.id).first();
  if (row && row.country !== country) {
    return json({ error: { code: 'country_locked', message: 'A payout account already exists. Contact support to change its country.' } }, 409);
  }
  if (!row) {
    const params = new URLSearchParams();
    params.set('type', 'express');
    params.set('country', country);
    params.set('capabilities[transfers][requested]', 'true');
    params.set('metadata[esogram_user_id]', user.id);
    params.set('metadata[platform]', 'esogram');
    const account = await stripeRequest(env, 'accounts', 'POST', params, `esogram-creator-connect-${user.id}`);
    if (!account.id) throw new Error('Stripe did not return a connected account');
    const timestamp = new Date().toISOString();
    await env.DB.prepare(`INSERT OR IGNORE INTO creator_payout_accounts
      (user_id, stripe_account_id, country, details_submitted, charges_enabled, payouts_enabled,
       requirements_due_json, created_at, updated_at)
      VALUES (?, ?, ?, 0, 0, 0, '[]', ?, ?)`)
      .bind(user.id, account.id, country, timestamp, timestamp).run();
    row = { stripe_account_id: account.id, country };
  }

  const origin = new URL(request.url).origin;
  const params = new URLSearchParams();
  params.set('account', row.stripe_account_id);
  params.set('type', 'account_onboarding');
  params.set('refresh_url', `${origin}/api/creator/payouts/refresh`);
  params.set('return_url', `${origin}/api/creator/payouts/return`);
  params.set('collection_options[fields]', 'eventually_due');
  const link = await stripeRequest(env, 'account_links', 'POST', params);
  if (!link.url) throw new Error('Stripe did not return an onboarding link');
  return json({ connected: true, onboarding_url: link.url, expires_at: link.expires_at }, 201);
}

export async function syncCreatorPayoutAccount(env, account) {
  if (!account?.id) return;
  await env.DB.prepare(`UPDATE creator_payout_accounts SET details_submitted = ?,
    charges_enabled = ?, payouts_enabled = ?, requirements_due_json = ?, updated_at = ?
    WHERE stripe_account_id = ?`)
    .bind(account.details_submitted ? 1 : 0, account.charges_enabled ? 1 : 0,
      account.payouts_enabled ? 1 : 0, JSON.stringify(account.requirements?.currently_due || []),
      new Date().toISOString(), account.id).run();
}

export function creatorPayoutReturn() {
  return new Response('You have returned from Stripe. Reopen Esogram Creator Studio to refresh your payout status.', {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

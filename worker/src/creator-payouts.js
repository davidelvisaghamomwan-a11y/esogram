const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function stripeKey(env) {
  const mode = String(env.STRIPE_CONNECT_MODE || 'test').trim().toLowerCase();
  const key = String(env.STRIPE_SECRET_KEY || '');
  if (mode === 'live') {
    if (env.CREATOR_LIVE_PAYOUTS_ENABLED !== 'true' ||
        (!key.startsWith('sk_live_') && !key.startsWith('rk_live_'))) {
      const error = new Error('Live creator payouts are not enabled for this account');
      error.status = 503;
      throw error;
    }
    return key;
  }
  if (mode !== 'test' || (!key.startsWith('sk_test_') && !key.startsWith('rk_test_'))) {
    const error = new Error('Stripe test credentials are not configured');
    error.status = 503;
    throw error;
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
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS creator_withdrawals (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    currency TEXT NOT NULL,
    amount_minor INTEGER NOT NULL,
    status TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    provider_transfer_id TEXT,
    failure_code TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(creator_id, idempotency_key)
  )`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_creator_withdrawals_creator
    ON creator_withdrawals(creator_id, created_at DESC)`).run();
}

export async function creatorEarningsSummary(request, env, user) {
  await ensureCreatorCashLedger(env);
  const balances = await env.DB.prepare(`SELECT currency,
    COALESCE(SUM(CASE WHEN (entry_type = 'earning' AND status = 'available')
      OR (entry_type = 'withdrawal' AND status IN ('processing', 'available'))
      THEN amount_cents ELSE 0 END), 0) AS available_minor,
    COALESCE(SUM(CASE WHEN entry_type = 'earning' THEN amount_cents ELSE 0 END), 0) AS lifetime_earned_minor
    FROM creator_cash_ledger WHERE creator_id = ? GROUP BY currency ORDER BY currency`).bind(user.id).all();
  const recent = await env.DB.prepare(`SELECT id, amount_cents AS amount_minor, currency, entry_type, source_type, status, created_at
    FROM creator_cash_ledger WHERE creator_id = ? ORDER BY created_at DESC LIMIT 50`).bind(user.id).all();
  const currencies = (balances.results || []).map((row) => ({
    currency: String(row.currency || 'eur').toLowerCase(),
    available_minor: Number(row.available_minor || 0),
    lifetime_earned_minor: Number(row.lifetime_earned_minor || 0),
  }));
  const eur = currencies.find((row) => row.currency === 'eur');
  const payoutAccount = await env.DB.prepare('SELECT payouts_enabled FROM creator_payout_accounts WHERE user_id = ?')
    .bind(user.id).first();
  const withdrawalsEnabled = String(env.STRIPE_CONNECT_MODE || 'test').toLowerCase() === 'live' &&
    env.CREATOR_LIVE_PAYOUTS_ENABLED === 'true' && Number(payoutAccount?.payouts_enabled || 0) === 1;
  return json({
    currency: currencies.length === 1 ? currencies[0].currency : 'multi',
    available_cents: eur?.available_minor || 0,
    lifetime_earned_cents: eur?.lifetime_earned_minor || 0,
    balances: currencies,
    entries: recent.results || [],
    cash_earnings_enabled: currencies.some((row) => row.available_minor > 0),
    withdrawals_enabled: withdrawalsEnabled,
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


export async function createCreatorWithdrawal(request, env, user) {
  await ensureCreatorCashLedger(env);
  const mode = String(env.STRIPE_CONNECT_MODE || 'test').trim().toLowerCase();
  if (mode !== 'live' || env.CREATOR_LIVE_PAYOUTS_ENABLED !== 'true') {
    return json({ error: { code: 'withdrawals_disabled', message: 'Live creator withdrawals are not enabled yet.' } }, 503);
  }

  const body = await readBody(request);
  const currency = String(body?.currency || '').trim().toLowerCase();
  const amount = Number(body?.amount_minor);
  const idempotencyKey = String(request.headers.get('idempotency-key') || body?.idempotency_key || '').trim();
  if (!/^[a-z]{3}$/.test(currency) || !Number.isSafeInteger(amount) || amount <= 0 ||
      !/^[A-Za-z0-9._:-]{12,128}$/.test(idempotencyKey)) {
    return json({ error: { code: 'invalid_withdrawal', message: 'A currency, positive integer minor-unit amount and unique idempotency key are required.' } }, 400);
  }

  const existing = await env.DB.prepare(`SELECT id, currency, amount_minor, status, provider_transfer_id
    FROM creator_withdrawals WHERE creator_id = ? AND idempotency_key = ?`)
    .bind(user.id, idempotencyKey).first();
  if (existing && (existing.currency !== currency || Number(existing.amount_minor) !== amount)) {
    return json({ error: { code: 'idempotency_conflict', message: 'This withdrawal key was already used with different details.' } }, 409);
  }
  if (existing?.status === 'transferred') {
    return json({ withdrawal_id: existing.id, status: 'transferred_to_connected_account',
      provider_transfer_id: existing.provider_transfer_id, currency, amount_minor: amount });
  }
  if (existing && existing.status !== 'processing') {
    return json({ error: { code: 'withdrawal_not_retryable', message: 'This withdrawal has already been closed. Use a new request key.' } }, 409);
  }

  const payoutAccount = await env.DB.prepare(`SELECT stripe_account_id, country, payouts_enabled
    FROM creator_payout_accounts WHERE user_id = ?`).bind(user.id).first();
  if (!payoutAccount) return json({ error: { code: 'payout_setup_required', message: 'Connect an eligible payout account first.' } }, 409);

  const account = await stripeRequest(env, `accounts/${encodeURIComponent(payoutAccount.stripe_account_id)}`, 'GET');
  if (!account.details_submitted || !account.payouts_enabled || account.capabilities?.transfers !== 'active') {
    return json({ error: { code: 'payout_account_incomplete', message: 'Complete identity verification and enable transfers and payouts first.' } }, 409);
  }
  if (String(account.default_currency || '').toLowerCase() !== currency) {
    return json({ error: { code: 'currency_not_supported', message: 'Withdrawals must use the connected account settlement currency.' } }, 400);
  }

  let digits = 2;
  try {
    digits = new Intl.NumberFormat('en', { style: 'currency', currency: currency.toUpperCase() })
      .resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return json({ error: { code: 'unsupported_currency', message: 'This currency is not supported.' } }, 400);
  }
  const minimumMinor = 10 * (10 ** digits);
  if (amount < minimumMinor) {
    return json({ error: { code: 'below_minimum', message: `The minimum withdrawal is 10 ${currency.toUpperCase()}.` } }, 400);
  }

  const withdrawalId = existing?.id || crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const statements = [];
  if (!existing) {
    statements.push(env.DB.prepare(`INSERT OR IGNORE INTO creator_withdrawals
      (id, creator_id, provider, currency, amount_minor, status, idempotency_key, created_at, updated_at)
      VALUES (?, ?, 'stripe_connect', ?, ?, 'processing', ?, ?, ?)`)
      .bind(withdrawalId, user.id, currency, amount, idempotencyKey, timestamp, timestamp));
  }
  statements.push(env.DB.prepare(`INSERT OR IGNORE INTO creator_cash_ledger
    (id, creator_id, amount_cents, currency, entry_type, source_type, source_id, status, created_at)
    SELECT ?, ?, ?, ?, 'withdrawal', 'creator_withdrawal', ?, 'processing', ?
    WHERE EXISTS (SELECT 1 FROM creator_withdrawals WHERE id = ? AND creator_id = ? AND status = 'processing')
      AND (SELECT COALESCE(SUM(amount_cents), 0) FROM creator_cash_ledger
        WHERE creator_id = ? AND currency = ?
          AND ((entry_type = 'earning' AND status = 'available')
            OR (entry_type = 'withdrawal' AND status IN ('processing', 'available')))) >= ?`)
    .bind(crypto.randomUUID(), user.id, -amount, currency, withdrawalId, timestamp,
      withdrawalId, user.id, user.id, currency, amount));
  await env.DB.batch(statements);

  const reservation = await env.DB.prepare(`SELECT id FROM creator_cash_ledger
    WHERE creator_id = ? AND source_type = 'creator_withdrawal' AND source_id = ?`)
    .bind(user.id, withdrawalId).first();
  if (!reservation) {
    if (!existing) {
      await env.DB.prepare(`UPDATE creator_withdrawals SET status = 'rejected',
        failure_code = 'insufficient_balance', updated_at = ? WHERE id = ? AND status = 'processing'`)
        .bind(new Date().toISOString(), withdrawalId).run();
    }
    return json({ error: { code: 'insufficient_balance', message: 'Your available cash balance is too low for this withdrawal.' } }, 409);
  }

  const params = new URLSearchParams();
  params.set('amount', String(amount));
  params.set('currency', currency);
  params.set('destination', payoutAccount.stripe_account_id);
  params.set('transfer_group', `esogram-creator-${withdrawalId}`);
  params.set('metadata[esogram_creator_id]', user.id);
  params.set('metadata[esogram_withdrawal_id]', withdrawalId);
  let transfer;
  try {
    transfer = await stripeRequest(env, 'transfers', 'POST', params, `esogram-creator-withdrawal-${withdrawalId}`);
  } catch (error) {
    if (Number(error?.status) >= 400 && Number(error?.status) < 500 && Number(error?.status) !== 429) {
      await env.DB.batch([
        env.DB.prepare(`UPDATE creator_withdrawals SET status = 'failed', failure_code = ?, updated_at = ? WHERE id = ? AND status = 'processing'`)
          .bind('provider_rejected', new Date().toISOString(), withdrawalId),
        env.DB.prepare(`UPDATE creator_cash_ledger SET status = 'failed' WHERE creator_id = ? AND source_type = 'creator_withdrawal' AND source_id = ?`)
          .bind(user.id, withdrawalId),
      ]);
    }
    return json({ error: { code: 'transfer_pending', message: 'The payout provider has not confirmed the transfer yet. Retry with the same idempotency key; Esogram will not create a duplicate transfer.' } }, 503);
  }

  await env.DB.batch([
    env.DB.prepare(`UPDATE creator_withdrawals SET status = 'transferred',
      provider_transfer_id = ?, updated_at = ? WHERE id = ? AND status = 'processing'`)
      .bind(transfer.id || null, new Date().toISOString(), withdrawalId),
    env.DB.prepare(`UPDATE creator_cash_ledger SET status = 'available'
      WHERE creator_id = ? AND source_type = 'creator_withdrawal' AND source_id = ?`)
      .bind(user.id, withdrawalId),
  ]);
  return json({ withdrawal_id: withdrawalId, status: 'transferred_to_connected_account',
    provider_transfer_id: transfer.id, currency, amount_minor: amount,
    message: 'Funds have been transferred to your connected Stripe balance. Your bank payout follows the payout schedule shown by Stripe.' }, 202);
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

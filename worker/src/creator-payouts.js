const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const MIN_PAYOUT_USD_CENTS = 1000;
const CREATOR_SHARE_BPS = 7000;
const EARNINGS_HOLD_DAYS = 7;

function stripeKey(env) {
  const key = env.STRIPE_SECRET_KEY;
  if (!key || !/^(sk|rk)_(test|live)_/.test(key)) {
    const error = new Error('Stripe secret is not configured');
    error.status = 503;
    throw error;
  }
  return key;
}

function stripeMode(env) {
  return stripeKey(env).includes('_live_') ? 'live' : 'test';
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
    const error = new Error('Stripe could not complete the creator payout');
    error.status = response.status;
    error.code = result?.error?.code || 'stripe_error';
    throw error;
  }
  return result;
}

async function readBody(request) {
  try { return await request.json(); } catch { return null; }
}

async function getEurPerUsd(env) {
  const override = Number(env.CREATOR_EUR_PER_USD);
  if (env.CREATOR_EUR_PER_USD && Number.isFinite(override) && override > 0) {
    return { rate: override, date: new Date().toISOString().slice(0, 10), source: 'configured' };
  }
  // ECB reference data is published on business days. The series is USD per EUR,
  // so invert it to obtain EUR per USD for the connected account's transfer.
  const url = 'https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?format=csvdata&lastNObservations=5&detail=dataonly';
  const response = await fetch(url, { cf: { cacheTtl: 21600, cacheEverything: true } });
  if (!response.ok) throw new Error('ECB reference rate unavailable');
  const csv = await response.text();
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error('ECB reference rate is empty');
  const headers = lines[0].replace(/^\uFEFF/, '').split(',');
  const dateIndex = headers.indexOf('TIME_PERIOD');
  const valueIndex = headers.indexOf('OBS_VALUE');
  if (dateIndex < 0 || valueIndex < 0) throw new Error('ECB reference rate format is invalid');
  for (let i = lines.length - 1; i >= 1; i -= 1) {
    const fields = lines[i].split(',');
    const usdPerEur = Number(fields[valueIndex]);
    const date = fields[dateIndex];
    if (!Number.isFinite(usdPerEur) || usdPerEur <= 0 || !date) continue;
    const age = Date.now() - new Date(date + 'T00:00:00Z').getTime();
    if (age > 7 * 24 * 60 * 60 * 1000 || age < -24 * 60 * 60 * 1000) continue;
    return { rate: 1 / usdPerEur, date, source: 'ECB' };
  }
  throw new Error('No recent ECB reference rate found');
}

async function matureCreatorEarnings(env, userId, mode) {
  const timestamp = new Date().toISOString();
  await env.DB.prepare("UPDATE creator_earnings SET status='available' WHERE creator_id=? AND stripe_mode=? AND status='pending' AND available_at<=?")
    .bind(userId, mode, timestamp).run();
}

async function creatorTotals(env, userId, mode) {
  const [earnings, payouts] = await Promise.all([
    env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN status='pending' THEN creator_usd_cents ELSE 0 END),0) AS pending_cents,
      COALESCE(SUM(CASE WHEN status='available' THEN creator_usd_cents ELSE 0 END),0) AS available_gross_cents,
      COALESCE(SUM(creator_usd_cents),0) AS lifetime_earned_cents
      FROM creator_earnings WHERE creator_id=? AND stripe_mode=?`).bind(userId, mode).first(),
    env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN status IN ('pending','transferred') THEN amount_usd_cents ELSE 0 END),0) AS reserved_cents,
      COALESCE(SUM(CASE WHEN status='transferred' THEN amount_usd_cents ELSE 0 END),0) AS paid_cents
      FROM creator_payouts WHERE user_id=? AND stripe_mode=?`).bind(userId, mode).first(),
  ]);
  return {
    pending_cents: Number(earnings?.pending_cents || 0),
    available_cents: Math.max(0, Number(earnings?.available_gross_cents || 0) - Number(payouts?.reserved_cents || 0)),
    lifetime_earned_cents: Number(earnings?.lifetime_earned_cents || 0),
    paid_cents: Number(payouts?.paid_cents || 0),
  };
}

export async function creatorEarnings(request, env, user) {
  const mode = stripeMode(env);
  await matureCreatorEarnings(env, user.id, mode);
  const [totals, account, recent, payouts] = await Promise.all([
    creatorTotals(env, user.id, mode),
    env.DB.prepare('SELECT country, payouts_enabled, details_submitted, stripe_mode FROM creator_payout_accounts_by_mode WHERE user_id=?').bind(user.id).first(),
    env.DB.prepare(`SELECT e.id,e.gift_send_id,e.post_id,e.coins,e.gross_usd_cents,e.creator_usd_cents,e.platform_fee_usd_cents,e.status,e.available_at,e.created_at,g.gift_name,g.gift_emoji
      FROM creator_earnings e LEFT JOIN gift_sends g ON g.id=e.gift_send_id
      WHERE e.creator_id=? AND e.stripe_mode=? ORDER BY e.created_at DESC LIMIT 25`).bind(user.id, mode).all(),
    env.DB.prepare('SELECT id,amount_usd_cents,transfer_amount,currency,status,created_at,completed_at,failure_code FROM creator_payouts WHERE user_id=? AND stripe_mode=? ORDER BY created_at DESC LIMIT 10').bind(user.id, mode).all(),
  ]);
  return json({
    currency: 'usd',
    ...totals,
    minimum_payout_cents: MIN_PAYOUT_USD_CENTS,
    payout_account_connected: Boolean(account && account.stripe_mode === mode),
    payouts_enabled: Boolean(account?.payouts_enabled && account?.stripe_mode === mode),
    country: account?.country || null,
    earnings: recent.results || [],
    payouts: payouts.results || [],
    share_percent: CREATOR_SHARE_BPS / 100,
    hold_days: EARNINGS_HOLD_DAYS,
  });
}

export async function withdrawCreatorEarnings(request, env, user) {
  let key;
  try { key = stripeKey(env); } catch (error) {
    return json({ error: { code: 'stripe_unconfigured', message: 'Creator payouts are not configured on the server yet.' } }, 503);
  }
  const mode = stripeMode(env);
  await matureCreatorEarnings(env, user.id, mode);
  const row = await env.DB.prepare('SELECT stripe_account_id, stripe_mode FROM creator_payout_accounts_by_mode WHERE user_id=? AND stripe_mode=?').bind(user.id, mode).first();
  if (!row?.stripe_account_id || row.stripe_mode !== mode) {
    return json({ error: { code: 'payout_account_missing', message: 'Connect your Stripe payout account first.' } }, 409);
  }

  let account;
  try {
    account = await stripeRequest(env, `accounts/${encodeURIComponent(row.stripe_account_id)}`, 'GET');
  } catch {
    return json({ error: { code: 'payout_account_unavailable', message: 'Stripe could not verify your payout account. Try again later.' } }, 503);
  }
  if (!account.payouts_enabled || !account.details_submitted || account.capabilities?.transfers !== 'active') {
    return json({ error: { code: 'payout_verification_required', message: 'Complete Stripe identity and bank verification before withdrawing.' } }, 409);
  }

  const pendingPayout = await env.DB.prepare("SELECT id,amount_usd_cents,transfer_amount,currency,idempotency_key FROM creator_payouts WHERE user_id=? AND stripe_mode=? AND status='pending' ORDER BY created_at ASC LIMIT 1")
    .bind(user.id, mode).first();
  if (pendingPayout) {
    const retryParams = new URLSearchParams();
    retryParams.set('amount', String(pendingPayout.transfer_amount));
    retryParams.set('currency', pendingPayout.currency);
    retryParams.set('destination', row.stripe_account_id);
    retryParams.set('metadata[esogram_payout_id]', pendingPayout.id);
    retryParams.set('metadata[creator_user_id]', user.id);
    retryParams.set('metadata[platform]', 'esogram');
    try {
      const transfer = await stripeRequest(env, 'transfers', 'POST', retryParams, pendingPayout.idempotency_key);
      await env.DB.prepare("UPDATE creator_payouts SET status='transferred',stripe_transfer_id=?,completed_at=? WHERE id=? AND status='pending'")
        .bind(transfer.id, new Date().toISOString(), pendingPayout.id).run();
      return json({ status: 'transferred', payout_id: pendingPayout.id, stripe_transfer_id: transfer.id, amount_usd_cents: Number(pendingPayout.amount_usd_cents), transfer_amount: Number(pendingPayout.transfer_amount), currency: pendingPayout.currency });
    } catch (error) {
      if (error?.status && error.status < 500) {
        await env.DB.prepare("UPDATE creator_payouts SET status='failed',failure_code=? WHERE id=? AND status='pending'")
          .bind(String(error.code || 'stripe_error').slice(0,100), pendingPayout.id).run();
        return json({ error: { code: 'stripe_transfer_failed', message: 'Stripe declined this transfer. Your earnings remain available.' } }, 502);
      }
      return json({ status: 'pending', payout_id: pendingPayout.id, message: 'Stripe is still processing this transfer. The same safe request will be retried next time.' }, 202);
    }
  }

  const totals = await creatorTotals(env, user.id, mode);
  const amountUsdCents = totals.available_cents;
  if (amountUsdCents < MIN_PAYOUT_USD_CENTS) {
    return json({ error: { code: 'minimum_payout_not_met', message: 'You need at least $10.00 in available Reel earnings to withdraw.' }, available_cents: amountUsdCents, minimum_payout_cents: MIN_PAYOUT_USD_CENTS }, 409);
  }

  const currency = String(account.default_currency || 'usd').toLowerCase();
  let fxRate = 1;
  let transferAmount = amountUsdCents;
  if (currency === 'eur') {
    try {
      const fx = await getEurPerUsd(env);
      fxRate = fx.rate;
    } catch (error) {
      console.error('Creator payout FX rate unavailable', error?.message || error);
      return json({ error: { code: 'payout_fx_unavailable', message: 'The current ECB USD-to-EUR reference rate is temporarily unavailable. Try again later.' } }, 503);
    }
    transferAmount = Math.round(amountUsdCents * fxRate);
  } else if (currency !== 'usd') {
    return json({ error: { code: 'payout_currency_unsupported', message: 'This connected account currency is not enabled for creator payouts yet.' } }, 409);
  }

  const payoutId = crypto.randomUUID();
  const idempotencyKey = `esogram-creator-payout-${payoutId}`;
  const createdAt = new Date().toISOString();
  const reserve = await env.DB.prepare(`INSERT INTO creator_payouts
    (id,user_id,amount_usd_cents,transfer_amount,currency,fx_rate,stripe_mode,status,idempotency_key,created_at)
    SELECT ?,?,?,?,?,?,?,'pending',?,?
    WHERE ? <= (
      SELECT COALESCE(SUM(creator_usd_cents),0) FROM creator_earnings
      WHERE creator_id=? AND stripe_mode=? AND status='available'
    ) - (
      SELECT COALESCE(SUM(amount_usd_cents),0) FROM creator_payouts
      WHERE user_id=? AND stripe_mode=? AND status IN ('pending','transferred')
    )`)
    .bind(payoutId,user.id,amountUsdCents,transferAmount,currency,fxRate,mode,idempotencyKey,createdAt,amountUsdCents,user.id,mode,user.id,mode)
    .run();
  if (!reserve.meta?.changes) {
    return json({ error: { code: 'payout_balance_changed', message: 'Your available balance changed. Refresh your earnings and try again.' } }, 409);
  }

  const params = new URLSearchParams();
  params.set('amount', String(transferAmount));
  params.set('currency', currency);
  params.set('destination', row.stripe_account_id);
  params.set('metadata[esogram_payout_id]', payoutId);
  params.set('metadata[creator_user_id]', user.id);
  params.set('metadata[platform]', 'esogram');
  try {
    const transfer = await stripeRequest(env, 'transfers', 'POST', params, idempotencyKey);
    await env.DB.prepare("UPDATE creator_payouts SET status='transferred',stripe_transfer_id=?,completed_at=? WHERE id=? AND status='pending'")
      .bind(transfer.id, new Date().toISOString(), payoutId).run();
    return json({ status: 'transferred', payout_id: payoutId, stripe_transfer_id: transfer.id, amount_usd_cents: amountUsdCents, transfer_amount: transferAmount, currency, fx_rate: fxRate });
  } catch (error) {
    if (error?.status && error.status < 500) {
      await env.DB.prepare("UPDATE creator_payouts SET status='failed',failure_code=? WHERE id=? AND status='pending'")
        .bind(String(error.code || 'stripe_error').slice(0,100), payoutId).run();
      return json({ error: { code: 'stripe_transfer_failed', message: 'Stripe declined this transfer. Your earnings remain available.' } }, 502);
    }
    // A timeout or 5xx can be ambiguous: keep the amount reserved and the same
    // idempotency key recorded rather than risking a second transfer.
    return json({ status: 'pending', payout_id: payoutId, message: 'Stripe is still processing this transfer. Your balance is reserved safely.' }, 202);
  }
}

export async function creatorPayoutStatus(request, env, user) {
  const mode = stripeMode(env);
  const row = await env.DB.prepare(`SELECT stripe_account_id, country, details_submitted,
    charges_enabled, payouts_enabled, requirements_due_json, created_at, updated_at
    FROM creator_payout_accounts_by_mode WHERE user_id = ?`).bind(user.id).first();
  if (!row) return json({ connected: false, onboarding_required: true });
  let account;
  try {
    account = await stripeRequest(env, `accounts/${encodeURIComponent(row.stripe_account_id)}`, 'GET');
  } catch (error) {
    if (error?.status !== 404) throw error;
    await env.DB.prepare(`UPDATE creator_payout_accounts_by_mode SET details_submitted=0,
      charges_enabled=0,payouts_enabled=0,requirements_due_json='[]',updated_at=? WHERE user_id=?`)
      .bind(new Date().toISOString(), user.id).run();
    return json({ connected: false, country: row.country, requires_reconnect: true });
  }
  const due = account.requirements?.currently_due || [];
  const updatedAt = new Date().toISOString();
  const transfersEnabled = account.capabilities?.transfers === 'active';
  await env.DB.prepare(`UPDATE creator_payout_accounts_by_mode SET details_submitted = ?,
    charges_enabled = ?, payouts_enabled = ?, requirements_due_json = ?, updated_at = ?
    WHERE user_id = ?`)
    // The local payouts_enabled flag means both Stripe payouts and transfers are ready.
    .bind(account.details_submitted ? 1 : 0, account.charges_enabled ? 1 : 0,
      account.payouts_enabled && transfersEnabled ? 1 : 0, JSON.stringify(due), updatedAt, user.id, mode).run();
  return json({
    connected: true,
    country: row.country,
    default_currency: account.default_currency || null,
    details_submitted: Boolean(account.details_submitted),
    charges_enabled: Boolean(account.charges_enabled),
    payouts_enabled: Boolean(account.payouts_enabled),
    transfers_enabled: account.capabilities?.transfers === 'active',
    requirements_due: due,
    onboarding_complete: Boolean(account.details_submitted && account.payouts_enabled && account.capabilities?.transfers === 'active'),
  });
}

export async function createCreatorPayoutOnboarding(request, env, user) {
  const body = await readBody(request);
  const country = String(body?.country || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    return json({ error: { code: 'invalid_country', message: 'Enter your two-letter country code, for example IT.' } }, 400);
  }

  const mode = stripeKey(env).includes('_live_') ? 'live' : 'test';
  let row = await env.DB.prepare('SELECT stripe_account_id, country FROM creator_payout_accounts_by_mode WHERE user_id = ? AND stripe_mode = ?')
    .bind(user.id, mode).first();
  let account = null;

  // A connected account created with a test key cannot be reused with a live
  // key (and vice versa). Verify it against the current Stripe mode first.
  if (row?.stripe_account_id) {
    try {
      account = await stripeRequest(env, `accounts/${encodeURIComponent(row.stripe_account_id)}`, 'GET');
    } catch (error) {
      if (error?.status !== 404) throw error;
    }
  }

  if (account && String(account.country || '').toUpperCase() !== country) {
    return json({ error: { code: 'country_locked', message: 'A payout account already exists. Contact support to change its legal country.' } }, 409);
  }

  if (!account) {
    const params = new URLSearchParams();
    params.set('type', 'express');
    params.set('country', country);
    params.set('capabilities[transfers][requested]', 'true');
    params.set('metadata[esogram_user_id]', user.id);
    params.set('metadata[platform]', 'esogram');
    account = await stripeRequest(env, 'accounts', 'POST', params, `esogram-creator-connect-${mode}-${user.id}`);
    if (!account.id) throw new Error('Stripe did not return a connected account');
    const timestamp = new Date().toISOString();
    await env.DB.prepare(`INSERT INTO creator_payout_accounts_by_mode
      (user_id, stripe_account_id, country, stripe_mode, details_submitted, charges_enabled, payouts_enabled,
       requirements_due_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, 0, 0, 0, '[]', ?, ?)
      ON CONFLICT(user_id,stripe_mode) DO UPDATE SET stripe_account_id=excluded.stripe_account_id,
        country=excluded.country, stripe_mode=excluded.stripe_mode, details_submitted=0, charges_enabled=0, payouts_enabled=0,
        requirements_due_json='[]', updated_at=excluded.updated_at`)
      .bind(user.id, account.id, country, mode, timestamp, timestamp).run();
    row = { stripe_account_id: account.id, country };
  }

  if (account) {
    await env.DB.prepare('UPDATE creator_payout_accounts_by_mode SET stripe_mode=?,updated_at=? WHERE user_id=?')
      .bind(mode, new Date().toISOString(), user.id).run();
  }

  const origin = new URL(request.url).origin;
  const params = new URLSearchParams();
  params.set('account', row?.stripe_account_id || account.id);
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
  const mode = stripeMode(env);
  const transfersEnabled = account.capabilities?.transfers === 'active';
  await env.DB.prepare(`UPDATE creator_payout_accounts_by_mode SET details_submitted = ?,
    charges_enabled = ?, payouts_enabled = ?, requirements_due_json = ?, updated_at = ?
    WHERE stripe_account_id = ?`)
    .bind(account.details_submitted ? 1 : 0, account.charges_enabled ? 1 : 0,
      account.payouts_enabled && transfersEnabled ? 1 : 0, JSON.stringify(account.requirements?.currently_due || []),
      new Date().toISOString(), account.id).run();
}

export function creatorPayoutReturn() {
  return new Response('You have returned from Stripe. Reopen Esogram to refresh your payout status.', {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

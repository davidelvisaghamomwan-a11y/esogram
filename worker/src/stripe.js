/**
 * Stripe test-mode coin checkout for web purchases only.
 * Native iOS/Android digital coin purchases must use Apple/Google billing.
 * Never credit coins from the client redirect; only a verified webhook can.
 */
const PACKAGES = Object.freeze({
  starter: { coins: 100, amount: 99, currency: 'usd', name: 'Esogram 100 Coins' },
  creator: { coins: 550, amount: 499, currency: 'usd', name: 'Esogram 550 Coins' },
  premium: { coins: 1200, amount: 999, currency: 'usd', name: 'Esogram 1,200 Coins' },
});

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function stripeConfig(env) {
  const key = env.STRIPE_SECRET_KEY;
  if (!key || !key.startsWith('sk_test_') && !key.startsWith('rk_test_')) {
    throw new Error('Stripe test secret is not configured');
  }
  return key;
}

async function stripePost(env, path, params, idempotencyKey) {
  const key = stripeConfig(env);
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/x-www-form-urlencoded',
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    },
    body: params.toString(),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('Stripe API error', response.status, result?.error?.type, result?.error?.code);
    throw new Error('Stripe could not create the checkout session');
  }
  return result;
}

export async function createCoinCheckout(request, env, user) {
  let body;
  try { body = await request.json(); } catch { return json({ error: { code: 'invalid_body', message: 'Send a valid JSON body' } }, 400); }
  const packId = String(body.package_id || '');
  const pack = PACKAGES[packId];
  if (!pack) return json({ error: { code: 'invalid_package', message: 'Choose a valid coin package' } }, 400);

  const base = new URL(request.url).origin;
  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('success_url', `${base}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`);
  params.set('cancel_url', `${base}/api/billing/cancel`);
  params.set('client_reference_id', user.id);
  params.set('line_items[0][quantity]', '1');
  params.set('line_items[0][price_data][currency]', pack.currency);
  params.set('line_items[0][price_data][unit_amount]', String(pack.amount));
  params.set('line_items[0][price_data][product_data][name]', pack.name);
  params.set('line_items[0][price_data][product_data][description]', 'Virtual coins for Esogram web purchases');
  params.set('metadata[user_id]', user.id);
  params.set('metadata[package_id]', packId);
  params.set('metadata[coins]', String(pack.coins));
  params.set('payment_intent_data[metadata][user_id]', user.id);
  params.set('payment_intent_data[metadata][package_id]', packId);
  const session = await stripePost(env, 'checkout/sessions', params, `esogram-coins-${user.id}-${crypto.randomUUID()}`);
  if (!session.id || !session.url) throw new Error('Stripe returned an incomplete checkout session');

  await env.DB.prepare(`INSERT INTO coin_purchases
    (id, stripe_session_id, user_id, package_id, coins, amount, currency, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
    .bind(crypto.randomUUID(), session.id, user.id, packId, pack.coins, pack.amount, pack.currency, new Date().toISOString())
    .run();

  return json({ checkout_url: session.url, session_id: session.id, package_id: packId, coins: pack.coins }, 201);
}

function fromHex(value) {
  if (!/^[a-f0-9]+$/i.test(value) || value.length % 2) return null;
  const out = new Uint8Array(value.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function verifyStripeSignature(payload, header, secret) {
  const parts = (header || '').split(',').map((part) => part.split('='));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!timestamp || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || !signatures.length) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const signed = new TextEncoder().encode(`${timestamp}.${payload}`);
  for (const signature of signatures) {
    const bytes = fromHex(signature);
    if (bytes && await crypto.subtle.verify('HMAC', key, bytes, signed)) return true;
  }
  return false;
}

async function creditPaidPurchase(env, session) {
  const meta = session.metadata || {};
  const userId = String(meta.user_id || '');
  const packageId = String(meta.package_id || '');
  const pack = PACKAGES[packageId];
  if (!session.id || !pack || !userId || meta.coins !== String(pack.coins)) throw new Error('Invalid Stripe checkout metadata');
  if (session.payment_status !== 'paid' || Number(session.amount_total) !== pack.amount || String(session.currency).toLowerCase() !== pack.currency) {
    throw new Error('Stripe checkout payment is not verified as paid');
  }

  const purchase = await env.DB.prepare(`SELECT * FROM coin_purchases
    WHERE stripe_session_id = ? AND user_id = ? AND package_id = ? AND coins = ? AND amount = ? AND currency = ?`)
    .bind(session.id, userId, packageId, pack.coins, pack.amount, pack.currency).first();
  if (!purchase) throw new Error('No matching Esogram pending purchase exists');

  await env.DB.prepare(`UPDATE coin_purchases SET status = 'paid', stripe_payment_intent = ?, paid_at = ?
    WHERE stripe_session_id = ? AND status = 'pending'`)
    .bind(typeof session.payment_intent === 'string' ? session.payment_intent : null, new Date().toISOString(), session.id).run();

  await env.DB.prepare('INSERT OR IGNORE INTO live_wallets (user_id, coin_balance, updated_at) VALUES (?, 0, ?)')
    .bind(userId, new Date().toISOString()).run();

  const creditedAt = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO coin_ledger
      (id, user_id, delta, reason, reference_id, created_at)
      SELECT ?, user_id, coins, 'stripe_purchase', stripe_session_id, ?
      FROM coin_purchases WHERE stripe_session_id = ? AND status = 'paid'`)
      .bind(crypto.randomUUID(), creditedAt, session.id),
    env.DB.prepare(`UPDATE live_wallets SET coin_balance = coin_balance +
      (SELECT delta FROM coin_ledger WHERE reference_id = ?), updated_at = ?
      WHERE user_id = ? AND changes() > 0`)
      .bind(session.id, creditedAt, userId),
  ]);
}


/**
 * Subscription prices are configured in Worker variable STRIPE_SUBSCRIPTION_PRICE_IDS
 * as a JSON object, e.g. {"creator_monthly":"price_...","creator_yearly":"price_..."}.
 * Price IDs are server-owned; clients can only request a configured plan key.
 */
function subscriptionPrices(env) {
  let prices = {};
  try { prices = JSON.parse(env.STRIPE_SUBSCRIPTION_PRICE_IDS || '{}'); } catch {
    throw new Error('STRIPE_SUBSCRIPTION_PRICE_IDS must be valid JSON');
  }
  if (!prices || Array.isArray(prices) || typeof prices !== 'object') {
    throw new Error('STRIPE_SUBSCRIPTION_PRICE_IDS must be a JSON object');
  }
  return prices;
}

export async function createSubscriptionCheckout(request, env, user) {
  let body;
  try { body = await request.json(); } catch {
    return json({ error: { code: 'invalid_body', message: 'Send a valid JSON body' } }, 400);
  }
  const planId = String(body.plan_id || '').trim();
  if (!/^[a-z0-9_-]{2,64}$/.test(planId)) {
    return json({ error: { code: 'invalid_plan', message: 'Choose a valid subscription plan' } }, 400);
  }
  const priceId = subscriptionPrices(env)[planId];
  if (typeof priceId !== 'string' || !priceId.startsWith('price_')) {
    return json({ error: { code: 'plan_unavailable', message: 'This subscription plan is not configured' } }, 400);
  }

  const existing = await env.DB.prepare(
    "SELECT stripe_subscription_id, status FROM subscriptions WHERE user_id = ? AND status IN ('active','trialing','past_due','incomplete') ORDER BY updated_at DESC LIMIT 1"
  ).bind(user.id).first();
  if (existing && ['active', 'trialing', 'past_due', 'incomplete'].includes(existing.status)) {
    return json({ error: { code: 'subscription_exists', message: 'An existing subscription must be managed before starting another' } }, 409);
  }

  const base = new URL(request.url).origin;
  const params = new URLSearchParams();
  params.set('mode', 'subscription');
  params.set('success_url', `${base}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`);
  params.set('cancel_url', `${base}/api/billing/cancel`);
  params.set('client_reference_id', user.id);
  params.set('line_items[0][price]', priceId);
  params.set('line_items[0][quantity]', '1');
  params.set('metadata[user_id]', user.id);
  params.set('metadata[plan_id]', planId);
  params.set('subscription_data[metadata][user_id]', user.id);
  params.set('subscription_data[metadata][plan_id]', planId);
  if (user.email) params.set('customer_email', user.email);
  const session = await stripePost(env, 'checkout/sessions', params, `esogram-subscription-${user.id}-${planId}-${crypto.randomUUID()}`);
  if (!session.id || !session.url) throw new Error('Stripe returned an incomplete subscription checkout session');

  if (session.subscription) {
    await env.DB.prepare(`INSERT INTO subscriptions
      (id, stripe_subscription_id, stripe_customer_id, user_id, plan_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'incomplete', ?, ?)
      ON CONFLICT(stripe_subscription_id) DO UPDATE SET
        stripe_customer_id = excluded.stripe_customer_id, user_id = excluded.user_id,
        plan_id = excluded.plan_id, updated_at = excluded.updated_at`)
      .bind(crypto.randomUUID(), session.subscription, typeof session.customer === 'string' ? session.customer : null,
        user.id, planId, new Date().toISOString(), new Date().toISOString()).run();
  }
  return json({ checkout_url: session.url, session_id: session.id, plan_id: planId }, 201);
}

export async function cancelSubscription(request, env, user) {
  const row = await env.DB.prepare(`SELECT stripe_subscription_id, status FROM subscriptions
    WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`).bind(user.id).first();
  if (!row || !row.stripe_subscription_id || ['canceled','incomplete_expired'].includes(row.status)) {
    return json({ error: { code: 'no_active_subscription', message: 'No cancellable subscription was found' } }, 404);
  }
  const params = new URLSearchParams();
  params.set('cancel_at_period_end', 'true');
  const updated = await stripePost(env, `subscriptions/${encodeURIComponent(row.stripe_subscription_id)}`,
    params, `esogram-cancel-${row.stripe_subscription_id}`);
  await syncSubscription(env, updated);
  return json({ subscription: {
    plan_id: updated.metadata?.plan_id || null,
    status: updated.status,
    cancel_at_period_end: Boolean(updated.cancel_at_period_end),
    current_period_end: updated.current_period_end
      ? new Date(updated.current_period_end * 1000).toISOString() : null,
  } });
}

export async function getSubscriptionStatus(request, env, user) {
  const row = await env.DB.prepare(`SELECT stripe_subscription_id, plan_id, status,
    current_period_start, current_period_end, cancel_at_period_end, canceled_at, updated_at
    FROM subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`).bind(user.id).first();
  return json({ subscription: row ? {
    plan_id: row.plan_id, status: row.status,
    current_period_start: row.current_period_start,
    current_period_end: row.current_period_end,
    cancel_at_period_end: Boolean(row.cancel_at_period_end),
    canceled_at: row.canceled_at, updated_at: row.updated_at,
  } : null });
}

async function syncSubscription(env, sub, fallbackUserId = '', fallbackPlanId = '') {
  const subscriptionId = typeof sub.id === 'string' ? sub.id : '';
  if (!subscriptionId) return;
  const existing = await env.DB.prepare('SELECT user_id, plan_id FROM subscriptions WHERE stripe_subscription_id = ?')
    .bind(subscriptionId).first();
  const userId = String(sub.metadata?.user_id || fallbackUserId || existing?.user_id || '');
  const planId = String(sub.metadata?.plan_id || fallbackPlanId || existing?.plan_id || '');
  if (!userId || !planId) throw new Error('Subscription is missing its Esogram user or plan metadata');
  const customerId = typeof sub.customer === 'string' ? sub.customer : null;
  const start = sub.current_period_start ? new Date(sub.current_period_start * 1000).toISOString() : null;
  const end = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
  const canceledAt = sub.canceled_at ? new Date(sub.canceled_at * 1000).toISOString() : null;
  const status = String(sub.status || 'incomplete');
  const updatedAt = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO subscriptions
    (id, stripe_subscription_id, stripe_customer_id, user_id, plan_id, status,
     current_period_start, current_period_end, cancel_at_period_end, canceled_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(stripe_subscription_id) DO UPDATE SET
      stripe_customer_id = excluded.stripe_customer_id, user_id = excluded.user_id,
      plan_id = excluded.plan_id, status = excluded.status,
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end,
      canceled_at = excluded.canceled_at, updated_at = excluded.updated_at`)
    .bind(crypto.randomUUID(), subscriptionId, customerId, userId, planId, status,
      start, end, sub.cancel_at_period_end ? 1 : 0, canceledAt, updatedAt, updatedAt).run();
}

async function syncInvoice(env, invoice, paid) {
  const subscriptionId = invoice.subscription ||
    invoice.parent?.subscription_details?.subscription ||
    invoice.lines?.data?.[0]?.parent?.subscription_item_details?.subscription;
  if (!subscriptionId) return;
  const row = await env.DB.prepare('SELECT * FROM subscriptions WHERE stripe_subscription_id = ?')
    .bind(typeof subscriptionId === 'string' ? subscriptionId : subscriptionId.id).first();
  if (!row) return;
  const status = paid ? 'active' : 'past_due';
  await env.DB.prepare('UPDATE subscriptions SET status = ?, updated_at = ? WHERE stripe_subscription_id = ?')
    .bind(status, new Date().toISOString(), row.stripe_subscription_id).run();
}

async function reverseRefundedCoinPurchase(env, charge) {
  const paymentIntent = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
  if (!paymentIntent || Number(charge.amount_refunded) < Number(charge.amount)) return;
  const purchase = await env.DB.prepare('SELECT * FROM coin_purchases WHERE stripe_payment_intent = ?')
    .bind(paymentIntent).first();
  if (!purchase || purchase.status === 'refunded') return;
  const ref = `stripe-refund:${charge.id}`;
  const at = new Date().toISOString();
  await env.DB.prepare("UPDATE coin_purchases SET status = 'refunded' WHERE id = ?").bind(purchase.id).run();
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO coin_ledger
      (id, user_id, delta, reason, reference_id, created_at) VALUES (?, ?, ?, 'stripe_refund', ?, ?)`)
      .bind(crypto.randomUUID(), purchase.user_id, -purchase.coins, ref, at),
    env.DB.prepare(`UPDATE live_wallets SET coin_balance = coin_balance +
      (SELECT delta FROM coin_ledger WHERE reference_id = ?), updated_at = ?
      WHERE user_id = ? AND changes() > 0`).bind(ref, at, purchase.user_id),
  ]);
}

export async function handleStripeWebhook(request, env) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !secret.startsWith('whsec_')) return json({ error: { code: 'webhook_not_configured', message: 'Stripe webhook is not configured' } }, 503);
  const payload = await request.text();
  if (!(await verifyStripeSignature(payload, request.headers.get('stripe-signature'), secret))) {
    return json({ error: { code: 'invalid_signature', message: 'Invalid Stripe signature' } }, 400);
  }
  let event;
  try { event = JSON.parse(payload); } catch { return json({ error: { code: 'invalid_payload', message: 'Invalid event payload' } }, 400); }
  const object = event.data?.object || {};
  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      if (object.mode === 'subscription') {
        const subscriptionId = typeof object.subscription === 'string' ? object.subscription : object.subscription?.id;
        if (subscriptionId) {
          const meta = object.metadata || {};
          const existing = await env.DB.prepare('SELECT user_id, plan_id FROM subscriptions WHERE stripe_subscription_id = ?').bind(subscriptionId).first();
          const userId = String(meta.user_id || object.client_reference_id || existing?.user_id || '');
          const planId = String(meta.plan_id || existing?.plan_id || '');
          if (!userId || !planId) throw new Error('Subscription checkout is missing Esogram metadata');
          await env.DB.prepare(`INSERT INTO subscriptions
            (id, stripe_subscription_id, stripe_customer_id, user_id, plan_id, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'incomplete', ?, ?)
            ON CONFLICT(stripe_subscription_id) DO UPDATE SET
              stripe_customer_id = excluded.stripe_customer_id, user_id = excluded.user_id,
              plan_id = excluded.plan_id, updated_at = excluded.updated_at`)
            .bind(crypto.randomUUID(), subscriptionId, typeof object.customer === 'string' ? object.customer : null,
              userId, planId, new Date().toISOString(), new Date().toISOString()).run();
        }
      } else {
        await creditPaidPurchase(env, object);
      }
    } else if (event.type === 'customer.subscription.created' ||
               event.type === 'customer.subscription.updated' ||
               event.type === 'customer.subscription.deleted') {
      await syncSubscription(env, object);
    } else if (event.type === 'invoice.paid') {
      await syncInvoice(env, object, true);
    } else if (event.type === 'invoice.payment_failed') {
      await syncInvoice(env, object, false);
    } else if (event.type === 'charge.refunded') {
      await reverseRefundedCoinPurchase(env, object);
    }
  } catch (error) {
    console.error('Stripe fulfillment failed', event.type, error?.message || error);
    return json({ error: { code: 'fulfillment_failed', message: 'Billing update will be retried' } }, 500);
  }
  return json({ received: true });
}

export function checkoutReturn() {
  return new Response('Payment received. Esogram verifies payments securely before adding coins. You can return to Esogram.', {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function checkoutCancel() {
  return new Response('Checkout cancelled. No coins were added. You can return to Esogram.', {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

import { syncCreatorPayoutAccount } from './creator-payouts.js';
/**
 * Stripe coin checkout for web purchases only (test or live mode).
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
  if (!key || !/^(sk|rk)_(test|live)_/.test(key)) {
    throw new Error('Stripe secret is not configured');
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


export async function createAdvertiserCheckout(request, env, user) {
  const body=await request.json().catch(()=>({}));
  const adId=String(body.ad_id||'');
  const ad=await env.DB.prepare('SELECT id,title,budget_cents,status FROM ads WHERE id=? AND advertiser_id=?').bind(adId,user.id).first();
  if(!ad) return json({error:{code:'ad_not_found',message:'Campaign not found'}},404);
  if(!['PENDING_REVIEW','ACTIVE'].includes(ad.status)) return json({error:{code:'ad_not_payable',message:'Campaign is not eligible for payment'}},409);
  const existing=await env.DB.prepare("SELECT id FROM advertiser_payments WHERE ad_id=? AND status IN ('pending','paid') LIMIT 1").bind(adId).first();
  if(existing) return json({error:{code:'already_billed',message:'This campaign already has a payment'}},409);
  const amount=Number(ad.budget_cents);
  if(!Number.isSafeInteger(amount)||amount<100) return json({error:{code:'invalid_budget',message:'Campaign budget is invalid'}},400);
  const base=new URL(request.url).origin, params=new URLSearchParams();
  params.set('mode','payment'); params.set('success_url',base+'/api/billing/advertiser-return?session_id={CHECKOUT_SESSION_ID}');
  params.set('cancel_url',base+'/api/billing/cancel'); params.set('client_reference_id',user.id);
  params.set('line_items[0][quantity]','1'); params.set('line_items[0][price_data][currency]','eur');
  params.set('line_items[0][price_data][unit_amount]',String(amount));
  params.set('line_items[0][price_data][product_data][name]','Esogram advertising: '+String(ad.title).slice(0,80));
  params.set('line_items[0][price_data][product_data][description]','Prepaid advertising campaign budget');
  params.set('metadata[purchase_type]','advertiser_campaign'); params.set('metadata[user_id]',user.id);
  params.set('metadata[ad_id]',adId); params.set('metadata[amount_cents]',String(amount));
  const session=await stripePost(env,'checkout/sessions',params,'esogram-ad-'+adId);
  if(!session.id||!session.url) throw new Error('Stripe returned an incomplete checkout session');
  await env.DB.prepare("INSERT INTO advertiser_payments (id,ad_id,user_id,stripe_session_id,amount_cents,currency,status,created_at) VALUES (?,?,?,?,?,'eur','pending',?)")
    .bind(crypto.randomUUID(),adId,user.id,session.id,amount,new Date().toISOString()).run();
  return json({checkout_url:session.url,session_id:session.id,amount_cents:amount,currency:'eur'},201);
}
async function fulfillAdvertiserPayment(env,session) {
  const meta=session.metadata||{}, adId=String(meta.ad_id||''), userId=String(meta.user_id||''), amount=Number(meta.amount_cents);
  if(!adId||!userId||!Number.isSafeInteger(amount)||session.payment_status!=='paid'||Number(session.amount_total)!==amount||String(session.currency).toLowerCase()!=='eur') throw new Error('Advertiser payment metadata or amount is invalid');
  const payment=await env.DB.prepare("SELECT id FROM advertiser_payments WHERE stripe_session_id=? AND ad_id=? AND user_id=? AND amount_cents=? AND status='pending'").bind(session.id,adId,userId,amount).first();
  if(!payment) {
    const paid=await env.DB.prepare("SELECT id FROM advertiser_payments WHERE stripe_session_id=? AND status='paid'").bind(session.id).first();
    if(paid) return;
    throw new Error('No matching pending advertiser payment exists');
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE advertiser_payments SET status='paid',stripe_payment_intent=?,paid_at=? WHERE stripe_session_id=? AND status='pending'").bind(typeof session.payment_intent==='string'?session.payment_intent:null,new Date().toISOString(),session.id),
    env.DB.prepare("UPDATE ads SET updated_at=? WHERE id=? AND advertiser_id=?").bind(new Date().toISOString(),adId,userId),
    env.DB.prepare("UPDATE boosts SET stripe_payment_id=? WHERE ad_id=? AND user_id=?").bind(typeof session.payment_intent==='string'?session.payment_intent:null,adId,userId)
  ]);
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

  const creditedAt = new Date().toISOString();
  const stripeMode = session.livemode ? 'live' : 'test';
  await env.DB.prepare('INSERT OR IGNORE INTO purchased_coin_wallets (user_id,stripe_mode,coin_balance,updated_at) VALUES (?,?,0,?)')
    .bind(userId, stripeMode, creditedAt).run();

  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO coin_ledger
      (id, user_id, delta, reason, reference_id, stripe_mode, created_at)
      SELECT ?, user_id, coins, 'stripe_purchase', stripe_session_id, ?, ?
      FROM coin_purchases WHERE stripe_session_id = ? AND status = 'paid'`)
      .bind(crypto.randomUUID(), stripeMode, creditedAt, session.id),
    env.DB.prepare(`UPDATE purchased_coin_wallets SET coin_balance = coin_balance +
      (SELECT delta FROM coin_ledger WHERE reference_id = ?), updated_at = ?
      WHERE user_id = ? AND stripe_mode = ? AND changes() > 0`)
      .bind(session.id, creditedAt, userId, stripeMode),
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
  if (!event.id || !event.type) return json({ error: { code: 'invalid_event', message: 'Stripe event is missing its id or type' } }, 400);
  const seen = await env.DB.prepare('SELECT event_id FROM stripe_events WHERE event_id = ?').bind(event.id).first();
  if (seen) return json({ received: true, duplicate: true });
  const object = event.data?.object || {};
  try {
    if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') && object.metadata?.purchase_type === 'advertiser_campaign') {
      await fulfillAdvertiserPayment(env, object);
    } else if (event.type === 'checkout.session.completed' && object.mode === 'subscription') {
      const userId = String(object.client_reference_id || object.metadata?.user_id || '');
      if (userId) {
        await env.DB.prepare(`UPDATE billing_subscriptions SET stripe_customer_id=?,stripe_subscription_id=?,updated_at=?
          WHERE user_id=? AND checkout_session_id=?`)
          .bind(typeof object.customer === 'string' ? object.customer : object.customer?.id || null,
            typeof object.subscription === 'string' ? object.subscription : object.subscription?.id || null,
            new Date().toISOString(), userId, object.id).run();
      }
    } else if (event.type.startsWith('customer.subscription.')) {
      await applySubscriptionEvent(env, object, event.type);
    } else if (event.type === 'invoice.paid') {
      await applyInvoiceEvent(env, object, true);
    } else if (event.type === 'invoice.payment_failed') {
      await applyInvoiceEvent(env, object, false);
    } else if (event.type === 'account.updated') {
      await syncCreatorPayoutAccount(env, object);
    } else if (['charge.dispute.created','charge.refunded','radar.early_fraud_warning.created'].includes(event.type)) {
      await recordBillingRiskEvent(env, event);
    } else if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') && object.metadata?.purchase_type !== 'advertiser_campaign' && object.mode !== 'subscription') {
      await creditPaidPurchase(env, object);
    }
    await env.DB.prepare('INSERT OR IGNORE INTO stripe_events (event_id,event_type,received_at) VALUES (?,?,?)')
      .bind(event.id, event.type, new Date().toISOString()).run();
  } catch (error) {
    console.error('Stripe webhook processing failed', event.type, error?.message || error);
    return json({ error: { code: 'fulfillment_failed', message: 'Stripe event processing will be retried' } }, 500);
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


/* -------------------------------------------------------------------------- */
/* Esogram Premium subscriptions — Stripe Billing lifecycle                   */
/* -------------------------------------------------------------------------- */

async function stripeGet(env, path) {
  const key = stripeConfig(env);
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { authorization: `Bearer ${key}` },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('Stripe API read failed', response.status, result?.error?.code);
    throw new Error('Stripe could not retrieve the billing record');
  }
  return result;
}

const subscriptionPlanPrice = (env, plan) => {
  if (plan === 'monthly') return String(env.STRIPE_PREMIUM_MONTHLY_PRICE_ID || '');
  if (plan === 'yearly') return String(env.STRIPE_PREMIUM_YEARLY_PRICE_ID || '');
  return '';
};

function subscriptionPeriod(subscription) {
  const item = subscription.items?.data?.[0] || {};
  const start = subscription.current_period_start ?? item.current_period_start ?? null;
  const end = subscription.current_period_end ?? item.current_period_end ?? null;
  return {
    periodStart: start ? new Date(Number(start) * 1000).toISOString() : null,
    periodEnd: end ? new Date(Number(end) * 1000).toISOString() : null,
  };
}

export async function createSubscriptionCheckout(request, env, user) {
  const body = await request.json().catch(() => ({}));
  const plan = String(body.plan || 'monthly').toLowerCase();
  const priceId = subscriptionPlanPrice(env, plan);
  if (!priceId || !priceId.startsWith('price_')) {
    return json({ error: { code: 'subscription_price_not_configured', message: 'Configure the Esogram Premium monthly and yearly Stripe Price IDs on the Worker.' } }, 503);
  }
  const current = await env.DB.prepare('SELECT * FROM billing_subscriptions WHERE user_id = ?').bind(user.id).first();
  if (current && current.status === 'incomplete' && current.checkout_session_id) {
    const pending = await stripeGet(env, 'checkout/sessions/' + encodeURIComponent(current.checkout_session_id));
    if (pending.status === 'open' && pending.url) {
      return json({ checkout_url: pending.url, session_id: pending.id, plan: current.plan });
    }
    if (pending.status === 'complete') {
      return json({ error: { code: 'subscription_processing', message: 'Your payment is processing. Refresh your subscription status in a moment.' } }, 409);
    }
  }
  if (current && ['active', 'trialing', 'past_due', 'unpaid'].includes(current.status)) {
    return json({ error: { code: 'subscription_exists', message: 'Manage your existing Esogram Premium subscription in billing settings.' } }, 409);
  }
  const base = new URL(request.url).origin;
  const params = new URLSearchParams();
  params.set('mode', 'subscription');
  params.set('line_items[0][price]', priceId);
  params.set('line_items[0][quantity]', '1');
  params.set('success_url', base + '/api/billing/subscription-return?checkout=success&session_id={CHECKOUT_SESSION_ID}');
  params.set('cancel_url', base + '/api/billing/subscription-return?checkout=cancelled');
  params.set('client_reference_id', user.id);
  params.set('metadata[user_id]', user.id);
  params.set('metadata[plan]', plan);
  params.set('subscription_data[metadata][user_id]', user.id);
  params.set('subscription_data[metadata][plan]', plan);
  if (current?.stripe_customer_id) params.set('customer', current.stripe_customer_id);
  else if (user.email) params.set('customer_email', user.email);
  const session = await stripePost(env, 'checkout/sessions', params, `esogram-premium-${user.id}-${plan}-${crypto.randomUUID()}`);
  if (!session.id || !session.url) throw new Error('Stripe returned an incomplete subscription checkout session');
  await env.DB.prepare(`INSERT INTO billing_subscriptions
    (user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, plan, status, checkout_session_id, created_at, updated_at)
    VALUES (?, ?, NULL, ?, ?, 'incomplete', ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET stripe_customer_id=COALESCE(excluded.stripe_customer_id,billing_subscriptions.stripe_customer_id),
      stripe_price_id=excluded.stripe_price_id, plan=excluded.plan, status='incomplete',
      checkout_session_id=excluded.checkout_session_id, updated_at=excluded.updated_at`)
    .bind(user.id, session.customer || current?.stripe_customer_id || null, priceId, plan, session.id, new Date().toISOString(), new Date().toISOString()).run();
  return json({ checkout_url: session.url, session_id: session.id, plan }, 201);
}

export async function createSubscriptionPortal(request, env, user) {
  const row = await env.DB.prepare('SELECT stripe_customer_id FROM billing_subscriptions WHERE user_id = ?').bind(user.id).first();
  if (!row?.stripe_customer_id) return json({ error: { code: 'billing_customer_missing', message: 'No Stripe billing customer is linked to this account yet.' } }, 404);
  const base = new URL(request.url).origin;
  const params = new URLSearchParams();
  params.set('customer', row.stripe_customer_id);
  params.set('return_url', base + '/api/billing/subscription-return?checkout=portal');
  const session = await stripePost(env, 'billing_portal/sessions', params, `esogram-portal-${user.id}-${crypto.randomUUID()}`);
  if (!session.url) throw new Error('Stripe did not return a billing portal URL');
  return json({ portal_url: session.url });
}

export async function getSubscriptionStatus(request, env, user) {
  const row = await env.DB.prepare(`SELECT plan,status,current_period_start,current_period_end,
    cancel_at_period_end,canceled_at,trial_end,risk_status,updated_at,stripe_customer_id
    FROM billing_subscriptions WHERE user_id = ?`).bind(user.id).first();
  if (!row) return json({ subscription: null });
  const { stripe_customer_id: stripeCustomerId, ...subscription } = row;
  return json({ subscription: { ...subscription, has_billing_customer: Boolean(stripeCustomerId) } });
}

async function applySubscriptionEvent(env, subscription, eventType) {
  if (!subscription?.id) return;
  const userId = String(subscription.metadata?.user_id || '');
  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id;
  const item = subscription.items?.data?.[0] || {};
  const priceId = item.price?.id || item.plan?.id || null;
  const plan = String(subscription.metadata?.plan || (priceId === env.STRIPE_PREMIUM_YEARLY_PRICE_ID ? 'yearly' : 'monthly'));
  const period = subscriptionPeriod(subscription);
  const status = String(subscription.status || (eventType.endsWith('.deleted') ? 'canceled' : 'incomplete'));
  const canceledAt = subscription.canceled_at ? new Date(Number(subscription.canceled_at) * 1000).toISOString() : null;
  const trialEnd = subscription.trial_end ? new Date(Number(subscription.trial_end) * 1000).toISOString() : null;
  const timestamp = new Date().toISOString();
  const existing = await env.DB.prepare('SELECT user_id FROM billing_subscriptions WHERE stripe_subscription_id = ?').bind(subscription.id).first();
  const ownerId = userId || existing?.user_id;
  if (!ownerId) {
    console.error('Stripe subscription event has no mapped Esogram account', subscription.id);
    return;
  }
  await env.DB.prepare(`INSERT INTO billing_subscriptions
    (user_id,stripe_customer_id,stripe_subscription_id,stripe_price_id,plan,status,current_period_start,current_period_end,
     cancel_at_period_end,canceled_at,trial_end,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET stripe_customer_id=excluded.stripe_customer_id,
      stripe_subscription_id=excluded.stripe_subscription_id,stripe_price_id=excluded.stripe_price_id,
      plan=excluded.plan,status=excluded.status,current_period_start=excluded.current_period_start,
      current_period_end=excluded.current_period_end,cancel_at_period_end=excluded.cancel_at_period_end,
      canceled_at=excluded.canceled_at,trial_end=excluded.trial_end,updated_at=excluded.updated_at`)
    .bind(ownerId, customerId || null, subscription.id, priceId, plan, status,
      period.periodStart, period.periodEnd, subscription.cancel_at_period_end ? 1 : 0,
      canceledAt, trialEnd, timestamp).run();
}

async function applyInvoiceEvent(env, invoice, paid) {
  const subscriptionId = invoice.subscription || invoice.parent?.subscription_details?.subscription;
  if (!subscriptionId) return;
  const timestamp = new Date().toISOString();
  await env.DB.prepare(`UPDATE billing_subscriptions SET status=?,latest_invoice_id=?,updated_at=?
    WHERE stripe_subscription_id=?`)
    .bind(paid ? 'active' : 'past_due', invoice.id || null, timestamp, subscriptionId).run();
}

async function recordBillingRiskEvent(env, event) {
  const object = event.data?.object || {};
  let customerId = typeof object.customer === 'string' ? object.customer : object.customer?.id;
  let paymentIntentId = object.payment_intent || object.payment_intent_id || null;
  if (!customerId && event.type === 'radar.early_fraud_warning.created' && object.charge) {
    const charge = await stripeGet(env, 'charges/' + encodeURIComponent(String(object.charge)));
    customerId = typeof charge.customer === 'string' ? charge.customer : charge.customer?.id;
    paymentIntentId = paymentIntentId || charge.payment_intent || null;
  }
  if (!customerId) return;
  const timestamp = new Date().toISOString();
  await env.DB.prepare(`UPDATE billing_subscriptions SET risk_status='review',risk_event_type=?,updated_at=?
    WHERE stripe_customer_id=?`).bind(event.type, timestamp, customerId).run();
  await env.DB.prepare(`INSERT OR IGNORE INTO billing_risk_events
    (event_id,event_type,stripe_customer_id,payment_intent_id,created_at)
    VALUES (?,?,?,?,?)`).bind(event.id, event.type, customerId, paymentIntentId, timestamp).run();
}

export function subscriptionReturn(request) {
  const outcome = new URL(request.url).searchParams.get('checkout') || 'success';
  const cancelled = outcome === 'cancelled';
  const heading = cancelled ? 'Checkout cancelled' : outcome === 'portal' ? 'Billing settings closed' : 'Payment received';
  const message = cancelled
    ? 'No subscription was started. You can return to Esogram and try again whenever you are ready.'
    : 'Your subscription status is updated securely from Stripe webhooks. Return to Esogram to refresh your membership.';
  const destination = 'esogram://settings/subscription?checkout=' + encodeURIComponent(outcome);
  const html = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>' + heading + ' · Esogram</title><body style="margin:0;background:#0b0b12;color:#fff;font:16px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;display:grid;min-height:100vh;place-items:center"><main style="max-width:420px;padding:32px;text-align:center"><h1>' + heading + '</h1><p style="color:#b8b8c5;line-height:1.6">' + message + '</p><a href="' + destination + '" style="display:inline-block;margin-top:18px;padding:14px 22px;border-radius:12px;background:#d946ef;color:#fff;text-decoration:none;font-weight:700">Return to Esogram</a></main></body></html>';
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

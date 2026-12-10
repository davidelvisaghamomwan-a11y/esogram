import { syncCreatorPayoutAccount } from './creator-payouts.js';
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

export async function handleStripeWebhook(request, env) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !secret.startsWith('whsec_')) return json({ error: { code: 'webhook_not_configured', message: 'Stripe webhook is not configured' } }, 503);
  const payload = await request.text();
  if (!(await verifyStripeSignature(payload, request.headers.get('stripe-signature'), secret))) {
    return json({ error: { code: 'invalid_signature', message: 'Invalid Stripe signature' } }, 400);
  }
  let event;
  try { event = JSON.parse(payload); } catch { return json({ error: { code: 'invalid_payload', message: 'Invalid event payload' } }, 400); }
  if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') && event.data?.object?.metadata?.purchase_type === 'advertiser_campaign') {
    try { await fulfillAdvertiserPayment(env,event.data.object); } catch (error) { console.error('Advertiser fulfillment failed',error?.message||error); return json({error:{code:'fulfillment_failed',message:'Advertiser payment fulfillment will be retried'}},500); }
  }
  if (event.type === 'account.updated') {
    await syncCreatorPayoutAccount(env, event.data?.object || {});
  }
  if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') && event.data?.object?.metadata?.purchase_type !== 'advertiser_campaign') {
    try {
      await creditPaidPurchase(env, event.data?.object || {});
    } catch (error) {
      console.error('Stripe fulfillment failed', error?.message || error);
      return json({ error: { code: 'fulfillment_failed', message: 'Purchase fulfillment will be retried' } }, 500);
    }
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

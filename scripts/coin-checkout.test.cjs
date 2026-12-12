const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');
const { pathToFileURL } = require('url');
const ts = require(path.join(process.cwd(), 'node_modules/typescript'));
const compile = (filename, modules = {}) => {
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, URL, require: id => {
    if (!(id in modules)) throw new Error(`Unexpected module: ${id}`);
    return modules[id];
  } }, { filename });
  return exports;
};
(async () => {
  const { createCoinCheckout: workerCheckout } = await import(pathToFileURL(path.join(process.cwd(), 'worker/src/stripe.js')).href);
  const { COIN_PACKS } = compile('data/mockGifts.ts');
  const expected = [[100, 99, 'starter'], [550, 499, 'creator'], [1200, 999, 'premium']];
  assert.equal(COIN_PACKS.length, expected.length);
  const inserts = [];
  const requests = [];
  let fakeUrl = 'https://checkout.stripe.com/c/pay/synthetic';
  let calls = 0;
  const env = { STRIPE_SECRET_KEY: 'sk_test_synthetic', DB: { prepare(sql) {
    assert.match(sql, /^INSERT INTO coin_purchases/);
    return { bind(...args) { return { run: async () => { inserts.push(args); } }; } };
  } } };
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.equal(url, 'https://api.stripe.com/v1/checkout/sessions');
    requests.push(new URLSearchParams(options.body));
    return new Response(JSON.stringify({ id: `cs_test_${requests.length}`, url: fakeUrl }), {status: 200, headers: {'content-type': 'application/json'}});
  };
  const apiRequest = async (route, options) => {
    calls++;
    assert.equal(route, '/api/billing/coin-checkout');
    const response = await workerCheckout(new Request('https://example.invalid'+route, options), env, {id: 'synthetic-user'});
    if (!response.ok) throw new Error('worker rejected request');
    return response.json();
  };
  const { createCoinCheckout } = compile('lib/giftApi.ts', {'@/lib/api': {apiRequest}, '@/lib/config': {isApiConfigured:true}});
  for (const [i, [coins, cents, packageId]] of expected.entries()) {
    assert.equal(COIN_PACKS[i].coins, coins);
    assert.equal(Math.round(COIN_PACKS[i].priceUSD * 100), cents);
    assert.equal(await createCoinCheckout(coins), fakeUrl);
    assert.equal(requests[i].get('metadata[package_id]'), packageId);
    assert.equal(requests[i].get('metadata[coins]'), String(coins));
    assert.equal(requests[i].get('line_items[0][price_data][unit_amount]'), String(cents));
    assert.equal(inserts[i][5], cents);
  }
  const before = calls;
  assert.equal(await createCoinCheckout(5000), null);
  assert.equal(calls, before);
  fakeUrl = 'https://checkout.stripe.com.evil.invalid/pay';
  assert.equal(await createCoinCheckout(100), null);
  fakeUrl = 'http://checkout.stripe.com/pay';
  assert.equal(await createCoinCheckout(100), null);
  const workerSource = fs.readFileSync('worker/src/index.js', 'utf8');
  const start = workerSource.indexOf('async function giftBuyCoins(');
  const end = workerSource.indexOf('\n}', start) + 2;
  assert.ok(start >= 0 && end > start, 'legacy endpoint handler exists');
  assert.ok(workerSource.includes("['POST', /^\\/api\\/gifts\\/buy-coins$/, giftBuyCoins]"), 'legacy route remains registered');
  class HttpError extends Error {
    constructor(status, code, message) { super(message); this.status = status; this.code = code; }
  }
  let writes = 0;
  let authenticated = true;
  const handler = vm.runInNewContext(`(${workerSource.slice(start, end)})`, {
    HttpError,
    requireUser: async () => {
      if (!authenticated) throw new HttpError(401, 'unauthorized', 'Sign in');
      return { id: 'synthetic-user' };
    },
    run: async () => { writes++; },
  });
  await assert.rejects(handler({}, {}), e => e.status === 410 && e.code === 'mock_purchase_disabled');
  authenticated = false;
  await assert.rejects(handler({}, {}), e => e.status === 401);
  assert.equal(writes, 0, 'legacy requests never credit a wallet');
  global.fetch = originalFetch;
  console.log('PASS: Stripe packages, metadata and amounts match; unsafe URLs, unknown packs, and legacy mock credits rejected');
})().catch(e => { console.error(e); process.exitCode=1; });

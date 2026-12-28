import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyDomainDeployment, verifyCanonicalRedirects } from './check-domain-deployment.mjs';

const expected = [{ target: { package_name: 'com.esogram.app', sha256_cert_fingerprints: ['test'] } }];
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const page = () => new Response('<html></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
function scenario(replies) {
  let calls = 0, waits = 0;
  const fetchImpl = async (url) => {
    const current = replies[Math.min(Math.floor(calls++ / 3), replies.length - 1)];
    const item = url.endsWith('/.well-known/assetlinks.json') ? current.association
      : url.endsWith('/api/health') ? current.health : current.page;
    if (item instanceof Error) throw item;
    return item();
  };
  return { fetchImpl, wait: async () => { waits++; }, onRetry: () => {}, attempts: 3, counts: () => ({ calls, waits }) };
}
const good = () => ({ page, association: () => json(expected), health: () => json({ service: 'esogram-api' }) });

test('accepts the correct site, association and API without waiting', async () => {
  const options = scenario([good()]);
  await verifyDomainDeployment('https://example.test', expected, options);
  assert.deepEqual(options.counts(), { calls: 3, waits: 0 });
});

test('retries stale association, then checks every endpoint again', async () => {
  const stale = { ...good(), association: () => json({ error: 'not_found' }, 404) };
  const options = scenario([stale, good()]);
  await verifyDomainDeployment('https://example.test', expected, options);
  assert.deepEqual(options.counts(), { calls: 6, waits: 1 });
});

test('does not pass a persistent incorrect signing association', async () => {
  const wrong = { ...good(), association: () => json([{ target: { package_name: 'other' } }]) };
  const options = scenario([wrong]);
  await assert.rejects(verifyDomainDeployment('https://example.test', expected, options), /expected Android App Links association/);
  assert.deepEqual(options.counts(), { calls: 9, waits: 2 });
});

test('the production retry limit remains bounded', async () => {
  const wrong = { ...good(), association: () => json([{ target: { package_name: 'other' } }]) };
  const options = scenario([wrong]);
  delete options.attempts;
  await assert.rejects(verifyDomainDeployment('https://example.test', expected, options), /expected Android App Links association/);
  assert.deepEqual(options.counts(), { calls: 36, waits: 11 });
});

test('still rejects the wrong website and wrong API', async () => {
  for (const [bad, message] of [
    [{ ...good(), page: () => json({}) }, /did not serve the website/],
    [{ ...good(), health: () => json({ service: 'other' }) }, /did not reach the Esogram API/],
    [{ ...good(), association: () => new Response('bad json') }, /JSON|Unexpected/],
  ]) {
    await assert.rejects(verifyDomainDeployment('https://example.test', expected, scenario([bad])), message);
  }
});

test('retries a temporary network failure', async () => {
  const unavailable = { ...good(), page: new Error('network unavailable') };
  const options = scenario([unavailable, good()]);
  await verifyDomainDeployment('https://example.test', expected, options);
  assert.deepEqual(options.counts(), { calls: 6, waits: 1 });
});

test('redirects HTTP and www website aliases to HTTPS apex', async () => {
  const expectedRedirects = new Map([
    ['http://esogram.com/', 'https://esogram.com/'],
    ['http://www.esogram.com/', 'https://esogram.com/'],
    ['https://www.esogram.com/', 'https://esogram.com/'],
  ]);
  const seen = [];
  await verifyCanonicalRedirects(async (url, options) => {
    assert.equal(options.redirect, 'manual');
    seen.push(url);
    return Response.redirect(expectedRedirects.get(url), 301);
  });
  assert.deepEqual(seen, [...expectedRedirects.keys()]);
});

test('accepts an HTTPS upgrade hop on the HTTP www alias before the apex redirect', async () => {
  const redirects = new Map([
    ['http://esogram.com/', 'https://esogram.com/'],
    ['http://www.esogram.com/', 'https://www.esogram.com/'],
    ['https://www.esogram.com/', 'https://esogram.com/'],
  ]);
  const seen = [];
  await verifyCanonicalRedirects(async (url, options) => {
    assert.equal(options.redirect, 'manual');
    seen.push(url);
    return Response.redirect(redirects.get(url), 301);
  });
  assert.deepEqual(seen, ['http://esogram.com/', 'http://www.esogram.com/', 'https://www.esogram.com/', 'https://www.esogram.com/']);
});

test('rejects a public alias that does not redirect to the canonical host', async () => {
  await assert.rejects(
    verifyCanonicalRedirects(async () => new Response('ok', { status: 200 })),
    /must return HTTP 301/
  );
});

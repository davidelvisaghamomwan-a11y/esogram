import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./src/index.js', import.meta.url), 'utf8');
let forwarded;
const worker = new Function('fetch', source.replace('export default', 'return'))(async (request) => {
  forwarded = request;
  return new Response('firebase-auth-helper', { status: 200 });
});

test('proxies Firebase auth helper requests through the Esogram host', async () => {
  const request = new Request('https://esogram.com/__/auth/handler?apiKey=test', { method: 'GET' });
  const response = await worker.fetch(request);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'firebase-auth-helper');
  assert.equal(forwarded.url, 'https://esogram-fa6c6.firebaseapp.com/__/auth/handler?apiKey=test');
});

test('preserves POST method and body for Firebase auth helper requests', async () => {
  const request = new Request('https://esogram.com/__/auth/handler', { method: 'POST', body: 'credential=sample' });
  await worker.fetch(request);
  assert.equal(forwarded.method, 'POST');
  assert.equal(await forwarded.text(), 'credential=sample');
});

test('sends password reset action links to the Esogram reset page', async () => {
  const response = await worker.fetch(
    new Request('https://esogram.com/__/auth/action?mode=resetPassword&oobCode=abc')
  );
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get('location'),
    'https://esogram.com/reset-password?mode=resetPassword&oobCode=abc'
  );
});

test('sends email verification action links to the Esogram verified page', async () => {
  const response = await worker.fetch(
    new Request('https://esogram.com/__/auth/action?mode=verifyEmail&oobCode=abc')
  );
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get('location'),
    'https://esogram.com/email-verified?mode=verifyEmail&oobCode=abc'
  );
});

test('does not proxy paths outside the reserved Firebase auth namespace', async () => {
  const response = await worker.fetch(new Request('https://esogram.com/api/health'));
  assert.equal(response.status, 404);
});

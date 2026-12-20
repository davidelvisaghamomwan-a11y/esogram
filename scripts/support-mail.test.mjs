import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/src/index.js';
import { verifySupportDeployment } from './check-domain-deployment.mjs';

test('Contact Us through the Worker with local SQLite and simulated Firebase and Resend', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const secret = randomBytes(32);
  const env = {
    FIREBASE_PROJECT_ID: 'fixture', RESEND_API_KEY: 'fixture', MAIL_FROM: 'sender@example.test',
    RESEND_WEBHOOK_SECRET: 'whsec_' + secret.toString('base64'),
    DB: {
      prepare(sql) {
        let args = [];
        return {
          sql,
          bind(...values) { args = values; return this; },
          async first() { return db.prepare(sql).get(...args); },
          async all() { return { results: db.prepare(sql).all(...args) }; },
          async run() { return { meta: db.prepare(sql).run(...args) }; },
        };
      },
      batch(items) { return Promise.all(items.map(i => i.sql.startsWith('PRAGMA') ? i.all() : i.run())); },
    },
  };
  const origin = 'https://api.example.test';
  const call = (url, init) => worker.fetch(new Request(url, init), env, { waitUntil() {} });
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const mail = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.startsWith('https://www.googleapis.com/')) {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'local' }] });
    }
    assert.equal(url, 'https://api.resend.com/emails');
    mail.push(JSON.parse(init.body));
    if (mail.length === 2) {
      const early = JSON.stringify({ type: 'email.delivered', data: { email_id: 'mail-2' } });
      const mac = createHmac('sha256', secret).update('early.' + now + '.' + early).digest('base64');
      await call(origin + '/api/webhooks/resend', { method: 'POST', body: early,
        headers: { 'svix-id': 'early', 'svix-timestamp': String(now), 'svix-signature': 'v1,' + mac } });
    }
    return Response.json({ id: 'mail-' + mail.length });
  });
  await verifySupportDeployment(origin, call);
  const cold = (await import('../worker/src/index.js?cold')).default;
  const health = new Request(origin + '/api/health');
  const readOnly = { ...env, DB: { prepare: env.DB.prepare } };
  assert.equal((await cold.fetch(health, readOnly, {})).status, 200);
  db.exec("INSERT INTO users (id, username, email, created_at) VALUES ('u','person','person@example.test','2026-01-01')");
  const now = Math.floor(Date.now() / 1000);
  function report(path, verified, body) {
    const claims = { sub: 'u', aud: 'fixture', iss: 'https://securetoken.google.com/fixture',
      iat: now, exp: now + 300, email: 'person@example.test', email_verified: verified };
    const data = [{ alg: 'RS256', kid: 'local' }, claims].map(o => Buffer.from(JSON.stringify(o)).toString('base64url')).join('.');
    const jwt = data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
    return call(origin + path, { method: 'POST', headers: { authorization: 'Bearer ' + jwt }, body: JSON.stringify(body) });
  }
  const result = await report('/report/problem', true, { type: 'broken', description: 'An old app report', email: 'ignored@example.test' });
  assert.equal(result.status, 200);
  const { id } = await result.json();
  assert.deepEqual(mail.map(m => m.to), [['esogramsupportapp@gmail.com'], ['person@example.test']]);
  assert.equal(mail[0].reply_to, 'person@example.test');
  assert.equal(db.prepare('SELECT topic FROM support_reports WHERE id=?').get(id).topic, 'broken');
  const status = () => db.prepare('SELECT * FROM support_email_notifications WHERE report_id=?').get(id);
  assert.equal(status().requester_email_id, 'mail-2');
  assert.equal((await report('/api/settings/report', false, { message: 'Unverified email test' })).status, 200);
  assert.equal(mail.length, 3);
  assert.equal(mail[2].reply_to, undefined);

  const body = JSON.stringify({ type: 'email.delivered', data: { email_id: 'mail-1' } });
  const signature = createHmac('sha256', secret).update('evt.' + now + '.' + body).digest('base64');
  const webhook = payload => call(origin + '/api/webhooks/resend', {
    method: 'POST', body: payload,
    headers: { 'svix-id': 'evt', 'svix-timestamp': String(now), 'svix-signature': 'v1,' + signature },
  });
  assert.equal((await webhook(body + ' ')).status, 400);
  assert.equal((await webhook(body)).status, 200);
  assert.equal(status().support_status, 'delivered');
  assert.equal(status().requester_status, 'delivered');
  assert.equal((await (await webhook(body)).json()).duplicate, true);
});

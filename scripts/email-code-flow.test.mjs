import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/src/index.js';

test('new account email confirmation code: register, send code, reject wrong code, confirm, then /api/me is verified', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const env = {
    FIREBASE_PROJECT_ID: 'fixture',
    RESEND_API_KEY: 'fixture',
    MAIL_FROM: 'sender@example.test',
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
      batch(items) {
        return Promise.all(items.map(i => (i.sql.startsWith('PRAGMA') ? i.all() : i.run())));
      },
    },
  };
  const origin = 'https://api.example.test';
  const call = (url, init) => worker.fetch(new Request(url, init), env, { waitUntil() {} });
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const mail = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).startsWith('https://www.googleapis.com/')) {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'local' }] });
    }
    assert.equal(url, 'https://api.resend.com/emails');
    mail.push(JSON.parse(init.body));
    return Response.json({ id: `mail-${mail.length}` });
  });

  // Initialize the Worker schema.
  assert.equal((await call(origin + '/api/health')).status, 200);

  const now = Math.floor(Date.now() / 1000);
  function token(verified = false) {
    const claims = {
      sub: 'uid-new', aud: 'fixture', iss: 'https://securetoken.google.com/fixture',
      iat: now, exp: now + 300, email: 'person@example.test', email_verified: verified,
    };
    const data = [{ alg: 'RS256', kid: 'local' }, claims]
      .map(o => Buffer.from(JSON.stringify(o)).toString('base64url')).join('.');
    return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
  }
  const request = (path, body, verified = false) => call(origin + path, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token(verified) },
    body: JSON.stringify(body),
  });
  const get = path => call(origin + path, {
    headers: { authorization: 'Bearer ' + token(false) },
  });

  const registered = await request('/api/auth/register', {
    username: 'new_person', display_name: 'New Person',
    birthday: '2000-01-01', gender: 'Prefer not to say',
  });
  assert.equal(registered.status, 201);
  const registeredUser = (await registered.json()).user;
  assert.equal(registeredUser.email_verified, 0);
  assert.equal(mail.length, 0, 'signup does not send a code behind the screen');

  assert.equal((await call(origin + '/api/verify/email/send', {
    method: 'POST', body: JSON.stringify({ email: 'person@example.test' }),
  })).status, 401, 'send needs a signed-in account');

  const sent = await request('/api/verify/email/send', { email: 'person@example.test' });
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), { sent: true, target: 'person@example.test' });
  assert.equal(mail.length, 1);
  assert.deepEqual(mail[0].to, ['person@example.test']);
  const match = String(mail[0].text).match(/Your Esogram code is (\d{6})/);
  assert.ok(match, 'email text contains a 6-digit code');
  const code = match[1];

  assert.equal((await request('/api/verify/email/send', { email: 'person@example.test' })).status, 429,
    'a second send inside one minute is throttled');

  const wrong = code === '000000' ? '111111' : '000000';
  const wrongResult = await request('/api/verify/email/check', { email: 'person@example.test', code: wrong });
  assert.equal(wrongResult.status, 400);
  assert.equal((await wrongResult.json()).error.code, 'code_wrong');
  assert.equal(db.prepare("SELECT email_verified FROM users WHERE id='uid-new'").get().email_verified, 0);

  const confirmed = await request('/api/verify/email/check', { email: 'person@example.test', code });
  assert.equal(confirmed.status, 200);
  assert.deepEqual(await confirmed.json(), { verified: true, target: 'person@example.test' });
  const row = db.prepare("SELECT email, verified_email, email_verified FROM users WHERE id='uid-new'").get();
  assert.equal(row.email, 'person@example.test');
  assert.equal(row.verified_email, 'person@example.test');
  assert.equal(row.email_verified, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM verification_codes WHERE user_id='uid-new'").get().total, 0);

  // Sign-in checks the Worker flag, even while the Firebase token still says unverified.
  const me = await get('/api/me');
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email_verified, 1);

  const replay = await request('/api/verify/email/check', { email: 'person@example.test', code });
  assert.equal(replay.status, 400);
  assert.equal((await replay.json()).error.code, 'code_missing');
});

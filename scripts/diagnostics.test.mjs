import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/src/index.js';

test('diagnostics upload stores a report and staff can read it back', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const env = {
    FIREBASE_PROJECT_ID: 'fixture',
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
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.startsWith('https://www.googleapis.com/')) {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'local' }] });
    }
    throw new Error('unexpected fetch ' + url);
  });

  // Anonymous upload: the owner may send a log after a crash before signing in.
  const payload = {
    report_id: 'DG-TEST1234',
    kind: 'freeze',
    created_at: '2026-12-22T10:00:00.000Z',
    duration_ms: 6400,
    message: 'Freeze on return_from_background: JS thread did not respond for 6400 ms',
    stack: 'Error: watchdog\n    at recordFreeze',
    screen: '/create/edit',
    app_version: '1.0.0 (1340)',
    android_version: '15',
    device_model: 'Pixel 7',
    memory_level: '210MB / 512MB',
    breadcrumbs: [{ at: '2026-12-22T09:59:59.000Z', action: 'editor_background' }],
    threads: 'main/JS thread: no heartbeat for 6400 ms',
  };
  const upload = await call(origin + '/api/diagnostics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.equal(upload.status, 200);
  assert.deepEqual(await upload.json(), { ok: true, report_id: 'DG-TEST1234', reportId: 'DG-TEST1234' });
  const row = db.prepare('SELECT * FROM app_diagnostics WHERE id=?').get('DG-TEST1234');
  assert.equal(row.kind, 'freeze');
  assert.equal(row.duration_ms, 6400);
  assert.equal(JSON.parse(row.log_json).message, payload.message);

  // A missing ID falls back to a generated DG- id.
  const auto = await call(origin + '/api/diagnostics', { method: 'POST', body: JSON.stringify({ kind: 'crash', stack: 'x' }) });
  assert.equal(auto.status, 200);
  const { reportId } = await auto.json();
  assert.match(reportId, /^DG-[A-F0-9]{8}$/);

  // Reading needs a signed-in staff account (the administrator).
  db.exec("INSERT INTO users (id, username, email, created_at) VALUES ('u','owner','davidelvisaghamomwan@gmail.com','2026-01-01')");
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: 'u', aud: 'fixture', iss: 'https://securetoken.google.com/fixture',
    iat: now, exp: now + 300, email: 'davidelvisaghamomwan@gmail.com', email_verified: true };
  const data = [{ alg: 'RS256', kid: 'local' }, claims].map(o => Buffer.from(JSON.stringify(o)).toString('base64url')).join('.');
  const jwt = data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
  const read = await call(origin + '/api/diagnostics/DG-TEST1234', { headers: { authorization: 'Bearer ' + jwt } });
  assert.equal(read.status, 200);
  const body = await read.json();
  assert.equal(body.report.message, payload.message);
  assert.equal(body.report.breadcrumbs[0].action, 'editor_background');
  const list = await call(origin + '/api/diagnostics', { headers: { authorization: 'Bearer ' + jwt } });
  assert.equal(list.status, 200);
  const { reports } = await list.json();
  assert.ok(reports.some((item) => item.id === 'DG-TEST1234'));
  // Anonymous read is refused.
  assert.equal((await call(origin + '/api/diagnostics/DG-TEST1234')).status, 401);
});

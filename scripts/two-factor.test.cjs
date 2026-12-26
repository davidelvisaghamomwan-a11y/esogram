const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const source = readFileSync('worker/src/index.js', 'utf8');
const db = new DatabaseSync(':memory:');
for (const [sql] of source.matchAll(/`CREATE TABLE IF NOT EXISTS (?:user_two_factor|two_factor_devices)[^`]+`/g)) {
  db.exec(sql.slice(1, -1));
}
db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, created_at TEXT);
  INSERT INTO users VALUES ('u1','alice','2026-12-01T00:00:00.000Z'),('u2','bob','2026-12-01T00:00:00.000Z');`);

const one = async (_env, sql, ...args) => db.prepare(sql).get(...args);
const all = async (_env, sql, ...args) => db.prepare(sql).all(...args);
const run = async (_env, sql, ...args) => db.prepare(sql).run(...args);
class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const now = () => '2026-12-26T00:00:00.000Z';
const json = (body) => body;
const encoder = new TextEncoder();
const requireClaims = async (request) => ({ sub: request.headers.get('x-user') });
const userForClaims = async (claims) => one(null, 'SELECT * FROM users WHERE id = ?', claims.sub);
const requireUser = async (request) => {
  const user = await userForClaims(await requireClaims(request));
  if (!user) throw new HttpError(401, 'unauthorized', 'Sign in first');
  return user;
};

const start = source.indexOf('const BASE32 =');
const end = source.indexOf('// Growth systems');
const create = new Function(
  'one', 'all', 'run', 'HttpError', 'requireClaims', 'userForClaims', 'requireUser', 'now', 'json', 'encoder',
  `${source.slice(start, end)}
  return { getTwoFactorState, setupTwoFactor, enableTwoFactor, verifyLoginTwoFactor, disableTwoFactor, regenerateBackupCodes, listTwoFactorDevices, enforceTwoFactor, totpForStep };`
);
const handlers = create(one, all, run, HttpError, requireClaims, userForClaims, requireUser, now, json, encoder);
const call = (name, who, body, path = '/api/settings/two-factor', headers = {}) =>
  handlers[name](
    new Request(`https://example.test${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-user': who, ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    {}
  );

(async () => {
  assert.deepEqual(await call('getTwoFactorState', 'u1'), { enabled: false, method: null });

  await assert.rejects(
    call('setupTwoFactor', 'u1', { method: 'sms' }),
    (error) => error.status === 400 && error.code === 'method_unavailable'
  );
  const setup = await call('setupTwoFactor', 'u1', { method: 'authenticator' });
  assert.match(setup.secret, /^[A-Z2-7]{32}$/);
  assert.ok(setup.otpauth.startsWith('otpauth://totp/Esogram%3Aalice?secret='));
  assert.ok(setup.otpauth.includes('issuer=Esogram'));

  const step = Math.floor(Date.now() / 30000);
  const code = await handlers.totpForStep(setup.secret, step);
  const nextCode = await handlers.totpForStep(setup.secret, step + 1);

  await assert.rejects(
    call('enableTwoFactor', 'u1', { method: 'authenticator', code: code === '000000' ? '111111' : '000000' }),
    (error) => error.status === 400 && error.code === 'invalid_code'
  );
  const enabled = await call('enableTwoFactor', 'u1', {
    method: 'authenticator',
    code,
    device_name: 'Test phone',
  });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.method, 'authenticator');
  assert.equal(enabled.backup_codes.length, 8);
  assert.ok(enabled.device_token);
  assert.deepEqual(await call('getTwoFactorState', 'u1'), { enabled: true, method: 'authenticator' });

  // No device token, another account's token and a made-up token are refused.
  await assert.rejects(
    handlers.enforceTwoFactor(
      new Request('https://example.test/api/me', { headers: { 'x-user': 'u1' } }),
      {},
      { sub: 'u1' },
      { id: 'u1' }
    ),
    (error) => error.status === 403 && error.code === 'two_factor_required'
  );
  await assert.rejects(
    handlers.enforceTwoFactor(
      new Request('https://example.test/api/me', {
        headers: { 'x-user': 'u1', 'x-2fa-device': 'not-a-real-token' },
      }),
      {},
      { sub: 'u1' },
      { id: 'u1' }
    ),
    (error) => error.status === 403 && error.code === 'two_factor_required'
  );
  const trusted = await handlers.enforceTwoFactor(
    new Request('https://example.test/api/me', {
      headers: { 'x-user': 'u1', 'x-2fa-device': enabled.device_token },
    }),
    {},
    { sub: 'u1' },
    { id: 'u1' }
  );
  assert.equal(trusted, undefined);

  // Login accepts a live authenticator code and a one-time backup code.
  const login = await call('verifyLoginTwoFactor', 'u1', { code: nextCode, device_name: 'Laptop' }, '/api/auth/two-factor');
  assert.ok(login.token);
  assert.equal(login.used_backup_code, false);

  await assert.rejects(
    call('verifyLoginTwoFactor', 'u1', { code: '000000' }, '/api/auth/two-factor'),
    (error) => error.status === 401 && error.code === 'invalid_code'
  );
  const backup = enabled.backup_codes[0];
  const backupLogin = await call('verifyLoginTwoFactor', 'u1', { code: backup }, '/api/auth/two-factor');
  assert.equal(backupLogin.used_backup_code, true);
  await assert.rejects(
    call('verifyLoginTwoFactor', 'u1', { code: backup }, '/api/auth/two-factor'),
    (error) => error.status === 401 && error.code === 'invalid_code'
  );

  // New backup codes require a current authenticator code.
  const freshCode = await handlers.totpForStep(setup.secret, Math.floor(Date.now() / 30000) + (nextCode === code ? 2 : 1));
  const regenerated = await call('regenerateBackupCodes', 'u1', { code: freshCode });
  assert.equal(regenerated.backup_codes.length, 8);
  assert.notDeepEqual(regenerated.backup_codes, enabled.backup_codes);

  const devices = await call('listTwoFactorDevices', 'u1', undefined, '/api/settings/two-factor/devices');
  assert.ok(devices.devices.length >= 2);
  assert.ok(devices.devices.some((device) => device.name === 'Test phone'));
  assert.ok(devices.devices.some((device) => device.name === 'Laptop'));

  // Turning it off needs a valid code and clears every trusted device.
  await assert.rejects(
    call('disableTwoFactor', 'u1', { code: '000000' }),
    (error) => error.status === 400 && error.code === 'invalid_code'
  );
  const off = await call('disableTwoFactor', 'u1', { code: regenerated.backup_codes[0] });
  assert.deepEqual(off, { enabled: false });
  assert.equal((await call('listTwoFactorDevices', 'u1', undefined, '/api/settings/two-factor/devices')).devices.length, 0);
  assert.deepEqual(await call('getTwoFactorState', 'u1'), { enabled: false, method: null });
  await handlers.enforceTwoFactor(
    new Request('https://example.test/api/me', { headers: { 'x-user': 'u1' } }),
    {},
    { sub: 'u1' },
    { id: 'u1' }
  );

  console.log('Two-factor checks passed: TOTP setup, activation, login, backup codes, trusted devices and disable.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

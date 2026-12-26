const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const code = ts.transpileModule(fs.readFileSync('lib/deletedApi.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const config = { isApiConfigured: true };
let request;
const api = { ApiError, apiRequest: (...args) => request(...args) };
const mod = { exports: {} };
new Function('require', 'module', 'exports', code)((id) => {
  if (id === '@/lib/api') return api;
  if (id === '@/lib/config') return config;
  if (id === '@/data/mockDeleted') return { demoDeletedInfo: (status, username) => ({ status, username }) };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);

const source = fs.readFileSync('worker/src/index.js', 'utf8');
const start = source.indexOf('async function deactivateMyAccount(');
const end = source.indexOf('\nasync function reactivateMyAccount(', start);
assert.ok(start >= 0 && end > start);
class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
let writes = 0;
let claims = {};
const authStart = source.indexOf('async function requireRecentAccountAuth(');
const authEnd = source.indexOf('\nasync function activeAccountEnforcement(', authStart);
assert.ok(authStart >= 0 && authEnd > authStart);
const requireRecentAccountAuth = new Function('requireClaims', 'HttpError',
  `${source.slice(authStart, authEnd)} return requireRecentAccountAuth;`)(async () => claims, HttpError);
const routes = new Function('requireRecentAccountAuth', 'requireIdentityUser', 'run', 'one', 'now', 'lifecyclePayload', 'json', 'HttpError',
  `${source.slice(start, end)} return { deactivateMyAccount, deleteMyAccount };`)(
  requireRecentAccountAuth,
  async () => ({ id: 'user-1', username: 'alice' }),
  async () => { writes++; }, async () => ({ username: 'alice' }), () => 'now',
  (_request, user) => user, (body) => body, HttpError,
);
const body = { username: 'alice', email: 'alice@example.test', reason: 'reason', typedConfirmation: 'DELETE' };

(async () => {
  for (const [client, status, route] of [
    [mod.exports.deactivateDeletedAccountRemote, 'deactivated', routes.deactivateMyAccount],
    [mod.exports.deleteDeletedAccountRemote, 'pending_deletion', routes.deleteMyAccount],
  ]) {
    config.isApiConfigured = false;
    assert.equal((await client(body)).ok, false, 'unconfigured API cannot report success');
    config.isApiConfigured = true;
    request = async () => { throw new ApiError(503, 'Server unavailable'); };
    assert.deepEqual(await client(body), { ok: false, message: 'Server unavailable', status: 503 });
    request = async () => ({ info: { username: 'other', status } });
    assert.equal((await client(body)).ok, false, 'a different account cannot be confirmed');
    request = async () => ({ info: { username: 'alice', status: 'active' } });
    assert.equal((await client(body)).ok, false, 'the server must confirm the requested state');
    request = async (_path, options) => {
      assert.ok(!Object.hasOwn(JSON.parse(options.body), 'password'), 'password must never reach the Worker');
      return { info: { username: 'alice', status } };
    };
    assert.equal((await client(body)).ok, true);

    writes = 0;
    const time = Math.floor(Date.now() / 1000);
    for (const value of [undefined, null, '123', NaN, time - 301, time + 61]) {
      claims = { auth_time: value };
      await assert.rejects(route({ json: async () => ({ confirmation: 'DELETE' }) }, {}), { status: 403, code: 'recent_login_required' });
      assert.equal(writes, 0, 'an old or invalid authentication must not mutate the account');
    }
    claims = { auth_time: time };
    await assert.rejects(route({ json: async () => ({ username: 'bob', confirmation: 'DELETE' }) }, {}), { status: 409, code: 'account_mismatch' });
    assert.equal(writes, 0, 'the Worker must not mutate a different account');
    await route({ json: async () => ({ username: 'ALICE', confirmation: 'DELETE' }) }, {});
    assert.equal(writes, 1);
    await route({ json: async () => ({ confirmation: 'DELETE' }) }, {});
    assert.equal(writes, 2, 'older callers without a username remain supported');
  }
  console.log('Account lifecycle actions require server confirmation and the intended account');
})().catch((error) => { console.error(error); process.exitCode = 1; });

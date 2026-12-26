const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const ts = require('typescript');
const appSdk = require('firebase/app');
const authSdk = require('../node_modules/@firebase/auth/dist/rn/index.js');

const now = Math.floor(Date.now() / 1000);
const jwt = (authTime) => `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'user-1', aud: 'synthetic-project', iss: 'https://securetoken.google.com/synthetic-project', iat: now, exp: now + 3600, auth_time: authTime })).toString('base64url')}.synthetic`;
let reauthAttempts = 0;
let refreshes = 0;
const server = http.createServer(async (request, response) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  let body;
  let status = 200;
  if (request.url.includes('accounts:signInWithPassword')) {
    const input = JSON.parse(raw);
    reauthAttempts++;
    if (input.password !== 'correct-password') {
      status = 400;
      body = { error: { code: 400, message: 'INVALID_PASSWORD' } };
    } else {
      body = { localId: 'user-1', email: 'alice@example.invalid', idToken: jwt(reauthAttempts === 1 ? now - 600 : now), refreshToken: 'synthetic-refresh', expiresIn: '3600', registered: true };
    }
  } else if (request.url.includes('accounts:lookup')) {
    body = { users: [{ localId: 'user-1', email: 'alice@example.invalid', providerUserInfo: [{ providerId: 'password', email: 'alice@example.invalid' }] }] };
  } else if (request.url.includes('/token')) {
    refreshes++;
    body = { access_token: jwt(now), id_token: jwt(now), expires_in: '3600', token_type: 'Bearer', refresh_token: 'synthetic-refresh', user_id: 'user-1', project_id: 'synthetic-project' };
  } else {
    status = 404;
    body = {};
  }
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
});

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const app = appSdk.initializeApp({ apiKey: 'synthetic-key', projectId: 'synthetic-project', appId: 'synthetic-app' }, 'account-reauth-test');
  const auth = authSdk.initializeAuth(app, { persistence: authSdk.inMemoryPersistence });
  authSdk.connectAuthEmulator(auth, `http://127.0.0.1:${server.address().port}`, { disableWarnings: true });
  try {
    await authSdk.signInWithEmailAndPassword(auth, 'alice@example.invalid', 'correct-password');
    const js = ts.transpileModule(fs.readFileSync('lib/accountReauthentication.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', js)((id) => {
      if (id === 'react') return {};
      if (id === 'react-native') return { Platform: { OS: 'android' } };
      if (id === 'firebase/auth') return authSdk;
      if (id === '@/lib/firebase') return { auth, authPersistenceReady: Promise.resolve() };
      if (id === '@/lib/facebookAuth') return {};
      if (id === '@/lib/googleSignIn') return {};
      throw new Error(`Unexpected import ${id}`);
    }, mod, mod.exports);
    const user = auth.currentUser;
    const claims = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    assert.equal(claims(await user.getIdToken()).auth_time, now - 600);
    assert.equal(mod.exports.accountAuthMethod(user), 'password');
    await assert.rejects(mod.exports.reauthenticateAccount(user, 'incorrect-password', () => {}), /Incorrect password/);
    assert.equal(refreshes, 0, 'a wrong password must not refresh the token');
    await mod.exports.reauthenticateAccount(user, 'correct-password', () => {});
    assert.equal(claims(await user.getIdToken()).auth_time, now);
    assert.equal(reauthAttempts, 3, 'initial login and both verification attempts reach Firebase');
    assert.equal(refreshes, 1, 'successful verification forces an ID token refresh');
    await authSdk.signOut(auth);
    await assert.rejects(mod.exports.reauthenticateAccount(user, 'correct-password', () => {}), /account changed/i);
  } finally {
    await appSdk.deleteApp(app);
    await new Promise((resolve) => server.close(resolve));
  }
  console.log('Firebase SDK rejects incorrect passwords and refreshes a verified session');
})().catch((error) => { console.error(error); server.close(); process.exitCode = 1; });

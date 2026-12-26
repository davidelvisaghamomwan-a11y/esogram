const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('lib/accountReauthentication.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function fixture(platform, providerId) {
  const events = [];
  const user = { uid: 'alice', email: null, providerData: [{ providerId }], getIdToken: async (force) => events.push(['refresh', force]) };
  const auth = { currentUser: user };
  class Provider { setCustomParameters() {} static credential(token) { return token; } }
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id === 'react') return {};
    if (id === 'react-native') return { Platform: { OS: platform } };
    if (id === 'firebase/auth') return { GoogleAuthProvider: Provider, FacebookAuthProvider: Provider,
      reauthenticateWithCredential: async (_user, credential) => events.push(['credential', credential]),
      reauthenticateWithPopup: async () => events.push(['popup']) };
    if (id === '@/lib/firebase') return { auth };
    if (id === '@/lib/facebookAuth') return { facebookAccessTokenFromResult: (result) => result.token ?? null, facebookAuthErrorMessage: () => null };
    if (id === '@/lib/googleSignIn') return { signOutGoogleNative: async () => events.push(['google-signout']), signInWithGoogleNative: async () => ({ status: 'success', idToken: 'google-token' }) };
    throw new Error(`Unexpected import ${id}`);
  }, mod, mod.exports);
  return { ...mod.exports, user, auth, events };
}

(async () => {
  for (const [platform, provider] of [['web', 'google.com'], ['web', 'facebook.com'], ['android', 'google.com'], ['android', 'facebook.com']]) {
    const f = fixture(platform, provider);
    await f.reauthenticateAccount(f.user, '', async () => ({ token: 'facebook-token' }));
    assert.ok(f.events.some((e) => e[0] === (platform === 'web' ? 'popup' : 'credential')));
    assert.deepEqual(f.events.at(-1), ['refresh', true]);
    if (platform === 'android' && provider === 'google.com') assert.deepEqual(f.events[0], ['google-signout']);
  }
  const cancelled = fixture('android', 'facebook.com');
  await assert.rejects(cancelled.reauthenticateAccount(cancelled.user, '', async () => ({})), /cancelled/i);
  assert.deepEqual(cancelled.events, []);
  const switched = fixture('android', 'facebook.com');
  await assert.rejects(switched.reauthenticateAccount(switched.user, '', async () => { switched.auth.currentUser = { uid: 'bob' }; return { token: 'token' }; }), /account changed/i);
  assert.ok(!switched.events.some((e) => e[0] === 'refresh'));
  const unsupported = fixture('android', 'other');
  await assert.rejects(unsupported.reauthenticateAccount(unsupported.user, '', async () => ({})), /cannot be verified/i);
  console.log('Social reauthentication handles web, native, cancellation and account changes');
})().catch((error) => { console.error(error); process.exitCode = 1; });

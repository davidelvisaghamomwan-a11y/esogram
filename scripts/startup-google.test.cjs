const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(file, dependencies) {
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  const mockRequire = (name) => {
    if (!(name in dependencies)) throw new Error(`Unexpected import: ${name}`);
    const dependency = dependencies[name];
    return typeof dependency === 'function' ? dependency() : dependency;
  };
  new Function('module', 'exports', 'require', js)(module, module.exports, mockRequire);
  return module.exports;
}

test('native startup does not load optional Google module and handles it missing', async () => {
  let imports = 0;
  const native = load('lib/googleSignIn.native.ts', {
    './config': { GOOGLE_WEB_CLIENT_ID: 'test-client' },
    '@react-native-google-signin/google-signin': () => { imports++; throw new Error('Native module missing'); },
  });
  assert.equal(imports, 0);
  assert.deepEqual(await native.signInWithGoogleNative(), {
    status: 'failed', message: 'Google sign-in is unavailable in this version of the app.',
  });
  await native.signOutGoogleNative();
  assert.equal(imports, 2);
});

test('native Google sign-in returns tokens and handles configuration failure', async () => {
  let configureCount = 0;
  let shouldFail = true;
  const google = {
    GoogleSignin: {
      configure(options) {
        configureCount++;
        assert.deepEqual(options, { webClientId: 'test-client', offlineAccess: false });
        if (shouldFail) throw new Error('Configuration failed');
      },
      async hasPlayServices() {},
      async signIn() { return { type: 'success', data: { idToken: 'test-token' } }; },
      async signOut() {},
    },
    isErrorWithCode: () => false,
    statusCodes: {},
  };
  const native = load('lib/googleSignIn.native.ts', {
    './config': { GOOGLE_WEB_CLIENT_ID: 'test-client' },
    '@react-native-google-signin/google-signin': google,
  });
  assert.deepEqual(await native.signInWithGoogleNative(), { status: 'failed', message: 'Configuration failed' });
  shouldFail = false;
  assert.deepEqual(await native.signInWithGoogleNative(), { status: 'success', idToken: 'test-token' });
  assert.deepEqual(await native.signInWithGoogleNative(), { status: 'success', idToken: 'test-token' });
  assert.equal(configureCount, 2);
});

test('native login does not load the web popup', async () => {
  const native = load('lib/googlePopup.native.ts', {});
  await assert.rejects(native.openGooglePopup({}), /unavailable on this device/);
});

test('web login uses Firebase popup and prompts for an account', async () => {
  let received, parameters;
  const scopes = [];
  class GoogleAuthProvider {
    addScope(value) { scopes.push(value); }
    setCustomParameters(value) { parameters = value; }
  }
  const result = { user: { uid: 'synthetic' } };
  const web = load('lib/googlePopup.ts', {
    'firebase/auth': { GoogleAuthProvider, signInWithPopup(auth, provider) { received = { auth, provider }; return Promise.resolve(result); } },
  });
  const auth = {};
  assert.equal(await web.openGooglePopup(auth), result);
  assert.equal(received.auth, auth);
  assert.ok(received.provider instanceof GoogleAuthProvider);
  assert.deepEqual(parameters, { prompt: 'select_account' });
  assert.deepEqual(scopes, ['email', 'openid']);
});

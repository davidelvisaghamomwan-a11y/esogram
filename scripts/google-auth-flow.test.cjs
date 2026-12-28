const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(file, mocks) {
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', js)(module, module.exports, (name) => {
    if (!(name in mocks)) throw Error(`Unexpected import: ${name}`);
    return mocks[name];
  });
  return module.exports;
}
function apiFixture() {
  const user = { uid: 'synthetic-user', displayName: 'Test user', photoURL: null };
  const auth = { currentUser: user };
  const state = { mode: 'existing', calls: [], popupCalls: 0, credentialCalls: 0 };
  const profile = { id: user.uid, username: 'example', avatar_key: null, avatar_url: null };
  const popup = async () => {
    state.popupCalls++;
    if (state.mode === 'cancelled') throw Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' });
    if (state.mode === 'disabled') throw Object.assign(new Error('disabled'), { code: 'auth/user-disabled' });
    if (state.mode === 'provider-off') throw Object.assign(new Error('disabled'), { code: 'auth/operation-not-allowed' });
    return { user };
  };
  class GoogleAuthProvider { static credential(idToken) { return { idToken }; } }
  const api = load('lib/api.ts', {
    '@/lib/profileGrid': {}, './feed': {}, '@/store/staffStore': {}, './abortable': load('lib/abortable.ts', {}),
    'firebase/auth': { GoogleAuthProvider, async signInWithCredential(_auth, credential) { state.credentialCalls++; assert.equal(credential.idToken, 'native-token'); return { user }; } },
    './firebase': { auth, authPersistenceReady: Promise.resolve(), prepareAuthForSignIn: async () => {} }, './googlePopup': { openGooglePopup: popup }, './googleSignIn': { signOutGoogleNative: async () => {} },
    './session': { loadSession: async () => 'synthetic-token' },
    './secureTokens': { getAuthSessionToken: async () => 'synthetic-user:session', getSecureToken: async () => null, setSecureToken: async () => true, deleteSecureToken: async () => {} },
    'expo-device': {}, 'react-native': { Platform: { OS: 'web' } },
    './media-auth': { setMediaAuthToken() {} }, './mocks': {},
    './config': { API_BASE_URL: 'https://api.example.test', isApiConfigured: true },
  });
  const fetch = async (url, init = {}) => {
    state.calls.push({ url, method: init.method || 'GET' });
    if (state.mode === 'missing') return Response.json({ error: { code: 'profile_missing', message: 'No profile' } }, { status: 404 });
    if (state.mode === 'restricted') return Response.json({ error: { code: 'account_disabled', message: 'Disabled' } }, { status: 403 });
    if (init.method === 'PATCH') return Response.json({ user: { ...profile, avatar_url: 'https://example.test/photo.jpg' } });
    return Response.json({ user: { ...profile, avatar_url: user.photoURL && state.calls.some(call => call.method === 'PATCH') ? 'https://example.test/photo.jpg' : null } });
  };
  return { api, state, user, fetch };
}

test('web popup resolves existing and new accounts without a second Firebase login', async () => {
  const fixture = apiFixture(); const previous = global.fetch; global.fetch = fixture.fetch;
  try {
    const existing = await fixture.api.signInWithGooglePopup();
    assert.equal(existing.profile.username, 'example');
    assert.equal(existing.displayName, 'Test user');
    assert.equal(fixture.state.credentialCalls, 0);
    fixture.state.mode = 'missing';
    assert.deepEqual(await fixture.api.signInWithGooglePopup(), { profile: null, displayName: 'Test user' });
    assert.equal(fixture.state.credentialCalls, 0);
  } finally { global.fetch = previous; }
});

test('web and native Google sign-in preserve profile-photo synchronization', async () => {
  const fixture = apiFixture(); const previous = global.fetch; global.fetch = fixture.fetch;
  try {
    fixture.user.photoURL = 'https://example.test/provider.jpg';
    assert.equal((await fixture.api.signInWithGooglePopup()).profile.avatar, 'https://example.test/photo.jpg');
    assert.equal(fixture.state.calls.filter(call => call.method === 'PATCH').length, 1);
    fixture.state.calls.length = 0;
    assert.equal((await fixture.api.signInWithGoogleIdToken('native-token')).profile.avatar, 'https://example.test/photo.jpg');
    assert.equal(fixture.state.credentialCalls, 1);
    assert.equal(fixture.state.calls.filter(call => call.method === 'PATCH').length, 1);
  } finally { global.fetch = previous; }
});

test('popup cancellation, disabled users and Worker restrictions preserve their codes', async () => {
  const fixture = apiFixture(); const previous = global.fetch; global.fetch = fixture.fetch;
  try {
    for (const [mode, code] of [['cancelled', 'auth/popup-closed-by-user'], ['disabled', 'account_disabled'], ['restricted', 'account_disabled']]) {
      fixture.state.mode = mode;
      await assert.rejects(fixture.api.signInWithGooglePopup(), (error) => error.code === code);
    }
    fixture.state.mode = 'provider-off';
    await assert.rejects(fixture.api.signInWithGooglePopup(), (error) => error.code === 'auth/operation-not-allowed' && error.message.includes('Google sign-in'));
  } finally { global.fetch = previous; }
});

function screenHandler(vars) {
  const source = fs.readFileSync('app/index.tsx', 'utf8');
  const file = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'onGoogleLoginPress') callback = node.initializer.getText(file);
    ts.forEachChild(node, find);
  }
  find(file); assert.ok(callback);
  const js = ts.transpileModule(`module.exports = ${callback};`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: null };
  new Function('module', ...Object.keys(vars), js)(module, ...Object.values(vars));
  return module.exports;
}
function screenFixture(os, result, nativeToken = 'native-token') {
  class ApiError extends Error { constructor(code) { super(code); this.code = code; } }
  const state = { errors: [], busy: [], routes: [], native: 0, popup: 0, redirect: 0, tokens: [] };
  const vars = {
    busy: false, googleBusy: false, setError: v => state.errors.push(v), setGoogleBusy: v => state.busy.push(v),
    isGoogleConfigured: true, isFirebaseConfigured: true, Platform: { OS: os }, ApiError, identifier: '',
    captureActiveAccountAuth: async () => {}, rememberAccountProfile: async () => true,
    router: { replace: value => state.routes.push(value) }, openDisabledPage: () => false,
    signInWithGooglePopup: async () => { state.popup++; if (typeof result === 'string') throw new ApiError(result); return result; },
    beginGoogleRedirectSignIn: async () => { state.redirect++; if (result === 'redirect-failed') throw new Error('redirect failed'); },
    signInWithGoogleNative: async () => { state.native++; return { status: 'success', idToken: nativeToken }; },
    signInWithGoogleIdToken: async token => { state.tokens.push(token); return result; },
  };
  return { run: screenHandler(vars), state, ApiError };
}

test('login screen routes existing and new users and leaves native sign-in intact', async () => {
  const existing = screenFixture('web', { profile: { id: 'u' }, displayName: 'User' });
  await existing.run(); assert.equal(existing.state.redirect, 1); assert.deepEqual(existing.state.routes, []); assert.equal(existing.state.native, 0);
  const fresh = screenFixture('web', { profile: null, displayName: 'New' });
  await fresh.run(); assert.equal(fresh.state.redirect, 1); assert.deepEqual(fresh.state.routes, []);
  const native = screenFixture('android', { profile: { id: 'u' }, displayName: 'User' });
  await native.run(); assert.deepEqual(native.state.tokens, ['native-token']); assert.equal(native.state.popup, 0); assert.deepEqual(native.state.routes, ['/home']);
  const noToken = screenFixture('android', null, '');
  await noToken.run(); assert.deepEqual(noToken.state.tokens, []); assert.equal(noToken.state.errors.at(-1), 'Google did not return an ID token.');
});

test('web login starts the full-page Google redirect and restores busy state', async () => {
  const fixture = screenFixture('web', { profile: { id: 'u' } });
  await fixture.run();
  assert.equal(fixture.state.redirect, 1);
  assert.equal(fixture.state.popup, 0);
  assert.deepEqual(fixture.state.busy, [true, false]);
  assert.deepEqual(fixture.state.errors, ['']);

  const failed = screenFixture('web', 'redirect-failed');
  await failed.run();
  assert.equal(failed.state.redirect, 1);
  assert.deepEqual(failed.state.busy, [true, false]);
  assert.deepEqual(failed.state.errors, ['', 'redirect failed']);
});

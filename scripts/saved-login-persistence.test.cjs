const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('lib/firebase.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const values = new Map([['esogram.device.saved-login.v1', 'false']]);
let failPreference = false;
let failProtectedStorage = false;
let failLocalPersistence = false;
const current = { currentUser: null, authStateReady: async () => {} };
const changes = [];
const native = { kind: 'secure-local' };
const memory = { kind: 'memory' };
const protectedValues = new Map();
const sdk = {
  getReactNativePersistence: () => native,
  initializeAuth: () => current,
  inMemoryPersistence: memory,
  browserLocalPersistence: { kind: 'web-local' },
  browserSessionPersistence: { kind: 'web-session' },
  setPersistence: async (_auth, persistence) => {
    changes.push(persistence.kind);
    if (failLocalPersistence && persistence === native) throw new Error('persistence failed');
  },
  signOut: async () => { current.currentUser = null; },
};
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { if (failPreference) throw new Error('disk unavailable'); values.set(key, value); },
  } };
  if (id === 'firebase/app') return { getApp: () => ({}), getApps: () => [], initializeApp: () => ({}) };
  if (id === 'firebase/auth') return sdk;
  if (id === 'react-native') return { Platform: { OS: 'android' } };
  if (id === './accountAuth') return { purgeDisabledAccountCredentials: async () => {}, transitionAccountPersistence: async (_enabled, commit) => commit() };
  if (id === './config') return { FIREBASE_CONFIG: {}, isFirebaseConfigured: true };
  if (id === './secureAuthStorage') return { secureAuthStorage: {
    setItem: async (key, value) => { if (failProtectedStorage) throw new Error('Keychain unavailable'); protectedValues.set(key, value); },
    getItem: async (key) => protectedValues.get(key) ?? null,
    removeItem: async (key) => { protectedValues.delete(key); },
  } };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);

(async () => {
  const api = mod.exports;
  await api.authPersistenceReady;
  assert.deepEqual(changes, ['memory'], 'a disabled preference uses an in-memory session at startup');
  await api.setSavedLoginEnabled(true);
  assert.equal(await api.savedLoginEnabled(), true);
  assert.equal(changes.at(-1), 'secure-local');
  failPreference = true;
  await assert.rejects(api.setSavedLoginEnabled(false), /disk unavailable/);
  assert.equal(await api.savedLoginEnabled(), true);
  assert.deepEqual(changes.slice(-2), ['memory', 'secure-local'], 'a failed preference write restores the previous mode');
  failPreference = false;
  await api.setSavedLoginEnabled(false);
  assert.equal(await api.savedLoginEnabled(), false);
  assert.equal(changes.at(-1), 'memory');
  failProtectedStorage = true;
  await assert.rejects(api.setSavedLoginEnabled(true), /Secure login storage is unavailable/);
  assert.equal(await api.savedLoginEnabled(), false, 'unavailable secure storage cannot enable saved login');
  failProtectedStorage = false;
  failLocalPersistence = true;
  await assert.rejects(api.setSavedLoginEnabled(true), /persistence failed/);
  assert.equal(await api.savedLoginEnabled(), false, 'a failed migration rolls back the preference');
  failLocalPersistence = false;
  await api.setSavedLoginEnabled(true);
  await api.useTemporaryLoginPersistence();
  assert.equal(changes.at(-1), 'memory', 'biometric login starts without persisting the session');
  current.currentUser = { uid: 'alice' };
  await assert.rejects(api.restoreSavedLoginPersistence('bob'), /Account changed/);
  await api.restoreSavedLoginPersistence('alice');
  assert.equal(changes.at(-1), 'secure-local', 'a verified account can restore its saved-login preference');
  // A web bundle must not select the native SecureStore adapter even if the SDK exposes it.
  const web = { exports: {} };
  const webAuth = { currentUser: null, authStateReady: async () => {} };
  let nativeAdapterCalls = 0;
  const webSdk = { ...sdk, getReactNativePersistence: () => { nativeAdapterCalls++; return native; }, getAuth: () => webAuth };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null } };
    if (id === 'firebase/app') return { getApp: () => ({}), getApps: () => [], initializeApp: () => ({}) };
    if (id === 'firebase/auth') return webSdk;
    if (id === 'react-native') return { Platform: { OS: 'web' } };
    if (id === './config') return { FIREBASE_CONFIG: {}, isFirebaseConfigured: true };
    if (id === './secureAuthStorage') return { secureAuthStorage: {} };
    throw new Error(`Unexpected import ${id}`);
  }, web, web.exports);
  await web.exports.authPersistenceReady;
  assert.equal(web.exports.auth, webAuth);
  assert.equal(nativeAdapterCalls, 0, 'web uses Firebase browser persistence');
  console.log('Saved login changes Firebase persistence and rolls back on failure');
})().catch((error) => { console.error(error); process.exitCode = 1; });

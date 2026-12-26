const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('store/settingsStore.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const auth = { currentUser: { uid: 'first' } };
let revoke;
const settingsApi = { logOutOtherDevices: () => revoke() };
const moduleMock = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'zustand') return require(id);
  if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: { setItem: async () => {} } };
  if (id === 'firebase/auth') return { onAuthStateChanged: () => {} };
  if (id === '@/lib/firebase') return { auth };
  if (id === '@/lib/settingsData') return { STORAGE_CATEGORIES: [] };
  if (id === '@/lib/settingsApi') return settingsApi;
  if (id === '@/lib/config') return { isApiConfigured: true };
  if (id === '@/lib/storyApi') return {};
  if (id === '@/store/profileStore') return {};
  throw new Error(`Unexpected import ${id}`);
}, moduleMock, moduleMock.exports);

const store = moduleMock.exports.useSettingsStore;
const devices = [{ id: 'current', current: true }, { id: 'other', current: false }];

(async () => {
  store.setState({ devices });
  let resolve;
  revoke = () => new Promise((done) => { resolve = done; });
  let pending = store.getState().logoutOtherDevices();
  assert.deepEqual(store.getState().devices, devices, 'devices stay visible while the server is processing');
  resolve({ ok: false, offline: true, message: 'Network unavailable' });
  assert.deepEqual(await pending, { ok: false, offline: true, message: 'Network unavailable' });
  assert.deepEqual(store.getState().devices, devices, 'a failed request must not claim sessions were revoked');

  pending = store.getState().logoutOtherDevices();
  resolve({ ok: true });
  assert.deepEqual(await pending, { ok: true });
  assert.deepEqual(store.getState().devices, [devices[0]], 'successful revocation removes other sessions');

  store.setState({ devices });
  pending = store.getState().logoutOtherDevices();
  auth.currentUser = { uid: 'second' };
  resolve({ ok: true });
  assert.equal((await pending).ok, false);
  assert.deepEqual(store.getState().devices, devices, 'a late response must not update another account');
  console.log('Session revocation waits for the server and respects account changes');
})().catch((error) => { console.error(error); process.exitCode = 1; });

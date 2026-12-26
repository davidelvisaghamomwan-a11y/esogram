const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('lib/biometricLogin.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const local = new Map();
const secure = new Map();
const apps = [];
const mainAuth = { currentUser: { uid: 'alice' } };
let cancelUnlock = false;
let hardware = true;
let revoked = false;
let failMarkerRemoval = false;
const fakeUser = (uid) => ({ uid, getIdToken: async () => {
  if (revoked) throw new Error('Credential revoked');
  return 'synthetic-id-token';
} });
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
    getItem: async (key) => local.get(key) ?? null,
    setItem: async (key, value) => { local.set(key, value); },
    removeItem: async (key) => { if (failMarkerRemoval) throw new Error('storage unavailable'); local.delete(key); },
  } };
  if (id === 'expo-local-authentication') return {
    hasHardwareAsync: async () => hardware,
    isEnrolledAsync: async () => true,
    authenticateAsync: async () => ({ success: true }),
  };
  if (id === 'expo-secure-store') return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    canUseBiometricAuthentication: () => hardware,
    setItemAsync: async (key, value, options) => { assert.equal(options.requireAuthentication, true); secure.set(key, value); },
    getItemAsync: async (key, options) => {
      assert.equal(options.requireAuthentication, true);
      if (cancelUnlock) throw new Error('Authentication cancelled');
      return secure.get(key) ?? null;
    },
    deleteItemAsync: async (key) => { secure.delete(key); },
  };
  if (id === 'firebase/app') return {
    getApps: () => apps,
    initializeApp: (_config, name) => { const app = { name }; apps.push(app); return app; },
    deleteApp: async (app) => { apps.splice(apps.indexOf(app), 1); },
  };
  if (id === 'firebase/auth') return {
    initializeAuth: (_app, { persistence }) => ({
      currentUser: null,
      storage: persistence,
      async authStateReady() {
        const raw = await this.storage.getItem('firebase-user');
        this.currentUser = raw ? fakeUser(JSON.parse(raw).uid) : null;
      },
    }),
    updateCurrentUser: async (instance, user) => {
      instance.currentUser = user;
      if (instance.storage) await instance.storage.setItem('firebase-user', JSON.stringify({ uid: user.uid, refreshToken: 'synthetic-credential' }));
    },
  };
  if (id === 'react-native') return { Platform: { OS: 'android' } };
  if (id === '@/lib/config') return { FIREBASE_CONFIG: {} };
  if (id === '@/lib/firebase') return { auth: mainAuth, authPersistenceReady: Promise.resolve(), nativePersistenceFor: (storage) => storage, useTemporaryLoginPersistence: async () => {} };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);

(async () => {
  const api = mod.exports;
  hardware = false;
  await assert.rejects(api.enableBiometricLogin(), /Set up/);
  assert.equal(await api.biometricLoginEnabled(), false);
  hardware = true;
  await api.enableBiometricLogin();
  assert.equal(await api.biometricLoginEnabled(), true);
  assert.ok(!JSON.stringify([...local]).includes('synthetic-credential'), 'the credential is never saved in AsyncStorage');
  mainAuth.currentUser = null; // Ordinary logout keeps the protected credential.
  cancelUnlock = true;
  await assert.rejects(api.signInWithBiometrics(), /cancelled/);
  assert.equal(mainAuth.currentUser, null, 'cancelling biometrics does not sign in');
  cancelUnlock = false;
  revoked = true;
  await assert.rejects(api.signInWithBiometrics(), /revoked/);
  assert.equal(mainAuth.currentUser, null, 'a revoked credential must not restore the account');
  revoked = false;
  await api.signInWithBiometrics();
  assert.equal(mainAuth.currentUser.uid, 'alice', 'biometric unlock restores the saved account');
  assert.equal(apps.length, 0, 'temporary Firebase apps are removed');
  await api.clearBiometricLoginAfterAccountRemoval('bob');
  assert.equal(secure.size, 1, 'removing another account keeps the protected credential');
  assert.equal(await api.biometricLoginEnabled(), true);
  failMarkerRemoval = true;
  await assert.rejects(api.clearBiometricLoginAfterAccountRemoval(), /Could not remove/);
  assert.equal(secure.size, 0, 'account removal attempts to delete the protected credential even when the marker fails');
  failMarkerRemoval = false;
  await api.disableBiometricLogin();
  assert.equal(await api.biometricLoginEnabled(), false);
  assert.equal(secure.size, 0, 'turning off biometrics deletes the protected credential');
  console.log('Biometric login retains only a protected credential and honors cancellation');
})().catch((error) => { console.error(error); process.exitCode = 1; });

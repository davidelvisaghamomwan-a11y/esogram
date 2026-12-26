const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const crypto = require('node:crypto');
const ts = require('typescript');
const appSdk = require('firebase/app');
const authSdk = require('../node_modules/@firebase/auth/dist/rn/index.js');

const jwt = (payload) => `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.synthetic`;
const time = Math.floor(Date.now() / 1000);
const token = jwt({ sub: 'synthetic-user', aud: 'synthetic-project', iss: 'https://securetoken.google.com/synthetic-project', iat: time, exp: time + 3600, auth_time: time });
const server = http.createServer((request, response) => {
  request.resume();
  let body;
  if (request.url.includes('accounts:signInWithPassword')) {
    body = { localId: 'synthetic-user', email: 'test@example.invalid', idToken: token, refreshToken: 'synthetic-refresh', expiresIn: '3600', registered: true };
  } else if (request.url.includes('accounts:lookup')) {
    body = { users: [{ localId: 'synthetic-user', email: 'test@example.invalid', emailVerified: true, providerUserInfo: [{ providerId: 'password', email: 'test@example.invalid' }] }] };
  } else if (request.url.includes('/token')) {
    body = { access_token: token, id_token: token, expires_in: '3600', token_type: 'Bearer', refresh_token: 'synthetic-refresh', user_id: 'synthetic-user', project_id: 'synthetic-project' };
  } else {
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end('{}');
    return;
  }
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
});

function memoryStorage() {
  const values = new Map();
  return {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async (key) => { values.delete(key); },
    snapshot: () => [...values.values()],
  };
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const emulatorUrl = `http://127.0.0.1:${server.address().port}`;
  const config = { apiKey: 'synthetic-key', authDomain: 'synthetic.invalid', projectId: 'synthetic-project', appId: 'synthetic-app' };
  const primaryApp = appSdk.initializeApp(config, 'biometric-test-primary');
  const primaryStorage = memoryStorage();
  const primary = authSdk.initializeAuth(primaryApp, { persistence: authSdk.getReactNativePersistence(primaryStorage) });
  authSdk.connectAuthEmulator(primary, emulatorUrl, { disableWarnings: true });
  try {
    await authSdk.signInWithEmailAndPassword(primary, 'test@example.invalid', 'synthetic-password');
    const local = new Map();
    const secure = new Map();
    const js = ts.transpileModule(fs.readFileSync('lib/biometricLogin.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', js)((id) => {
      if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
        getItem: async (key) => local.get(key) ?? null,
        setItem: async (key, value) => { local.set(key, value); },
        removeItem: async (key) => { local.delete(key); },
      } };
      if (id === 'expo-local-authentication') return { hasHardwareAsync: async () => true, isEnrolledAsync: async () => true, authenticateAsync: async () => ({ success: true }) };
      if (id === 'expo-secure-store') return {
        WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
        canUseBiometricAuthentication: () => true,
        setItemAsync: async (key, value, options) => { assert.equal(options.requireAuthentication, true); secure.set(key, value); },
        getItemAsync: async (key, options) => { assert.equal(options.requireAuthentication, true); return secure.get(key) ?? null; },
        deleteItemAsync: async (key) => { secure.delete(key); },
      };
      if (id === 'firebase/app') return appSdk;
      if (id === 'firebase/auth') return { ...authSdk, initializeAuth: (app, options) => {
        const instance = authSdk.initializeAuth(app, options);
        authSdk.connectAuthEmulator(instance, emulatorUrl, { disableWarnings: true });
        return instance;
      } };
      if (id === 'react-native') return { Platform: { OS: 'android' } };
      if (id === '@/lib/config') return { FIREBASE_CONFIG: config };
      if (id === '@/lib/firebase') return { auth: primary, authPersistenceReady: Promise.resolve(), nativePersistenceFor: authSdk.getReactNativePersistence, useTemporaryLoginPersistence: async () => authSdk.setPersistence(primary, authSdk.inMemoryPersistence) };
      throw new Error(`Unexpected import ${id}`);
    }, mod, mod.exports);

    await mod.exports.enableBiometricLogin();
    await authSdk.signOut(primary);
    assert.equal(primary.currentUser, null);
    await mod.exports.signInWithBiometrics();
    assert.equal(primary.currentUser?.uid, 'synthetic-user');
    assert.ok(!JSON.stringify(primaryStorage.snapshot()).includes('synthetic-refresh'), 'an unconfirmed biometric session stays in memory');
    await authSdk.setPersistence(primary, authSdk.getReactNativePersistence(primaryStorage));
    assert.ok(JSON.stringify(primaryStorage.snapshot()).includes('synthetic-refresh'), 'a confirmed session can be persisted');
    assert.ok(!JSON.stringify([...local]).includes('synthetic-refresh'));
    await mod.exports.disableBiometricLogin();
    assert.equal(secure.size, 0);
    console.log('Biometric vault restores a signed-out user with the Firebase React Native SDK');

    // Start with an existing Firebase AsyncStorage session, then verify migration
    // and turning off persistence with the actual React Native SDK adapter.
    const oldValues = new Map();
    const keychain = new Map();
    const oldStorage = {
      getItem: async (key) => oldValues.get(key) ?? null,
      setItem: async (key, value) => { oldValues.set(key, value); },
      removeItem: async (key) => { oldValues.delete(key); },
    };
    const storageJs = ts.transpileModule(fs.readFileSync('lib/secureAuthStorage.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const storageMod = { exports: {} };
    new Function('require', 'module', 'exports', storageJs)((id) => {
      if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: oldStorage };
      if (id === 'expo-crypto') return { CryptoDigestAlgorithm: { SHA256: 'sha256' }, digestStringAsync: async (_a, value) => crypto.createHash('sha256').update(value).digest('hex'), randomUUID: () => crypto.randomUUID() };
      if (id === 'expo-secure-store') return {
        AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
        getItemAsync: async (key) => keychain.get(key) ?? null,
        setItemAsync: async (key, value) => { keychain.set(key, value); },
        deleteItemAsync: async (key) => { keychain.delete(key); },
      };
      throw new Error(`Unexpected import ${id}`);
    }, storageMod, storageMod.exports);
    const name = 'secure-login-test';
    let savedApp = appSdk.initializeApp(config, name);
    let savedAuth = authSdk.initializeAuth(savedApp, { persistence: authSdk.getReactNativePersistence(oldStorage) });
    authSdk.connectAuthEmulator(savedAuth, emulatorUrl, { disableWarnings: true });
    try {
      await authSdk.signInWithEmailAndPassword(savedAuth, 'test@example.invalid', 'synthetic-password');
      assert.ok(JSON.stringify([...oldValues]).includes('synthetic-refresh'));
      await appSdk.deleteApp(savedApp);
      savedApp = appSdk.initializeApp(config, name);
      savedAuth = authSdk.initializeAuth(savedApp, { persistence: authSdk.getReactNativePersistence(storageMod.exports.secureAuthStorage) });
      authSdk.connectAuthEmulator(savedAuth, emulatorUrl, { disableWarnings: true });
      await savedAuth.authStateReady();
      assert.equal(savedAuth.currentUser?.uid, 'synthetic-user', 'an existing session migrates to protected storage');
      assert.ok(!JSON.stringify([...oldValues]).includes('synthetic-refresh'));
      await authSdk.setPersistence(savedAuth, authSdk.inMemoryPersistence);
      assert.equal(savedAuth.currentUser?.uid, 'synthetic-user', 'turning off saved login keeps the current session');
      await appSdk.deleteApp(savedApp);
      savedApp = appSdk.initializeApp(config, name);
      savedAuth = authSdk.initializeAuth(savedApp, { persistence: authSdk.getReactNativePersistence(storageMod.exports.secureAuthStorage) });
      authSdk.connectAuthEmulator(savedAuth, emulatorUrl, { disableWarnings: true });
      await savedAuth.authStateReady();
      assert.equal(savedAuth.currentUser, null, 'a session with saved login off does not survive restart');
      await authSdk.signInWithEmailAndPassword(savedAuth, 'test@example.invalid', 'synthetic-password');
      await appSdk.deleteApp(savedApp);
      oldValues.set('esogram.device.saved-login.v1', 'false');
      savedApp = appSdk.initializeApp(config, name);
      savedAuth = authSdk.initializeAuth(savedApp, { persistence: authSdk.getReactNativePersistence(storageMod.exports.secureAuthStorage) });
      authSdk.connectAuthEmulator(savedAuth, emulatorUrl, { disableWarnings: true });
      await savedAuth.authStateReady();
      assert.equal(savedAuth.currentUser, null, 'a stale stored session is not restored when saved login is off');
      console.log('Firebase SDK migrates and clears persisted sessions correctly');
    } finally {
      await appSdk.deleteApp(savedApp);
    }
  } finally {
    await appSdk.deleteApp(primaryApp);
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => { console.error(error); server.close(); process.exitCode = 1; });

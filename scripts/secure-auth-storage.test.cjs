const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('lib/secureAuthStorage.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const legacy = new Map();
const secure = new Map();
let failWrite = false;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
    getItem: async (key) => legacy.get(key) ?? null,
    removeItem: async (key) => { legacy.delete(key); },
  } };
  if (id === 'expo-crypto') return {
    CryptoDigestAlgorithm: { SHA256: 'sha256' },
    digestStringAsync: async (_algorithm, value) => crypto.createHash('sha256').update(value).digest('hex'),
    randomUUID: () => crypto.randomUUID(),
  };
  if (id === 'expo-secure-store') return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
    getItemAsync: async (key) => secure.get(key) ?? null,
    setItemAsync: async (key, value) => {
      if (failWrite && !key.endsWith('.manifest')) throw new Error('storage unavailable');
      assert.ok(Buffer.byteLength(value) <= 2048, 'each Keychain item fits within the recommended size');
      secure.set(key, value);
    },
    deleteItemAsync: async (key) => { secure.delete(key); },
  };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);

(async () => {
  const storage = mod.exports.secureAuthStorage;
  const key = 'firebase:authUser:test';
  legacy.set(key, 'existing session');
  assert.equal(await storage.getItem(key), 'existing session');
  assert.equal(legacy.has(key), false, 'a migrated session is removed from AsyncStorage');
  assert.ok(![...secure.values()].includes(key), 'the storage key is not used as a credential');
  const large = '🙂'.repeat(1300) + 'end';
  await storage.setItem(key, large);
  assert.equal(await storage.getItem(key), large, 'large Unicode sessions round-trip');
  legacy.set('esogram.device.saved-login.v1', 'false');
  assert.equal(await storage.getItem(key), null, 'disabled saved login cannot restore stale credentials');
  legacy.set('esogram.device.saved-login.v1', 'true');
  assert.equal(await storage.getItem(key), large);
  failWrite = true;
  await assert.rejects(storage.setItem(key, 'new session'), /storage unavailable/);
  failWrite = false;
  assert.equal(await storage.getItem(key), large, 'a failed update leaves the previous session intact');
  await storage.removeItem(key);
  assert.equal(await storage.getItem(key), null, 'sign-out removes the saved session');
  console.log('Firebase session storage migrates, protects and removes saved sessions');
})().catch((error) => { console.error(error); process.exitCode = 1; });

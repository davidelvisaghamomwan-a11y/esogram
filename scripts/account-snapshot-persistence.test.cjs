const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('lib/accountAuth.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const ordinary = new Map();
const protectedStore = new Map();
let enabled = true;
let failDelete = false;
let failWrite = false;
let serverToken = 'alice:session';
const auth = { currentUser: { uid: 'alice', toJSON: () => ({ uid: 'alice' }) } };
ordinary.set('instaclone.accounts.v1', JSON.stringify({ accounts: [{ id: 'alice' }, { id: 'bob' }] }));
const storage = {
  getItem: async (key) => ordinary.get(key) ?? null,
  setItem: async (key, value) => { ordinary.set(key, value); },
  removeItem: async (key) => { ordinary.delete(key); },
};
const secure = {
  isAvailableAsync: async () => true,
  getItemAsync: async (key) => protectedStore.get(key) ?? null,
  setItemAsync: async (key, value) => { protectedStore.set(key, value); },
  deleteItemAsync: async (key) => { if (failDelete) throw new Error('storage unavailable'); protectedStore.delete(key); },
};
function load() {
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: storage };
    if (id === 'expo-secure-store') return secure;
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'firebase/auth') return { signOut: async () => {}, updateCurrentUser: async (_auth, user) => { auth.currentUser = user; } };
    if (id === '@firebase/auth/internal') return { UserImpl: { _fromJSON: (_auth, value) => value } };
    if (id === './secureAuthStorage') return { secureAuthStorage: {
      getItem: async (key) => protectedStore.get(`new.${key}`) ?? null,
      setItem: async (key, value) => { if (failWrite) throw new Error('secure write failed'); protectedStore.set(`new.${key}`, value); },
      removeItem: async (key) => { if (failDelete) throw new Error('storage unavailable'); protectedStore.delete(`new.${key}`); },
    } };
    if (id === './firebase') return { auth, savedLoginEnabled: async () => enabled };
    if (id === './secureTokens') return {
      getAuthSessionToken: async () => serverToken,
      setAuthSessionToken: async (value) => { serverToken = value; },
      deleteAuthSessionToken: async () => { serverToken = null; },
    };
    throw new Error(`Unexpected import ${id}`);
  }, module, module.exports);
  return module.exports;
}
(async () => {
  let accounts = load();
  assert.equal(await accounts.saveCurrentAuthForAccount('alice'), true);
  auth.currentUser = { uid: 'bob', toJSON: () => ({ uid: 'bob' }) };
  serverToken = 'bob:session';
  assert.equal(await accounts.saveCurrentAuthForAccount('bob'), true);
  await assert.rejects(accounts.transitionAccountPersistence(false, async () => { throw new Error('preference failed'); }), /preference failed/);
  assert.equal((await accounts.readFirebaseSnapshot('alice')).uid, 'alice');
  await accounts.transitionAccountPersistence(false, async () => { enabled = false; });
  assert.equal(protectedStore.size, 0, 'disabling removes both accounts from persistent secure storage');
  assert.equal((await accounts.readFirebaseSnapshot('alice')).uid, 'alice', 'other accounts remain available during this session');
  assert.equal(await accounts.activateAccountAuth('alice'), true);
  assert.equal(auth.currentUser.uid, 'alice');
  assert.equal(serverToken, 'alice:session');
  await accounts.transitionAccountPersistence(true, async () => { enabled = true; });
  accounts = load();
  assert.equal((await accounts.readFirebaseSnapshot('bob')).uid, 'bob', 'reenabling preserves accounts across restart');
  await accounts.transitionAccountPersistence(false, async () => { enabled = false; });
  accounts = load();
  assert.equal(await accounts.readFirebaseSnapshot('alice'), null, 'disabled snapshots do not survive restart');
  // An interrupted erase must be retried before stale credentials can be reused.
  protectedStore.set('account.firebase.alice', JSON.stringify({ uid: 'alice', user: { uid: 'alice' } }));
  failDelete = true;
  await assert.rejects(accounts.purgeDisabledAccountCredentials(), /storage unavailable/);
  assert.equal(await accounts.readFirebaseSnapshot('alice'), null);
  failDelete = false;
  await accounts.purgeDisabledAccountCredentials();
  assert.equal(protectedStore.size, 0);
  auth.currentUser = { uid: 'alice', toJSON: () => ({ uid: 'alice' }) };
  serverToken = 'alice:session';
  await accounts.saveCurrentAuthForAccount('alice');
  failWrite = true;
  await assert.rejects(accounts.transitionAccountPersistence(true, async () => { enabled = true; }), /Could not save account credentials/);
  assert.equal(enabled, false, 'a failed secure write cannot enable persistence');
  assert.equal((await accounts.readFirebaseSnapshot('alice')).uid, 'alice');
  assert.equal(ordinary.has('instaclone.account.firebase.alice'), false, 'native Firebase credentials never fall back to ordinary storage');
  failWrite = false;
  await accounts.transitionAccountPersistence(true, async () => { enabled = true; });
  let release;
  let entered;
  const enteredCommit = new Promise((resolve) => { entered = resolve; });
  const disabling = accounts.transitionAccountPersistence(false, async () => {
    enabled = false;
    entered();
    await new Promise((resolve) => { release = resolve; });
  });
  await enteredCommit;
  auth.currentUser = { uid: 'bob', toJSON: () => ({ uid: 'bob', version: 2 }) };
  serverToken = 'bob:session';
  const saving = accounts.saveCurrentAuthForAccount('bob');
  release();
  await disabling;
  await saving;
  assert.equal((await accounts.readFirebaseSnapshot('bob')).user.version, 2, 'an account write waits until the setting change completes');
  assert.equal(protectedStore.size, 0, 'concurrent writes cannot persist while saving is disabled');
  accounts = load();
  assert.equal(await accounts.readFirebaseSnapshot('bob'), null);
  enabled = true;
  ordinary.set('instaclone.account.firebase.alice', JSON.stringify({ uid: 'alice', user: { uid: 'alice' } }));
  assert.equal((await accounts.readFirebaseSnapshot('alice')).uid, 'alice');
  assert.equal(ordinary.has('instaclone.account.firebase.alice'), false, 'legacy ordinary storage migrates to protected storage');
  assert.ok(protectedStore.has('new.account.firebase.alice'));
  console.log('Saved account snapshots honor the device setting across switches, restart, concurrent writes and failed cleanup');
})().catch((error) => { console.error(error); process.exitCode = 1; });

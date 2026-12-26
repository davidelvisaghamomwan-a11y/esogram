const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const source = fs.readFileSync('app/settings/index.tsx', 'utf8');
const file = ts.createSourceFile('settings.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback;
function find(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'confirmLogOut') callback = node.initializer.getText(file);
  ts.forEachChild(node, find);
}
find(file);
assert.ok(callback);
const js = ts.transpileModule(`module.exports = ${callback};`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
let sessionAvailable = true;
let revocations = 0;
let nextAccount;
const calls = [];
const signOut = async () => { calls.push('revoke'); if (sessionAvailable) revocations++; };
const clearSecureTokens = async () => { sessionAvailable = false; };
const mod = { exports: null };
const vars = {
  accounts: [{ id: 'alice' }], activeId: 'alice', me: 'alice',
  confirm: async () => true,
  useAccountStore: { getState: () => ({ logout: async () => { calls.push('switch'); }, active: () => nextAccount }) },
  fetchSessionUser: async () => {}, ApiError: class extends Error {},
  AsyncStorage: { removeItem: async () => {} }, SESSION_STORAGE_KEY: 'old-session',
  clearSecureTokens, signOut, useNotificationStore: { setState: () => {} }, show: () => {}, goReplace: () => {},
};
new Function('module', ...Object.keys(vars), js)(mod, ...Object.values(vars));

(async () => {
  await mod.exports();
  assert.equal(revocations, 1, 'ordinary logout can revoke the server session before the local token is cleared');
  assert.deepEqual(calls, ['revoke', 'switch']);
  calls.length = 0; sessionAvailable = true; nextAccount = { id: 'bob', username: 'bob' };
  await mod.exports();
  assert.deepEqual(calls, ['revoke', 'switch'], 'the leaving account is revoked before the next account is activated');
  assert.equal(sessionAvailable, true, 'the next account session is not cleared');
  nextAccount = undefined;

  sessionAvailable = true;
  const actionJs = ts.transpileModule(fs.readFileSync('lib/deletedActions.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const actionMod = { exports: {} };
  new Function('require', 'module', 'exports', actionJs)((id) => {
    if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: { removeItem: async () => {} } };
    if (id === '@/lib/api') return { signOut };
    if (id === '@/lib/firebase') return { auth: { currentUser: { uid: 'alice' } } };
    if (id === '@/lib/secureTokens') return { clearSecureTokens };
    if (id === '@/lib/biometricLogin') return { clearBiometricLoginAfterAccountRemoval: async () => {} };
    if (id === '@/lib/session') return { SESSION_STORAGE_KEY: 'old-session' };
    if (id === '@/store/accountStore') return { useAccountStore: { getState: () => ({ active: () => undefined }) } };
    if (id === '@/store/profileStore') return {};
    throw new Error(`Unexpected import ${id}`);
  }, actionMod, actionMod.exports);
  await actionMod.exports.endDeletedAccountSession({ username: 'alice' });
  assert.equal(revocations, 3, 'account removal can revoke its server session before clearing local secrets');
  console.log('Logout and account removal retain the server-session token until revocation');
})().catch((error) => { console.error(error); process.exitCode = 1; });

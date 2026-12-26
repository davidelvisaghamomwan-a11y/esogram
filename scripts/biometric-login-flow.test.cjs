const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function handler(name, vars) {
  const source = fs.readFileSync('app/index.tsx', 'utf8');
  const file = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === name) callback = node.initializer.getText(file);
    ts.forEachChild(node, find);
  }
  find(file);
  assert.ok(callback, `${name} exists`);
  const js = ts.transpileModule(`module.exports = ${callback};`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: null };
  new Function('module', ...Object.keys(vars), js)(mod, ...Object.values(vars));
  return mod.exports;
}

class ApiError extends Error {
  constructor(code) { super(code); this.code = code; }
}

(async () => {
  for (const requiresTwoFactor of [false, true]) {
    const events = [];
    const auth = { currentUser: null };
    const vars = {
      busy: false, googleBusy: false, auth, ApiError, addMode: false,
      rememberAccountProfile: async () => { events.push(['remember']); return true; },
      setBusy: () => {}, setError: () => {}, setBiometricUid: (uid) => events.push(['uid', uid]),
      setTwoFactorCode: () => {}, setTwoFactorPrompt: (value) => events.push(['prompt', value]),
      signInWithBiometrics: async () => { auth.currentUser = { uid: 'alice', emailVerified: true, providerData: [] }; },
      fetchSessionUser: async () => { events.push(['profile']); if (requiresTwoFactor) throw new ApiError('two_factor_required'); return { id: 'alice' }; },
      restoreSavedLoginPersistence: async (uid) => events.push(['persist', uid]),
      signOut: async () => { auth.currentUser = null; }, openDisabledPage: () => false,
      router: { replace: (path) => events.push(['route', path]) },
    };
    await handler('onBiometricPress', vars)();
    if (requiresTwoFactor) {
      assert.ok(events.some((event) => event[0] === 'prompt' && event[1]));
      assert.ok(!events.some((event) => event[0] === 'persist' || event[0] === 'route'), 'a pending 2FA challenge cannot persist or open Home');
    } else {
      assert.deepEqual(events.filter((event) => event[0] === 'persist' || event[0] === 'route'), [['persist', 'alice'], ['route', '/home']]);
    }
  }
  const events = [];
  await handler('onTwoFactorPress', {
    busy: false, twoFactorCode: '123456', biometricUid: 'alice', ApiError, addMode: false,
    rememberAccountProfile: async () => { events.push('remember'); return true; },
    setError: () => {}, setBusy: () => {}, setTwoFactorPrompt: () => {}, setTwoFactorCode: () => {}, setBiometricUid: () => {},
    verifyLoginTwoFactor: async () => events.push('verify'),
    fetchSessionUser: async () => { events.push('profile'); return { id: 'alice' }; },
    restoreSavedLoginPersistence: async () => events.push('persist'),
    router: { replace: () => events.push('home') },
  })();
  assert.deepEqual(events, ['verify', 'profile', 'remember', 'persist', 'home']);
  console.log('Biometric sessions persist only after account and two-factor checks');
})().catch((error) => { console.error(error); process.exitCode = 1; });

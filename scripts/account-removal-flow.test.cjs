const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function handler(path, vars) {
  const source = fs.readFileSync(path, 'utf8');
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback;
  function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'ask') callback = node.initializer.getText(file);
    ts.forEachChild(node, find);
  }
  find(file);
  assert.ok(callback);
  const js = ts.transpileModule(`module.exports = ${callback};`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: null };
  new Function('module', ...Object.keys(vars), js)(mod, ...Object.values(vars));
  return mod.exports;
}

(async () => {
  for (const page of ['delete', 'deactivate']) {
    for (const failed of [true, false]) {
      const events = [];
      const action = async (input) => { assert.equal(input.username, 'alice'); assert.equal('password' in input, false); events.push('mutation'); return { ok: true, info: {} }; };
      const vars = {
        account: { username: 'alice', email: 'alice@example.invalid' }, method: 'password', password: 'entered-password',
        reasonLabel: 'reason', needsOther: false, otherReason: '', typed: 'DELETE', step1Done: true, step2Done: true, step3Done: true,
        setError: (value) => { if (value) events.push(value); }, setLocalBusy: () => {}, setPassword: () => {},
        confirm: async () => true,
        verify: async () => { events.push('verify'); if (failed) throw new Error('Incorrect password'); },
        deleteAccount: action, deactivate: action,
        endDeletedAccountSession: async () => events.push('signout'),
        Haptics: { notificationAsync: async () => {}, NotificationFeedbackType: { Success: 'success' } },
        useNotificationStore: { getState: () => ({ flash: () => {} }) }, goReplace: () => {},
      };
      await handler(`app/settings/account/${page}.tsx`, vars)();
      assert.deepEqual(events, failed ? ['verify', 'Incorrect password'] : ['verify', 'mutation', 'signout']);
    }
  }
  console.log('Deletion and deactivation stop before mutation when verification fails');
})().catch((error) => { console.error(error); process.exitCode = 1; });

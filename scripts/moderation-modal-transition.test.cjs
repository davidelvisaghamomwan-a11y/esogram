const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const js = ts.transpileModule(fs.readFileSync('lib/useModalTransition.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function transitionFor(os) {
  const moduleMock = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id === 'react') return { useRef: value => ({ current: value }), useCallback: fn => fn };
    if (id === 'react-native') return { Platform: { OS: os } };
    throw new Error(`Unexpected import ${id}`);
  }, moduleMock, moduleMock.exports);
  return moduleMock.exports.useModalTransition();
}
const ios = transitionFor('ios');
const iosEvents = [];
ios.afterClose(() => iosEvents.push('close'), () => iosEvents.push('reason'));
assert.deepEqual(iosEvents, ['close']);
ios.onDismiss();
ios.onDismiss();
assert.deepEqual(iosEvents, ['close', 'reason'], 'iOS opens the reason only once after dismissal');
for (const os of ['android', 'web']) {
  const transition = transitionFor(os);
  const events = [];
  transition.afterClose(() => events.push('close'), () => events.push('reason'));
  transition.onDismiss();
  assert.deepEqual(events, ['close', 'reason'], `${os} opens the reason without waiting for an iOS-only event`);
}
console.log('Moderator reason follows options dismissal on iOS, Android and web');

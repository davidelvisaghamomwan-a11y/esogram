const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(platform, nativeWidth, cssWidth) {
  const listeners = new Set();
  const originalWindow = global.window;
  const originalDocument = global.document;
  global.window = {
    addEventListener: (_event, listener) => listeners.add(listener),
    removeEventListener: (_event, listener) => listeners.delete(listener),
  };
  global.document = { documentElement: { clientWidth: cssWidth } };
  const js = ts.transpileModule(fs.readFileSync('lib/layoutViewport.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  let unsubscribe;
  new Function('require', 'module', 'exports', js)((id) => {
    if (id === 'react') return { useSyncExternalStore: (subscribe, snapshot) => { unsubscribe = subscribe(() => {}); return snapshot(); } };
    if (id === 'react-native') return { Platform: { OS: platform }, useWindowDimensions: () => ({ width: nativeWidth, height: 915, scale: 1, fontScale: 1 }) };
    throw new Error(`Unexpected import: ${id}`);
  }, mod, mod.exports);
  return {
    render: mod.exports.useLayoutDimensions,
    listeners,
    cleanup: () => { unsubscribe?.(); global.window = originalWindow; global.document = originalDocument; },
  };
}

test('web desktop viewport uses layout width despite mobile visual scaling', () => {
  const app = load('web', 412, 980);
  try {
    assert.equal(app.render().width, 980);
    assert.equal(app.render().height, 915);
    global.document.documentElement.clientWidth = 412;
    assert.equal(app.render().width, 412, 'narrow browser uses the mobile layout');
    global.document.documentElement.clientWidth = 0;
    assert.equal(app.render().width, 412, 'an unavailable layout viewport falls back safely');
  } finally { app.cleanup(); }
});

test('native dimensions remain unchanged', () => {
  const app = load('android', 412, 980);
  try {
    assert.equal(app.render().width, 412);
    assert.equal(app.listeners.size, 0);
  } finally { app.cleanup(); }
});

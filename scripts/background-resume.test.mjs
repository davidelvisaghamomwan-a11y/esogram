import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const read = (path) => readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;

function loadHelper({ storage = new Map(), initialUrl = null } = {}) {
  const mod = { exports: {} };
  const source = transpile(read('lib/backgroundResume.ts'));
  const asyncStorage = {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => { storage.set(key, value); },
    removeItem: async (key) => { storage.delete(key); },
  };
  const linking = {
    getInitialURL: async () => initialUrl,
    parse: (url) => {
      const withoutScheme = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
      const [pathname] = withoutScheme.split('?');
      return { path: pathname.replace(/^\/+/, '') };
    },
  };
  new Function('require', 'module', 'exports', source)((name) => {
    if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: asyncStorage };
    if (name === 'expo-linking') return linking;
    throw new Error(`Unexpected import ${name}`);
  }, mod, mod.exports);
  return { ...mod.exports, storage };
}

test('a valid background screen is restored only for the same account and a recent pause', async () => {
  const helper = loadHelper();
  assert.equal(await helper.saveBackgroundResume('/profile/alex', 'owner'), true);
  assert.equal(await helper.readBackgroundResume('owner'), '/profile/alex');
  assert.equal(await helper.readBackgroundResume('someone-else'), null);

  const saved = JSON.parse([...helper.storage.values()][0]);
  helper.storage.set(helper.BACKGROUND_RESUME_KEY, JSON.stringify({ ...saved, savedAt: Date.now() - helper.BACKGROUND_RESUME_MAX_AGE_MS - 1 }));
  assert.equal(await helper.readBackgroundResume('owner'), null);
});

test('auth, create and call routes, deep paths and inline media are never saved', async () => {
  const helper = loadHelper();
  for (const path of ['', '/', '/login', '/verify-email', '/account/suspended', '/create-flow/editor', '/create/reel', '/live', '/direct/t/1/call/audio', '/redirect']) {
    assert.equal(await helper.saveBackgroundResume(path, 'owner'), false, `${path || 'empty'} is blocked`);
  }
  for (const path of ['//evil.test/path', '/post/1?image=data:image/png;base64,AAAA', `/post/${'a'.repeat(600)}`]) {
    assert.equal(await helper.saveBackgroundResume(path, 'owner'), false, `${path.slice(0, 30)} is blocked`);
  }
  assert.equal(await helper.saveBackgroundResume('/profile/alex', ''), false);
  assert.equal(helper.storage.size, 0);
});

test('deep link launches win over the saved screen and ordinary launches do not', async () => {
  const normal = loadHelper();
  assert.equal(await normal.launchedFromDeepLink(), false);
  const link = loadHelper({ initialUrl: 'esogram://post/123' });
  assert.equal(await link.launchedFromDeepLink(), true);
  const root = loadHelper({ initialUrl: 'esogram://' });
  assert.equal(await root.launchedFromDeepLink(), false);
});

test('layout saves the current screen in background and login restores it after session checks', () => {
  const layout = read('app/_layout.tsx');
  assert.match(layout, /saveBackgroundResume\(pathname, owner\)/);
  assert.match(layout, /state !== 'inactive' && state !== 'background'/);
  const login = read('app/index.tsx');
  assert.match(login, /readBackgroundResume\(auth\?\.currentUser\?\.uid \?\? ''\)/);
  assert.match(login, /launchedFromDeepLink\(\)/);
  assert.match(read('lib/launchCleanup.ts'), /BACKGROUND_RESUME_KEY = 'esogram\.background\.resume\.v1'/);
});

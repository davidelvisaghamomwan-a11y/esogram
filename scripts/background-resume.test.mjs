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
  const asyncStorage = {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => { storage.set(key, value); },
    removeItem: async (key) => { storage.delete(key); },
  };
  const linking = {
    getInitialURL: async () => initialUrl,
    parse: (url) => {
      const match = url.match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)/i);
      return { scheme: match?.[1] ?? null, hostname: match?.[2] ?? null, path: match?.[3] ?? '' };
    },
  };
  new Function('require', 'module', 'exports', transpile(read('lib/backgroundResume.ts')))((name) => {
    if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: asyncStorage };
    if (name === 'expo-linking') return linking;
    throw new Error(`Unexpected import ${name}`);
  }, mod, mod.exports);
  return { ...mod.exports, storage };
}

test('restores a recent route only for the same Firebase account', async () => {
  const helper = loadHelper();
  assert.equal(await helper.saveBackgroundResume('/profile/alex', 'uid-1'), true);
  assert.equal(await helper.readBackgroundResume('uid-1'), '/profile/alex');
  assert.equal(await helper.readBackgroundResume('uid-2'), null);
  assert.equal(helper.storage.size, 0);
});

test('rejects auth, sensitive, transient, malformed and inline-media paths', async () => {
  const helper = loadHelper();
  for (const path of ['', '/', '/login', '/signup', '/verify-email', '/account/suspended', '/create-flow/editor', '/create/reel', '/live/123', '/camera', '/editor', '/settings/security/2fa', '/direct/t/1/call/audio']) {
    assert.equal(await helper.saveBackgroundResume(path, 'uid-1'), false, path);
  }
  assert.equal(await helper.saveBackgroundResume('//evil.test/path', 'uid-1'), false);
  assert.equal(await helper.saveBackgroundResume('/post/1?image=data:image/png;base64,AAAA', 'uid-1'), false);
  assert.equal(await helper.saveBackgroundResume('/profile/alex', ''), false);
  assert.equal(helper.storage.size, 0);
});

test('expires old snapshots and clears invalid snapshots', async () => {
  const helper = loadHelper();
  helper.storage.set(helper.BACKGROUND_RESUME_KEY, JSON.stringify({ owner: 'uid-1', path: '/profile/alex', savedAt: Date.now() - helper.BACKGROUND_RESUME_MAX_AGE_MS - 1 }));
  assert.equal(await helper.readBackgroundResume('uid-1'), null);
  assert.equal(helper.storage.size, 0);
});

test('deep links override route restoration', async () => {
  assert.equal(await loadHelper().launchedFromDeepLink(), false);
  assert.equal(await loadHelper({ initialUrl: 'esogram://post/123' }).launchedFromDeepLink(), true);
  assert.equal(await loadHelper({ initialUrl: 'https://esogram.com/profile/alex' }).launchedFromDeepLink(), true);
  assert.equal(await loadHelper({ initialUrl: 'esogram://' }).launchedFromDeepLink(), false);
});

test('app wires route-only persistence after authentication', () => {
  assert.match(read('app/_layout.tsx'), /saveBackgroundResume\(backgroundResumePathRef\.current, owner\)/);
  assert.match(read('app/index.tsx'), /readBackgroundResume/);
  assert.match(read('app/index.tsx'), /launchedFromDeepLink/);
  assert.match(read('lib/launchCleanup.ts'), /BACKGROUND_RESUME_KEY/);
});

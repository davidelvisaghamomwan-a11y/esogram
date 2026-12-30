const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const source = fs.readFileSync('lib/startupSplash.ts', 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const moduleUnderTest = { exports: {} };
new Function('module', 'exports', js)(moduleUnderTest, moduleUnderTest.exports);
const { observeStartupSession, startupSplashPolicy } = moduleUnderTest.exports;
const tick = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('returning users bypass the branded splash and font wait', async () => {
  const restored = deferred();
  const auth = { currentUser: null, authStateReady: () => restored.promise };
  const seen = [];
  const stop = observeStartupSession(auth, value => seen.push(value), 500);
  assert.deepEqual(startupSplashPolicy('android', 'pending', true), { waitingForSession: false, skipBrandedSplash: true, ready: true });
  await tick();
  assert.deepEqual(seen, []);
  auth.currentUser = { uid: 'synthetic' };
  restored.resolve();
  await tick();
  assert.deepEqual(seen, ['signed-in']);
  assert.deepEqual(startupSplashPolicy('android', seen[0], false), { waitingForSession: false, skipBrandedSplash: true, ready: true });
  assert.equal(startupSplashPolicy('ios', seen[0], false).ready, true);
  stop();
});

test('signed-out native startup keeps the branded splash and font deadline', async () => {
  const seen = [];
  observeStartupSession({ currentUser: null, authStateReady: async () => {} }, value => seen.push(value));
  await tick();
  assert.deepEqual(seen, ['signed-out']);
  assert.deepEqual(startupSplashPolicy('android', seen[0], false), { waitingForSession: false, skipBrandedSplash: false, ready: false });
  assert.equal(startupSplashPolicy('android', seen[0], true).ready, true);
  const noAuth = [];
  observeStartupSession(null, value => noAuth.push(value));
  assert.deepEqual(noAuth, ['signed-out']);
  assert.deepEqual(startupSplashPolicy('web', 'pending', false), { waitingForSession: false, skipBrandedSplash: true, ready: true });
});

test('timeouts, failures and unmount do not block startup or reintroduce the splash', async () => {
  const late = deferred();
  const seen = [];
  const stop = observeStartupSession({ currentUser: null, authStateReady: () => late.promise }, value => seen.push(value), 5);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(seen, ['unknown']);
  assert.equal(startupSplashPolicy('android', seen[0], false).ready, true);
  late.resolve();
  await tick();
  assert.deepEqual(seen, ['unknown']);
  stop();
  const failed = [];
  observeStartupSession({ currentUser: null, authStateReady: async () => { throw Error('unavailable'); } }, value => failed.push(value));
  await tick();
  assert.deepEqual(failed, ['unknown']);
  const unfinished = deferred();
  const cancelled = [];
  const cancel = observeStartupSession({ currentUser: null, authStateReady: () => unfinished.promise }, value => cancelled.push(value), 10);
  cancel();
  unfinished.resolve();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(cancelled, []);
});

// Render the real root decision with synthetic hooks and fonts held back.
const rootFile = ts.createSourceFile('_layout.tsx', fs.readFileSync('app/_layout.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const rootNode = rootFile.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'RootNavigator');
assert.ok(rootNode);
const rootJs = ts.transpileModule(`${rootNode.getText(rootFile)}\nmodule.exports = RootNavigator;`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;
function rootTree(platform, session, fontsReady) {
  let stateIndex = 0;
  const mod = { exports: {} };
  const make = (type, props) => ({ type, props: props ?? {} });
  const vars = {
    require: name => { if (name === 'react/jsx-runtime') return { jsx: make, jsxs: make }; throw Error(name); },
    useFonts: () => [fontsReady], fonts2026Assets: {}, useTheme: () => ({ background: 'white' }),
    useState: initial => [typeof initial === 'string' && (initial === 'pending' || initial === 'unknown') ? session : initial, () => {}],
    useRef: value => ({ current: value }), Animated: { Value: class {}, View: 'AnimatedView' },
    useBrandFont: () => fontsReady, useIconFont: () => fontsReady, useEffect: () => {}, useEmailVerificationHandler: () => {},
    Platform: { OS: platform }, useDeepLinks: () => {}, usePathname: () => '/',
    usePushLifecycle: () => {},
    useSuspendedStore: selector => selector({ status: 'active', suspendedInfo: null, preview: false }),
    useAccountDeleteStore: selector => selector({ info: null }),
    isAccountDeletionBlocking: () => false, isAccountFlowRoute: () => false,
    useWindowDimensions: () => ({ width: 400 }), startupSplashPolicy,
    styles: { root: {}, splashOverlay: {} }, StyleSheet: { absoluteFill: {} }, View: 'View', StatusBar: 'StatusBar', SplashScreen: 'SplashScreen', Stack: 'Stack',
    VerifiedInfoSheet: 'VerifiedInfoSheet', RestrictedToast: 'RestrictedToast',
  };
  new Function('module', 'exports', ...Object.keys(vars), rootJs)(mod, mod.exports, ...Object.values(vars));
  return mod.exports();
}
function hasType(node, type) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === type) return true;
  const children = node.props?.children;
  return (Array.isArray(children) ? children : [children]).some(child => hasType(child, type));
}
test('root mounts the navigator for restored sessions without rendering the branded splash', () => {
  const returning = rootTree('android', 'signed-in', false);
  assert.equal(hasType(returning, 'Stack'), true);
  assert.equal(hasType(returning, 'SplashScreen'), false);
  const pending = rootTree('android', 'pending', true);
  assert.equal(hasType(pending, 'Stack'), true);
  assert.equal(hasType(pending, 'SplashScreen'), false);
  const guest = rootTree('android', 'signed-out', false);
  assert.equal(hasType(guest, 'SplashScreen'), true);
  assert.equal(hasType(guest, 'Stack'), true, 'stack stays mounted under the signed-out splash');
  const guestReady = rootTree('android', 'signed-out', true);
  assert.equal(hasType(guestReady, 'SplashScreen'), true);
  assert.equal(hasType(guestReady, 'Stack'), true);
  const web = rootTree('web', 'unknown', false);
  assert.equal(hasType(web, 'Stack'), true);
  assert.equal(hasType(web, 'SplashScreen'), false);
});

// The signed-out splash must not swallow a cold-start camera link. Render the
// real useDeepLinks hook and check both camera links, cold and warm.
const deepLinkFile = ts.createSourceFile('_layout.tsx', fs.readFileSync('app/_layout.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const deepLinkNode = deepLinkFile.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'useDeepLinks');
assert.ok(deepLinkNode);
const deepLinkJs = ts.transpileModule(`${deepLinkNode.getText(deepLinkFile)}\nmodule.exports = useDeepLinks;`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const deepLinkModule = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('utils/deepLink.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(deepLinkModule, deepLinkModule.exports);
const { parseDeepLink } = deepLinkModule.exports;
function deepLinkHarness(initialUrl) {
  const refs = [];
  const effects = [];
  let hookIndex = 0;
  let pathname = '/';
  let urlListener = null;
  const pushes = [];
  const hooks = {
    usePathname: () => pathname,
    useRef: value => {
      const index = hookIndex++;
      if (!(index in refs)) refs[index] = { current: value };
      return refs[index];
    },
    useEffect: (fn, deps) => {
      const index = hookIndex++;
      const previous = effects[index];
      const changed = !previous || !deps || !previous.deps || deps.some((dep, i) => dep !== previous.deps[i]);
      if (changed) effects[index] = { fn, deps, cleanup: previous?.cleanup, run: true };
    },
    Linking: {
      getInitialURL: async () => initialUrl,
      addEventListener: (_event, callback) => { urlListener = callback; return { remove() {} }; },
    },
    Platform: { OS: 'android' },
    router: { push: path => pushes.push(path) },
    parseDeepLink,
  };
  const mod = { exports: {} };
  new Function('module', 'exports', ...Object.keys(hooks), deepLinkJs)(mod, mod.exports, ...Object.values(hooks));
  const render = (ready, nextPathname = '/') => {
    hookIndex = 0;
    pathname = nextPathname;
    mod.exports(ready);
    for (const effect of effects) {
      if (effect?.run) {
        effect.run = false;
        effect.cleanup?.();
        effect.cleanup = effect.fn();
      }
    }
  };
  return { render, emitUrl: url => urlListener?.({ url }), pushes };
}
test('signed-out cold-start camera links open after the splash', async () => {
  const createFlow = deepLinkHarness('esogram://create-flow/camera?mode=post');
  createFlow.render(false, '/');
  await tick();
  assert.deepEqual(createFlow.pushes, [], 'the link waits while the splash covers the stack');
  createFlow.render(true, '/');
  assert.deepEqual(createFlow.pushes, ['/create-flow/camera?mode=post']);

  const picker = deepLinkHarness('esogram://create/camera');
  picker.render(true, '/');
  await tick();
  assert.deepEqual(picker.pushes, ['/create/camera']);

  const warm = deepLinkHarness(null);
  warm.render(true, '/');
  await tick();
  warm.emitUrl('esogram://create-flow/camera?mode=post');
  assert.deepEqual(warm.pushes, ['/create-flow/camera?mode=post']);

  const warmSplash = deepLinkHarness(null);
  warmSplash.render(false, '/');
  await tick();
  warmSplash.emitUrl('esogram://create/camera');
  assert.deepEqual(warmSplash.pushes, []);
  warmSplash.render(true, '/');
  assert.deepEqual(warmSplash.pushes, ['/create/camera']);
});

// Exercise the login screen's real restore callback: local Firebase state is
// never sufficient to route to Home without the Worker profile response.
const loginFile = ts.createSourceFile('index.tsx', fs.readFileSync('app/index.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let restore;
let coldStart;
function find(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(loginFile) === 'restoreSession') restore = node.initializer.getText(loginFile);
  if (ts.isVariableDeclaration(node) && node.name.getText(loginFile) === 'coldStartDestination') coldStart = node.initializer.getText(loginFile);
  ts.forEachChild(node, find);
}
find(loginFile);
assert.ok(restore);
assert.ok(coldStart);
// restoreSession calls coldStartDestination, so the harness defines it alongside.
const restoreJs = ts.transpileModule(`const coldStartDestination = ${coldStart};\nmodule.exports = ${restore};`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;

// Render the real checking-session branch while verification remains pending.
let loadingBranch;
function findLoadingBranch(node) {
  if (ts.isIfStatement(node) && node.expression.getText(loginFile) === 'checkingSession') loadingBranch = node;
  ts.forEachChild(node, findLoadingBranch);
}
findLoadingBranch(loginFile);
assert.ok(loadingBranch);
const loadingJs = ts.transpileModule(`module.exports = function () { ${loadingBranch.getText(loginFile)} };`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;
test('pending session shows a visible Home loading placeholder without account data', () => {
  const mod = { exports: null };
  const make = (type, props) => ({ type, props: props ?? {} });
  new Function('module', 'exports', 'require', 'checkingSession', 'SafeAreaView', 'View', 'EsogramLogo', 'PostSkeleton', 'styles', 'theme', loadingJs)(
    mod, {}, name => { if (name === 'react/jsx-runtime') return { jsx: make, jsxs: make }; throw Error(name); },
    true, 'SafeAreaView', 'View', 'EsogramLogo', 'PostSkeleton', { screen: {}, launchHeader: {} }, { isDark: true }
  );
  const tree = mod.exports();
  assert.equal(hasType(tree, 'PostSkeleton'), true);
  assert.equal(hasType(tree, 'EsogramLogo'), true);
  assert.equal(hasType(tree, 'Home'), false);
  assert.match(JSON.stringify(tree), /Opening Esogram/);
});
test('Home waits for profile verification and restricted sessions do not enter', async () => {
  class ApiError extends Error { constructor(code) { super(code); this.code = code; } }
  const response = deferred();
  const routes = [], checks = [], twoFactor = [];
  const mod = { exports: null };
  new Function('module', 'Platform', 'reactivateMode', 'cancelDeletionMode', 'addMode', 'restoreAndroidHome', 'active', 'auth', 'authPersistenceReady', 'ensureLaunchCleanup', 'launchedFromDeepLink', 'readBackgroundResume', 'completeGoogleRedirectSignIn', 'isApiConfigured', 'isFirebaseConfigured', 'fetchSessionUser', 'router', 'openDisabledPage', 'ApiError', 'setCheckingSession', 'setTwoFactorPrompt', 'setError', restoreJs)(
    mod, { OS: 'android' }, false, false, false, verify => verify(), true, null, Promise.resolve(), async () => {}, async () => false, async () => null, async () => null, true, true, () => response.promise, { replace: path => routes.push(path) }, error => { checks.push(error.code); return false; }, ApiError, () => {}, value => twoFactor.push(value), () => {}
  );
  const pending = mod.exports();
  await tick();
  assert.deepEqual(routes, []);
  response.resolve({ id: 'synthetic' });
  await pending;
  assert.deepEqual(routes, ['/home']);
  const blocked = { exports: null };
  new Function('module', 'Platform', 'reactivateMode', 'cancelDeletionMode', 'addMode', 'restoreAndroidHome', 'active', 'auth', 'authPersistenceReady', 'ensureLaunchCleanup', 'launchedFromDeepLink', 'readBackgroundResume', 'completeGoogleRedirectSignIn', 'isApiConfigured', 'isFirebaseConfigured', 'fetchSessionUser', 'router', 'openDisabledPage', 'ApiError', 'setCheckingSession', 'setTwoFactorPrompt', 'setError', restoreJs)(
    blocked, { OS: 'android' }, false, false, false, verify => verify(), true, null, Promise.resolve(), async () => {}, async () => false, async () => null, async () => null, true, true, async () => { throw new ApiError('two_factor_required'); }, { replace: path => routes.push(path) }, error => { checks.push(error.code); return false; }, ApiError, () => {}, value => twoFactor.push(value), () => {}
  );
  await blocked.exports();
  assert.deepEqual(routes, ['/home']);
  assert.deepEqual(twoFactor, [true]);
  assert.deepEqual(checks, ['two_factor_required']);
  for (const [outcome, expectedRoutes] of [
    [null, []],
    [new Error('network unavailable'), []],
    [new ApiError('account_disabled'), ['/account/suspended']],
  ]) {
    const target = { exports: null };
    const recorded = [], checking = [];
    new Function('module', 'Platform', 'reactivateMode', 'cancelDeletionMode', 'addMode', 'restoreAndroidHome', 'active', 'auth', 'authPersistenceReady', 'ensureLaunchCleanup', 'launchedFromDeepLink', 'readBackgroundResume', 'completeGoogleRedirectSignIn', 'isApiConfigured', 'isFirebaseConfigured', 'fetchSessionUser', 'router', 'openDisabledPage', 'ApiError', 'setCheckingSession', 'setTwoFactorPrompt', 'setError', restoreJs)(
      target, { OS: 'android' }, false, false, false, verify => verify(), true, null, Promise.resolve(), async () => {}, async () => false, async () => null, async () => null, true, true,
      async () => { if (outcome instanceof Error) throw outcome; return outcome; },
      { replace: path => recorded.push(path) },
      error => { if (error.code === 'account_disabled') recorded.push('/account/suspended'); },
      ApiError, value => checking.push(value), () => {}, () => {}
    );
    await target.exports();
    assert.deepEqual(recorded, expectedRoutes);
    assert.deepEqual(checking, [false]);
  }
});

// Exercise the native hide effect as the root changes from login to Home.
const hideEffect = rootNode.body.statements
  .map(node => ts.isExpressionStatement(node) ? node.expression : null)
  .find(node => node && ts.isCallExpression(node) && node.expression.getText(rootFile) === 'useEffect'
    && node.getText(rootFile).includes('NativeSplash.hideAsync'));
assert.ok(hideEffect);
const hideJs = ts.transpileModule(`module.exports = ${hideEffect.arguments[0].getText(rootFile)};`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

test('Android native splash hides on the first app frame even if fonts are not ready', () => {
  let hidden = 0;
  const nativeSplashHidden = { current: false };
  const frames = new Map();
  let nextFrame = 0;
  function run() {
    const mod = { exports: null };
    new Function('module', 'Platform', 'instagramFontsLoaded', 'brandFontReady', 'iconsReady',
      'nativeSplashHidden', 'NativeSplash', 'requestAnimationFrame', 'cancelAnimationFrame', hideJs)(
      mod, { OS: 'android' }, false, false, false, nativeSplashHidden,
      { hideAsync: async () => { hidden += 1; } },
      callback => { const id = ++nextFrame; frames.set(id, callback); return id; },
      id => frames.delete(id)
    );
    return mod.exports();
  }

  run();
  assert.equal(hidden, 0);
  assert.equal(frames.size, 1);
  const [frameId, firstFrame] = [...frames.entries()][0];
  frames.delete(frameId);
  firstFrame();
  assert.equal(hidden, 1);
  assert.equal(nativeSplashHidden.current, true);

  run();
  assert.equal(frames.size, 0, 'the native splash is not hidden a second time');
  assert.equal(hidden, 1);
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(file, imports, timers) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', js)(
    (id) => { if (!(id in imports)) throw Error(`Unexpected import: ${id}`); return imports[id]; },
    module, module.exports, timers.setTimeout, timers.clearTimeout,
  );
  return module.exports;
}
function clock() {
  let id = 0;
  const pending = new Map();
  return {
    pending,
    setTimeout(fn, delay) { const key = ++id; pending.set(key, { fn, delay }); return key; },
    clearTimeout(key) { pending.delete(key); },
    run() { const [key, task] = pending.entries().next().value; pending.delete(key); task.fn(); },
  };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('retry backs off, pauses, and resets after registration succeeds', () => {
  const timers = clock();
  let eligible = true, calls = 0;
  const { createPushRegistrationRetry } = load('lib/pushRegistrationRetry.ts', {}, timers);
  const retry = createPushRegistrationRetry(() => { calls++; }, () => eligible);
  for (const delay of [15000, 30000, 60000, 120000, 240000, 300000, 300000]) {
    retry.failed();
    assert.equal([...timers.pending.values()][0].delay, delay);
    timers.run();
  }
  assert.equal(calls, 7);
  retry.failed(); retry.pause();
  assert.equal(timers.pending.size, 0);
  eligible = false; retry.failed();
  assert.equal(timers.pending.size, 0);
  eligible = true; retry.failed();
  eligible = false; timers.run();
  assert.equal(calls, 7, 'a retry is suppressed if the app is no longer eligible');
  eligible = true; retry.reset(); retry.failed();
  assert.equal([...timers.pending.values()][0].delay, 15000);
});

test('lifecycle retries failed registration without prompting again, and protects account switches', async () => {
  const timers = clock();
  const retryModule = load('lib/pushRegistrationRetry.ts', {}, timers);
  const auth = { currentUser: null };
  const appState = { currentState: 'active', addEventListener: (_event, cb) => { appState.listener = cb; return { remove() {} }; } };
  const calls = [];
  let finishRegistration;
  let authChanged;
  let effectIndex = 0;
  let cleanup;
  const imports = {
    react: { useEffect: (cb) => { if (effectIndex++ === 0) cleanup = cb(); }, useRef: (v) => ({ current: v }), useState: (v) => [v, () => {}] },
    'react-native': { AppState: appState, Platform: { OS: 'android' } },
    'expo-router': { router: {}, useRootNavigationState: () => ({ key: 'ready' }) },
    'firebase/auth': { onAuthStateChanged: (_auth, cb) => { authChanged = cb; return () => {}; } },
    '@/lib/firebase': { auth },
    '@/lib/notificationApi': {
      configureNotificationHandler: async () => {}, ensureNotificationPermission: async () => true,
      registerForPushToken: (prompt) => { calls.push([auth.currentUser.uid, prompt]); return new Promise((resolve) => { finishRegistration = resolve; }); },
      savePushToken: async () => {}, setAppBadge: async () => {}, markNotificationRead: async () => {},
    },
    '@/lib/backgroundPush': { ensurePushChannels: async () => {}, registerBackgroundNotificationTask: async () => {} },
    '@/lib/browserPush': { startBrowserPushLifecycle: () => { throw Error('Unexpected browser push on Android'); } },
    '@/lib/pushPresentation': { dismissReadPushNotifications: async () => {} },
    '@/lib/tagMessaging': { startTagMessaging: () => () => {} },
    '@/store/dmStore': { useDmStore: { getState: () => ({ syncThreads() {} }) } },
    '@/store/notificationStore': { useNotificationStore: { getState: () => ({ status: 'idle', hydrate() {} }) } },
    '@/utils/notificationDeepLink': { routeForPushData: () => null },
    '@/lib/resumeOptimizer': { RESUME_DEFER_MS: 900, RESUME_MIN_REFRESH_GAP_MS: 15000, RESUME_PUSH_REREGISTER_MS: 300000, shouldRunResumeWork: () => true },
    '@/lib/resumeTiming': { markResumePhase() {} },
    '@/lib/pushRegistrationRetry': retryModule,
    '@/lib/androidHomeBackground': { registerAndroidHomeRefresh: async () => {} },
    'expo-notifications': { addNotificationResponseReceivedListener: () => ({ remove() {} }), addNotificationReceivedListener: () => ({ remove() {} }), getLastNotificationResponseAsync: async () => null },
  };
  load('hooks/usePushLifecycle.ts', imports, timers).usePushLifecycle('/home', false);
  auth.currentUser = { uid: 'a' }; authChanged(auth.currentUser);
  finishRegistration(null); await flush();
  assert.deepEqual(calls, [['a', true]]);
  assert.equal([...timers.pending.values()][0].delay, 15000);
  timers.run(); assert.deepEqual(calls, [['a', true], ['a', false]]);
  auth.currentUser = { uid: 'b' }; authChanged(auth.currentUser);
  finishRegistration(null); await flush();
  assert.deepEqual(calls.at(-1), ['b', true]);
  finishRegistration(null); await flush();
  appState.currentState = 'background'; appState.listener('background');
  assert.equal(timers.pending.size, 0);
  appState.currentState = 'active'; appState.listener('active');
  timers.run();
  assert.deepEqual(calls.at(-1), ['b', false]);
  finishRegistration('token'); await flush();
  assert.equal(timers.pending.size, 0);
  auth.currentUser = { uid: 'c' }; authChanged(auth.currentUser);
  finishRegistration(null); await flush();
  assert.equal(timers.pending.size, 1);
  cleanup();
  assert.equal(timers.pending.size, 0);
});

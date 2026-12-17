const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const code = ts.transpileModule(fs.readFileSync('lib/androidHomeLaunch.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const profile = { id: 'account', username: 'someone', displayName: 'Someone', bio: '', website: null };
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup({ signedIn = true, appState = 'active', view = 'following', load } = {}) {
  const mod = { exports: {} };
  const auth = { currentUser: signedIn ? { uid: 'uid' } : null, authStateReady: async () => {} };
  const calls = [], identities = [];
  const page = { posts: [{ id: 'first' }], stories: [], cursor: 'next', source: 'd1' };
  const modules = {
    'react-native': { Platform: { OS: 'android' }, AppState: { currentState: appState } },
    './firebase': { auth },
    './feed': { loadHomeFeed: async (...args) => { calls.push(args); return load ? load(...args) : page; } },
    '@/store/feedViewStore': { readLocalFeedView: async () => ({ view }) },
    '@/store/profileStore': { profileStoreReady: Promise.resolve(), useProfileStore: { getState: () => ({
      setAuthenticatedProfile: identity => identities.push(identity),
    }) } },
  };
  new Function('require', 'module', 'exports', code)(name => {
    assert.ok(modules[name], name);
    return modules[name];
  }, mod, mod.exports);
  return { ...mod.exports, auth, calls, identities, page };
}

test('starts the saved feed view while verification is pending and hands it off once after verification', async () => {
  const launch = setup();
  const account = deferred();
  const restoration = launch.restoreAndroidHome(() => account.promise, () => true);
  await tick();
  assert.deepEqual(launch.calls, [[null, 10, 'following']]);
  assert.equal(launch.takeAndroidHomePage('following', 10), null);
  assert.deepEqual(launch.identities, []);
  account.resolve(profile);
  assert.equal(await restoration, profile);
  assert.equal(launch.identities[0].id, 'account');
  assert.equal(await launch.takeAndroidHomeProfile(), profile);
  assert.equal(await launch.takeAndroidHomePage('following', 10), launch.page);
  assert.equal(launch.takeAndroidHomePage('following', 10), null);
  assert.equal(launch.takeAndroidHomeProfile(), null);
  assert.equal(launch.calls.length, 1);
});

test('does not preload for signed-out users or an app in the background', async () => {
  for (const options of [{ signedIn: false }, { appState: 'background' }]) {
    const launch = setup(options);
    assert.equal(await launch.restoreAndroidHome(async () => null, () => true), null);
    assert.deepEqual(launch.calls, []);
    assert.equal(launch.takeAndroidHomeProfile(), null);
  }
});

test('never hands the feed to an unverified, switched or abandoned session', async () => {
  const denied = setup();
  await assert.rejects(denied.restoreAndroidHome(async () => { throw Error('2FA required'); }, () => true), /2FA required/);
  assert.equal(denied.takeAndroidHomePage('following', 10), null);

  for (const change of ['switch', 'unmount']) {
    const launch = setup();
    const account = deferred();
    let active = true;
    const restoration = launch.restoreAndroidHome(() => account.promise, () => active);
    await tick();
    if (change === 'switch') launch.auth.currentUser = { uid: 'new' };
    else active = false;
    account.resolve(profile);
    assert.equal(await restoration, null);
    assert.equal(launch.takeAndroidHomePage('following', 10), null);
    assert.deepEqual(launch.identities, []);
  }

  const signedOutLater = setup();
  await signedOutLater.restoreAndroidHome(async () => profile, () => true);
  signedOutLater.auth.currentUser = null;
  assert.equal(signedOutLater.takeAndroidHomePage('following', 10), null);
  assert.equal(signedOutLater.takeAndroidHomeProfile(), null);
});

test('changed views and unsuccessful preloads use the normal Home request', async () => {
  for (const failure of [false, true]) {
    let count = 0;
    const launch = setup({ load: () => ++count === 1 && failure ? { error: 'offline' } : { posts: [] } });
    await launch.restoreAndroidHome(async () => profile, () => true);
    const view = failure ? 'following' : 'favorites';
    assert.deepEqual(await launch.takeAndroidHomePage(view, 10), { posts: [] });
    assert.deepEqual(launch.calls, [[null, 10, 'following'], [null, 10, view]]);
  }
});

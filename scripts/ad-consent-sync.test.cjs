const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function transpile(source) {
  // Keep the CommonJS import shape the hand-written mocks expect.
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: false },
  }).outputText;
}

const source = transpile(fs.readFileSync('lib/ads/mobileAds.ts', 'utf8'));
const expectedSyncId = (uid) =>
  crypto.createHash('sha256').update(`com.esogram.ump-consent-sync.v1:${uid}`).digest('hex');

function setup({ uid = 'firebase-uid-a', canRequestAds = true, gather, privacy, loggedOut = false } = {}) {
  const calls = { gather: [], reset: 0, requiredForms: 0, initialize: 0, showPrivacyForm: 0 };
  const state = { canRequestAds };
  let listener = null;
  let currentUid = loggedOut ? null : uid;
  const auth = {
    currentUser: currentUid ? { uid: currentUid } : null,
    authStateReady: async () => {},
    onAuthStateChanged(cb) {
      listener = cb;
      return () => {
        listener = null;
      };
    },
  };
  const consent = {
    async requestInfoUpdate(options) {
      calls.gather.push(options);
      if (gather) return gather(options);
      return { canRequestAds: state.canRequestAds };
    },
    async loadAndShowConsentFormIfRequired() {
      calls.requiredForms++;
      return { canRequestAds: state.canRequestAds };
    },
    async getConsentInfo() {
      return { canRequestAds: state.canRequestAds };
    },
    async showPrivacyOptionsForm() {
      calls.showPrivacyForm += 1;
      await privacy?.();
    },
    reset() {
      calls.reset += 1;
    },
  };
  const adsModule = {
    default: () => ({ initialize: async () => { calls.initialize += 1; } }),
    BannerAd: function BannerAd() {},
    BannerAdSize: { BANNER: 'BANNER' },
    AdsConsent: consent,
  };
  const modules = {
    'expo-crypto': {
      CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
      digestStringAsync: async (_algorithm, value) =>
        crypto.createHash('sha256').update(value).digest('hex'),
    },
    '@/lib/firebase': { auth },
    'react-native-google-mobile-ads': adsModule,
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', source)(
    (name) => {
      assert.ok(modules[name], name);
      return modules[name];
    },
    mod,
    mod.exports
  );
  return {
    api: mod.exports,
    calls,
    setCanRequestAds(value) {
      state.canRequestAds = value;
    },
    emit(nextUid) {
      currentUid = nextUid;
      auth.currentUser = currentUid ? { uid: currentUid } : null;
      assert.ok(listener, 'auth listener must be registered');
      listener(currentUid ? { uid: currentUid } : null);
    },
  };
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 5));

test('signed-in account gets a stable SHA-256 sync ID, not the raw UID', async () => {
  const { api, calls } = setup({ uid: 'firebase-uid-a' });
  assert.equal(await api.initializeMobileAds(), true);
  assert.equal(calls.gather.length, 1);
  const id = calls.gather[0].consentSyncId;
  assert.equal(id, expectedSyncId('firebase-uid-a'));
  assert.notEqual(id, 'firebase-uid-a');
  assert.ok(!id.includes('firebase-uid-a'));
  assert.match(id, /^[0-9a-zA-Z+.=/_$,{}-]{22,150}$/);
  assert.equal(id.length, 64);
  assert.equal(api.getAdConsentAllowed(), true);
  assert.equal(calls.initialize, 1);

  // A second call for the same account keeps the same ID.
  const second = setup({ uid: 'firebase-uid-a' });
  await second.api.initializeMobileAds();
  assert.equal(second.calls.gather[0].consentSyncId, id);

  // A different account gets a different ID.
  const other = setup({ uid: 'firebase-uid-b' });
  await other.api.initializeMobileAds();
  assert.equal(other.calls.gather[0].consentSyncId, expectedSyncId('firebase-uid-b'));
  assert.notEqual(other.calls.gather[0].consentSyncId, id);
});

test('no ads before UMP allows them and no second consent call for the same session', async () => {
  const { api, calls } = setup({ canRequestAds: false });
  const first = api.initializeMobileAds();
  const second = api.initializeMobileAds();
  assert.equal(await first, false);
  assert.equal(await second, false);
  assert.equal(calls.gather.length, 1);
  assert.equal(calls.initialize, 0);
  assert.equal(api.getAdConsentAllowed(), false);
});

test('logged-out start requests no consent and no ads; a later sign-in starts the flow', async () => {
  const { api, calls, emit } = setup({ loggedOut: true });
  assert.equal(await api.initializeMobileAds(), false);
  assert.equal(calls.gather.length, 0);
  assert.equal(calls.initialize, 0);
  assert.equal(api.getAdConsentAllowed(), false);

  emit('firebase-uid-a');
  await wait();
  assert.equal(calls.gather.length, 1);
  assert.equal(calls.gather[0].consentSyncId, expectedSyncId('firebase-uid-a'));
  assert.equal(api.getAdConsentAllowed(), true);
});

test('sign-out blocks ads and avoids the test-only UMP reset', async () => {
  const { api, calls, emit } = setup({ uid: 'firebase-uid-a' });
  assert.equal(await api.initializeMobileAds(), true);
  assert.equal(api.getAdConsentAllowed(), true);

  emit(null);
  assert.equal(api.getAdConsentAllowed(), false);
  assert.equal(calls.reset, 0);
  assert.equal(calls.gather.length, 1);
});

test('account switch blocks ads until the new account consent arrives', async () => {
  let releaseB;
  const bGate = new Promise((resolve) => {
    releaseB = resolve;
  });
  const { api, calls, emit } = setup({
    uid: 'firebase-uid-a',
    gather: async (options) => {
      if (options.consentSyncId === expectedSyncId('firebase-uid-b')) await bGate;
      return { canRequestAds: true };
    },
  });
  assert.equal(await api.initializeMobileAds(), true);
  assert.equal(api.getAdConsentAllowed(), true);

  emit('firebase-uid-b');
  assert.equal(api.getAdConsentAllowed(), false, 'ads must be off while the switch runs');
  assert.equal(calls.reset, 0);
  await wait();
  assert.equal(calls.gather.length, 2);
  assert.equal(calls.gather[1].consentSyncId, expectedSyncId('firebase-uid-b'));

  releaseB();
  await wait();
  assert.equal(api.getAdConsentAllowed(), true);
});

test('a late result for a previous account never enables ads for the new account', async () => {
  let releaseA;
  const aGate = new Promise((resolve) => {
    releaseA = resolve;
  });
  const { api, emit } = setup({
    uid: 'firebase-uid-a',
    gather: async (options) => {
      if (options.consentSyncId === expectedSyncId('firebase-uid-a')) await aGate;
      return { canRequestAds: true };
    },
  });
  const pending = api.initializeMobileAds();
  await wait();
  emit('firebase-uid-b');
  emit(null);
  releaseA();
  assert.equal(await pending, false);
  await wait();
  assert.equal(api.getAdConsentAllowed(), false);
});

test('offline consent failure keeps ads blocked and does not reuse old consent', async () => {
  const { api, calls, emit } = setup({
    uid: 'firebase-uid-a',
    gather: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(await api.initializeMobileAds(), false);
  assert.equal(api.getAdConsentAllowed(), false);
  assert.equal(calls.initialize, 0);

  emit('firebase-uid-b');
  await wait();
  assert.equal(api.getAdConsentAllowed(), false);
  assert.equal(calls.initialize, 0);
});

test('neutral fallback: when UMP allows a new account after an offline account, ads turn on', async () => {
  let offline = true;
  const { api, emit } = setup({
    uid: 'firebase-uid-a',
    gather: async () => {
      if (offline) throw new Error('offline');
      return { canRequestAds: true };
    },
  });
  assert.equal(await api.initializeMobileAds(), false);
  offline = false;
  emit('firebase-uid-b');
  await wait();
  assert.equal(api.getAdConsentAllowed(), true);
});

test('privacy options form updates ad permission and a withdrawal blocks ads', async () => {
  const { api, calls, setCanRequestAds } = setup({ uid: 'firebase-uid-a', canRequestAds: true });
  await api.initializeMobileAds();
  assert.equal(api.getAdConsentAllowed(), true);

  setCanRequestAds(false);
  await api.showAdPrivacyOptions();
  assert.equal(calls.showPrivacyForm, 1);
  assert.equal(api.getAdConsentAllowed(), false);

  setCanRequestAds(true);
  await api.showAdPrivacyOptions();
  assert.equal(api.getAdConsentAllowed(), true);
});

test('privacy options form stays closed for ads when signed out', async () => {
  const { api, calls, emit } = setup({ uid: 'firebase-uid-a' });
  await api.initializeMobileAds();
  emit(null);
  await assert.rejects(api.showAdPrivacyOptions(), /Sign in/);
  assert.equal(calls.showPrivacyForm, 0);
  assert.equal(api.getAdConsentAllowed(), false);
});

test('consent changes notify subscribers', async () => {
  const { api, emit } = setup({ uid: 'firebase-uid-a' });
  const seen = [];
  const unsubscribe = api.subscribeAdConsent(() => seen.push(api.getAdConsentAllowed()));
  await api.initializeMobileAds();
  emit(null);
  unsubscribe();
  emit('firebase-uid-c');
  assert.deepEqual(seen, [true, false]);
});

test('web stub has no ads and a clear privacy message', async () => {
  const webSource = transpile(fs.readFileSync('lib/ads/mobileAds.web.ts', 'utf8'));
  const mod = { exports: {} };
  new Function('module', 'exports', webSource)(mod, mod.exports);
  assert.equal(mod.exports.initializeMobileAds instanceof Function, true);
  assert.equal(await mod.exports.initializeMobileAds(), false);
  assert.equal(mod.exports.hasNativeAds(), false);
  assert.equal(mod.exports.getAdConsentAllowed(), false);
  await assert.rejects(() => mod.exports.showAdPrivacyOptions(), /Ad privacy controls/);
});

test('logout during an update prevents the obsolete form from opening', async () => {
  const gate = Promise.withResolvers();
  const { api, calls, emit } = setup({ gather: () => gate.promise });
  const startup = api.initializeMobileAds();
  await wait();
  assert.equal(calls.gather.length, 1);
  emit(null);
  gate.resolve({ canRequestAds: true });
  await startup;
  assert.equal(calls.requiredForms, 0);
  assert.equal(api.getAdConsentAllowed(), false);
});

test('a stale privacy form cannot enable ads for an offline next account', async () => {
  const gate = Promise.withResolvers();
  const { api, calls, emit } = setup({
    privacy: () => gate.promise,
    gather: async ({ consentSyncId }) => {
      if (consentSyncId === expectedSyncId('b')) throw new Error('offline');
    },
  });
  await api.initializeMobileAds();
  const form = api.showAdPrivacyOptions();
  await wait();
  await api.showAdPrivacyOptions();
  assert.equal(calls.showPrivacyForm, 1);
  assert.equal(api.getAdConsentAllowed(), false);
  emit('b');
  gate.resolve();
  await form;
  await wait();
  await assert.rejects(api.showAdPrivacyOptions(), /offline/);
  assert.equal(calls.showPrivacyForm, 1);
  assert.equal(api.getAdConsentAllowed(), false);
});

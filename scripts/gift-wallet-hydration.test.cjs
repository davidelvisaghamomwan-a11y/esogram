const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

let saved = null;
let wallet = { balance: 75, earned: 20, spent: 5 };
let walletCalls = 0;
const storage = {
  getItem: async () => saved,
  setItem: async () => {},
  removeItem: async () => {},
};
const mocks = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
  zustand: { create: (init) => createStore(init) },
  '@/data/mockGifts': { GIFT_EXPIRY_MS: 604800000, HOST_SHARE: 0.8, RECEIVER_SHARE: 0.7, itemById: () => ({}) },
  '@/lib/giftApi': {
    fetchGiftWallet: async () => { walletCalls += 1; return wallet; },
    fetchGiftHistory: async () => [],
    buyCoinsFromWorker: async () => null,
    sendGiftToWorker: async () => null,
  },
  '@/lib/config': { isApiConfigured: true },
};
const js = ts.transpileModule(fs.readFileSync('store/giftStore.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
  return mocks[id];
}, mod, mod.exports);

(async () => {
  const store = mod.exports.useGiftStore;
  await mod.exports.hydrateGiftStore();
  assert.equal(store.getState().balance, 75, 'fresh install loads the server wallet');
  assert.equal(store.getState().earned, 20);
  assert.equal(store.getState().spent, 5);
  assert.ok(walletCalls > 0);

  saved = JSON.stringify({ balance: 900, earned: 1, spent: 2 });
  wallet = { balance: 40, earned: 30, spent: 10 };
  await mod.exports.hydrateGiftStore();
  assert.equal(store.getState().balance, 40, 'server balance replaces cached balance');

  saved = '{bad json';
  wallet = { balance: 25, earned: 30, spent: 25 };
  await mod.exports.hydrateGiftStore();
  assert.equal(store.getState().balance, 25, 'a corrupt cache still loads the server wallet');
  console.log('Gift wallet hydration checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });

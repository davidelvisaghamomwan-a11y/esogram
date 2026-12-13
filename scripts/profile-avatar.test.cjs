const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

const owner = { id: 'owner-id', username: 'owner', avatar: 'old-photo' };
const other = { id: 'other-id', username: 'other', avatar: '' };
const profile = createStore((set) => ({ me: 'owner', users: { owner, other },
  updateAvatar: (avatar) => set((state) => ({ users: { ...state.users, [state.me]: { ...state.users[state.me], avatar } } })) }));
const accounts = createStore((set) => ({ activeId: 'account-id', accounts: [{ id: 'account-id', username: 'owner', avatar: 'old-photo' }],
  updateActive: (patch) => set((state) => ({ accounts: state.accounts.map((item) => item.id === state.activeId ? { ...item, ...patch } : item) })) }));
let response;
let upload;
let invalid = false;
const source = fs.readFileSync('lib/profileAvatar.ts', 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } }).outputText;
const mod = { exports: {} };
const mocks = {
  '@/lib/api': { fetchProfile: () => response },
  '@/lib/uploads': { toPickedMedia: (asset) => ({ mimeType: 'image/jpeg', ...asset }), validateMedia: () => invalid, uploadAvatar: () => upload },
  '@/store/accountStore': { useAccountStore: accounts },
  '@/store/profileStore': { useProfileStore: profile },
};
new Function('require', 'module', 'exports', js)((id) => {
  if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
  return mocks[id];
}, mod, mod.exports);
const { savePickedAvatar, refreshOtherAvatar } = mod.exports;

(async () => {
  upload = Promise.resolve({ url: 'https://example.test/avatar.jpg', mocked: false });
  assert.equal(await savePickedAvatar({ uri: 'file:///photo' }, 'owner', 'owner-id'), 'saved');
  assert.equal(profile.getState().users.owner.avatar, 'https://example.test/avatar.jpg');
  assert.equal(accounts.getState().accounts[0].avatar, 'https://example.test/avatar.jpg');
  upload = Promise.reject(new Error('offline'));
  await assert.rejects(savePickedAvatar({ uri: 'file:///photo' }, 'owner', 'owner-id'), /offline/);
  assert.equal(profile.getState().users.owner.avatar, 'https://example.test/avatar.jpg');
  invalid = true;
  await assert.rejects(savePickedAvatar({}, 'owner', 'owner-id'), /supported image/);
  invalid = false;
  let finish;
  upload = new Promise((resolve) => { finish = resolve; });
  const saving = savePickedAvatar({}, 'owner', 'owner-id');
  profile.setState({ me: 'other' });
  finish({ url: 'https://example.test/new.jpg', mocked: false });
  assert.equal(await saving, 'changed');
  assert.equal(profile.getState().users.other.avatar, '');
  profile.setState({ me: 'owner' });
  response = Promise.resolve({ id: 'other-id', username: 'other', avatar: 'https://example.test/other.jpg' });
  await refreshOtherAvatar('other', () => true);
  assert.equal(profile.getState().users.other.avatar, 'https://example.test/other.jpg');
  response = new Promise((resolve) => { finish = resolve; });
  const refreshing = refreshOtherAvatar('other', () => true);
  profile.setState((state) => ({ users: { ...state.users, other: { ...state.users.other, avatar: 'newer-photo' } } }));
  finish({ id: 'other-id', username: 'other', avatar: 'stale-photo' });
  await refreshing;
  assert.equal(profile.getState().users.other.avatar, 'newer-photo');
  response = Promise.resolve({ id: 'wrong-id', username: 'other', avatar: 'wrong-photo' });
  await refreshOtherAvatar('other', () => true);
  assert.equal(profile.getState().users.other.avatar, 'newer-photo');
  await refreshOtherAvatar('other', () => false);
  assert.equal(profile.getState().users.other.avatar, 'newer-photo');

  const uploadJs = ts.transpileModule(fs.readFileSync('lib/uploads.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } }).outputText;
  const uploadModule = { exports: {} };
  let request;
  const uploadMocks = {
    'react-native': { Platform: { OS: 'web' } }, 'expo-image-picker': {}, 'expo-video-thumbnails': {},
    './config': { API_BASE_URL: 'https://example.test', isApiConfigured: true }, './session': {},
    './api': { apiRequest: async (path, options, timeout) => { request = { path, options, timeout }; return { avatar_key: 'avatar/owner/image.jpg', avatar_url: 'https://example.test/image.jpg' }; } },
  };
  new Function('require', 'module', 'exports', uploadJs)((id) => {
    if (!(id in uploadMocks)) throw new Error(`Unexpected import ${id}`);
    return uploadMocks[id];
  }, uploadModule, uploadModule.exports);
  const oldFetch = global.fetch;
  global.fetch = async () => ({ blob: async () => new Blob(['synthetic'], { type: 'image/jpeg' }) });
  try {
    const result = await uploadModule.exports.uploadAvatar({ uri: 'blob:fixture', fileName: 'avatar.jpg', mimeType: 'image/jpeg' });
    assert.equal(result.url, 'https://example.test/image.jpg');
    assert.equal(request.path, '/api/me/avatar');
    assert.equal(request.options.method, 'POST');
    assert.ok(request.options.body instanceof FormData);
    assert.equal(request.timeout, 60000);
  } finally {
    global.fetch = oldFetch;
  }
  console.log('Profile avatar upload and refresh checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });

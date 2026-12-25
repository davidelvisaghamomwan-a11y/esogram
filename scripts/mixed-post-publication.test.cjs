const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

test('publishing a mixed carousel preserves order, edited video, and its poster', async () => {
  const uploads = [], qualities = [];
  let payload;
  const mock = {
    '@/lib/api': { createPost: async (body) => { payload = body; return { row: { id: 'post-1' } }; } },
    '@/lib/feed': { feedPostFromRow: (row) => row },
    '@/lib/locationApi': { attachPostLocation: async () => {} },
    '@/lib/media': { DEFAULT_QUALITY: 'balanced', optimizeMedia: async (asset, quality) => {
      qualities.push(quality);
      return { media: asset, poster: asset.kind === 'video' ? { uri: asset.uri + '.poster', kind: 'image' } : null,
        thumbnail: null, preview: null, metadata: {} };
    } },
    '@/lib/media/postPhoto': { preparePostMedia: async (asset) => ({ ...asset, kind: asset.type }) },
    '@/lib/media/photoMusic': { photoMusicSelection: () => ({ startTime: 0, duration: 15 }) },
    '@/lib/uploads': { isUploadApiConfigured: true, validateMedia: (asset, options) => asset.durationMs > 60000 && !options?.allowLongVideo ? 'tooLong' : null, uploadMedia: async (asset) => {
      uploads.push(asset.uri);
      return { key: asset.uri, url: asset.uri };
    } },
    '@/store/createStore': { useCreateStore: {} },
    '@/store/feedStore': { useFeedStore: { getState: () => ({ prependPost: () => {} }) } },
    '@/store/mediaPickerStore': { useMediaPickerStore: { getState: () => ({ clear: () => {} }) } },
    '@/store/profileStore': { useProfileStore: { getState: () => ({ addPost: () => 'local' }) } },
    '@/store/tagStore': { useTagStore: { getState: () => ({ savePostTags: () => {} }) } },
  };
  const js = ts.transpileModule(fs.readFileSync('lib/media/publishPost.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', js)((id) => {
    assert.ok(mock[id], `unexpected dependency ${id}`);
    return mock[id];
  }, mod.exports);
  const media = [
    { uri: 'photo-one', type: 'image' },
    { uri: 'edited-video', type: 'video', durationMs: 72000, editedExport: true },
    { uri: 'photo-two', type: 'image' },
  ];
  const result = await mod.exports.publishSinglePhotoPost({ media, caption: 'hello', tags: [], location: null,
    music: null, audience: 'Everyone' });
  assert.equal(result.serverId, 'post-1');
  assert.deepEqual(qualities, ['balanced', 'original', 'balanced']);
  assert.deepEqual(uploads, ['photo-one', 'edited-video', 'edited-video.poster', 'photo-two']);
  assert.equal(payload.imageKey, 'photo-one');
  assert.deepEqual(payload.carousel.map(({ imageKey, mediaType, posterKey }) => ({ imageKey, mediaType, posterKey })), [
    { imageKey: 'edited-video', mediaType: 'video', posterKey: 'edited-video.poster' },
    { imageKey: 'photo-two', mediaType: 'image', posterKey: null },
  ]);

  await mod.exports.publishSinglePhotoPost({ media, caption: 'Title', title: 'Title', linkUrl: 'https://example.test/',
    coverUri: 'custom-cover', highQualityUpload: true, tags: [], location: null, music: null, audience: 'Everyone' });
  assert.equal(payload.posterKey, 'custom-cover');
  assert.equal(payload.thumbKey, 'custom-cover');
  assert.equal(payload.imageKey, 'photo-one');
  assert.equal(payload.carousel.length, 2, 'a cover does not consume a carousel slot');
  assert.equal(payload.title, 'Title');
  assert.equal(payload.linkUrl, 'https://example.test/');
  assert.deepEqual(qualities.slice(3), ['original', 'original', 'original']);
});

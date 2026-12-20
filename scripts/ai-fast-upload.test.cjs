/**
 * Fast AI character upload checks + timings.
 *
 * Loads the real TypeScript modules (lib/media/aiPublish.ts, lib/aiUploadQueue.ts,
 * store/aiUploadStore.ts) and replaces the device encoder, uploader and API with
 * synthetic delays. This measures the queue and pipeline logic on Node only; it
 * does not measure real device encoding or network speed.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const { performance } = require('node:perf_hooks');

function loadTs(file, mocks, cache) {
  const resolved = path.resolve(file);
  if (cache.has(resolved)) return cache.get(resolved).exports;
  const source = fs.readFileSync(resolved, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  cache.set(resolved, mod);
  const localRequire = (spec) => {
    if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
    if (spec.startsWith('@/')) {
      const base = path.resolve(spec.slice(2));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, base, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return loadTs(candidate, mocks, cache);
      }
    }
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(resolved), spec);
      for (const candidate of [`${base}.ts`, base, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return loadTs(candidate, mocks, cache);
      }
    }
    return require(spec);
  };
  new Function('require', 'module', 'exports', js)(localRequire, mod, mod.exports);
  return mod.exports;
}

function makeStorage(latency = 1) {
  const map = new Map();
  return {
    map,
    async getItem(key) {
      await sleep(latency);
      return map.has(key) ? map.get(key) : null;
    },
    async setItem(key, value) {
      await sleep(latency);
      map.set(key, String(value));
    },
    async removeItem(key) {
      await sleep(latency);
      map.delete(key);
    },
  };
}

function fakeZustand() {
  return {
    create(initializer) {
      let state;
      const listeners = new Set();
      const set = (partial) => {
        const next = typeof partial === 'function' ? partial(state) : partial;
        state = { ...state, ...next };
        for (const listener of listeners) listener(state);
      };
      const get = () => state;
      state = initializer(set, get);
      const hook = (selector) => selector(state);
      hook.getState = get;
      hook.setState = set;
      hook.subscribe = (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      };
      return hook;
    },
  };
}

const delay = { optimize: 30, low: 15, upload: 40, publish: 20 };
const calls = [];
const events = [];
let uploadSeq = 0;
let activeUploads = 0;
let maxActiveUploads = 0;
let publishImpl = null;
const uploadSequence = [];

const mediaMock = {
  DEFAULT_QUALITY: 'recommended',
  async optimizeMedia(media, choice, options = {}) {
    events.push('optimize');
    calls.push({ type: 'optimize', kind: media.kind, choice });
    await sleep(delay.optimize);
    options.onProgress?.('reading', 0);
    options.onProgress?.('compressing', 0.5);
    options.onProgress?.('thumbnails', 0.5);
    options.onProgress?.('done', 1);
    const base = media.fileName.replace(/\.[^.]+$/, '');
    const optimized = media.kind === 'video'
      ? { ...media, uri: `${media.uri}.h264.mp4`, fileName: `${base}.mp4`, mimeType: 'video/mp4', fileSize: 400 }
      : { ...media, uri: `${media.uri}.webp`, fileName: `${base}.webp`, mimeType: 'image/webp', fileSize: 120 };
    const thumb = { uri: `${media.uri}-thumb.jpg`, kind: 'image', fileName: `${base}-thumb.jpg`, mimeType: 'image/jpeg', width: 320, height: 320, fileSize: 20, durationMs: null };
    const preview = { uri: `${media.uri}-preview.jpg`, kind: 'image', fileName: `${base}-preview.jpg`, mimeType: 'image/jpeg', width: 1080, height: 1080, fileSize: 60, durationMs: null };
    const poster = media.kind === 'video' ? { ...preview, uri: `${media.uri}-poster.jpg`, fileName: `${base}-poster.jpg` } : null;
    return {
      media: optimized,
      thumbnail: thumb,
      preview,
      poster,
      metadata: {
        quality: choice,
        kind: media.kind,
        format: media.kind === 'video' ? 'h264-mp4' : 'webp',
        compression: 'lossy',
        original_mime_type: media.mimeType,
        optimized_mime_type: optimized.mimeType,
        original_bytes: 1000,
        optimized_bytes: optimized.fileSize,
        original_width: 1080,
        original_height: 1080,
        optimized_width: 1080,
        optimized_height: 1080,
        duration_ms: media.durationMs ?? null,
        frame_rate: null,
      },
      report: { quality: choice, compressed: true, reason: 'synthetic', savedBytes: 880, savedPercent: 88, warning: null },
    };
  },
  async makeLowQualityVideo(media, options = {}) {
    events.push('low');
    calls.push({ type: 'low', kind: media.kind });
    await sleep(delay.low);
    options.onProgress?.('compressing', 1);
    const base = media.fileName.replace(/\.[^.]+$/, '');
    return { ...media, uri: `${media.uri}.low.mp4`, fileName: `${base}.low.mp4`, mimeType: 'video/mp4', width: 640, height: 640, fileSize: 150 };
  },
};

const uploadMock = {
  async uploadAiMedia(media, kind, options = {}) {
    uploadSeq += 1;
    const file = media.fileName.replace(/[^\w.-]/g, '_');
    const key = `${kind}/staff-1/${String(uploadSeq).padStart(2, '0')}-${file}`;
    calls.push({ type: 'upload', kind, mimeType: media.mimeType, key, size: media.fileSize });
    uploadSequence.push({ kind, mimeType: media.mimeType, key });
    activeUploads += 1;
    maxActiveUploads = Math.max(maxActiveUploads, activeUploads);
    try {
      if (options.signal?.aborted) throw new Error('cancelled');
      for (let step = 1; step <= 4; step += 1) {
        await sleep(delay.upload / 4);
        if (options.signal?.aborted) throw new Error('cancelled');
        options.onProgress?.(step / 4);
      }
      return { key, url: `https://cdn.example.test/media/${key}`, mocked: false };
    } finally {
      activeUploads -= 1;
    }
  },
};

const apiMock = {
  aiCharacters: {
    async publishPrepared(input) {
      calls.push({ type: 'publish', input });
      if (publishImpl) return publishImpl(input);
      await sleep(delay.publish);
      return { id: 'post-1', ...(input.scheduledAt ? { scheduled_at: input.scheduledAt } : {}) };
    },
  },
};

const storage = makeStorage(1);
const cache = new Map();
const mocks = {
  '@react-native-async-storage/async-storage': storage,
  zustand: fakeZustand(),
  '@/lib/media': mediaMock,
  '@/lib/uploads': uploadMock,
  '@/lib/aiCharactersApi': apiMock,
};
const aiPublish = loadTs('lib/media/aiPublish.ts', mocks, cache);
const storeModule = loadTs('store/aiUploadStore.ts', mocks, cache);
const queue = loadTs('lib/aiUploadQueue.ts', mocks, cache);
const { useAiUploadStore, AI_UPLOAD_STORAGE_KEY } = storeModule;

const photo = (name, size = 1000) => ({
  uri: `file:///cache/${name}.jpg`, kind: 'image', fileName: `${name}.jpg`, mimeType: 'image/jpeg', width: 1080, height: 1080, fileSize: size, durationMs: null,
});
const video = (name, size = 12000) => ({
  uri: `file:///cache/${name}.mov`, kind: 'video', fileName: `${name}.mov`, mimeType: 'video/quicktime', width: 1280, height: 720, fileSize: size, durationMs: 9000,
});

async function waitFor(predicate, timeout = 4000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await sleep(4);
  }
}

function resetQueue() {
  queue.resetAiUploadQueueForTests();
  useAiUploadStore.setState({ jobs: [], completedTick: 0 });
}

(async () => {
  // 1. Photo pipeline: WebP compression happens before the first upload byte.
  calls.length = 0;
  events.length = 0;
  uploadSequence.length = 0;
  const progressPhoto = [];
  const photoResult = await aiPublish.uploadPreparedAiPost({
    characterId: 'c1',
    body: 'Two photos',
    photos: [photo('a'), photo('b')],
    onProgress: (fraction, label) => progressPhoto.push({ fraction, label }),
  });
  assert.equal(photoResult.id, 'post-1');
  assert.equal(events[0], 'optimize');
  assert.ok(events.indexOf('optimize') < events.indexOf('optimize') + 1);
  const firstUpload = calls.findIndex((call) => call.type === 'upload');
  const lastOptimizeBeforeFirstUpload = calls.slice(0, firstUpload).every((call) => call.type === 'optimize');
  assert.ok(firstUpload > 0 && lastOptimizeBeforeFirstUpload, 'all photos optimize before the first upload');
  const optimizedCalls = calls.filter((call) => call.type === 'optimize');
  assert.equal(optimizedCalls.length, 2);
  assert.ok(optimizedCalls.every((call) => call.choice === 'recommended' && call.kind === 'image'));
  const photoUploads = calls.filter((call) => call.type === 'upload');
  assert.equal(photoUploads.length, 6, 'main + thumbnail + preview for each photo');
  assert.ok(photoUploads.every((call) => call.kind === 'ai-character'));
  assert.equal(photoUploads.filter((call) => call.mimeType === 'image/webp').length, 2, 'photos upload as WebP');
  assert.equal(photoUploads.filter((call) => call.mimeType === 'image/jpeg').length, 4, '320 px and 1080 px JPEG variants');
  const photoPublish = calls.find((call) => call.type === 'publish').input;
  assert.equal(photoPublish.characterId, 'c1');
  assert.equal(photoPublish.body, 'Two photos');
  assert.equal(photoPublish.mediaKeys.length, 2);
  assert.ok(photoPublish.mediaKeys.every((key) => key.startsWith('ai-character/staff-1/')));
  assert.equal(photoPublish.thumbKeys.length, 2);
  assert.equal(photoPublish.previewKeys.length, 2);
  assert.ok(photoPublish.thumbKeys.every(Boolean) && photoPublish.previewKeys.every(Boolean));
  assert.equal(photoPublish.thumbKey, photoPublish.thumbKeys[0]);
  assert.equal(photoPublish.previewKey, photoPublish.previewKeys[0]);
  assert.equal(photoPublish.videoKey, undefined);
  assert.equal(photoPublish.mediaMetadata.format, 'webp');
  assert.ok(progressPhoto.length >= 8);
  for (let i = 1; i < progressPhoto.length; i += 1) assert.ok(progressPhoto[i].fraction >= progressPhoto[i - 1].fraction - 1e-9, 'progress never moves back');
  assert.ok(progressPhoto[0].fraction >= 0 && progressPhoto[progressPhoto.length - 1].fraction === 1);
  assert.equal(photoPublish.thumbKeys[0], uploadSequence[1].key);
  console.log('Photo pipeline: optimize before upload, WebP main, thumbnail + preview variants, publish keys');

  // 2. Video pipeline: H.264 main + smaller H.264 quality + poster + thumbnail + preview.
  calls.length = 0;
  events.length = 0;
  uploadSequence.length = 0;
  delay.upload = 40;
  const videoResult = await aiPublish.uploadPreparedAiPost({ characterId: 'c1', body: 'Clip', video: video('clip') });
  assert.equal(videoResult.id, 'post-1');
  assert.ok(calls.findIndex((call) => call.type === 'optimize') < calls.findIndex((call) => call.type === 'low'));
  assert.ok(calls.findIndex((call) => call.type === 'low') < calls.findIndex((call) => call.type === 'upload'));
  const videoOptimize = calls.find((call) => call.type === 'optimize');
  assert.equal(videoOptimize.kind, 'video');
  const videoUploads = calls.filter((call) => call.type === 'upload');
  assert.equal(videoUploads.length, 5, 'main video, thumbnail, poster, preview, low video');
  const mp4Uploads = videoUploads.filter((call) => call.mimeType === 'video/mp4');
  assert.equal(mp4Uploads.length, 2, 'main H.264 and low H.264 qualities');
  assert.equal(videoUploads.filter((call) => call.mimeType === 'image/jpeg').length, 3);
  const videoPublish = calls.find((call) => call.type === 'publish').input;
  assert.ok(videoPublish.videoKey.startsWith('ai-character/staff-1/'));
  assert.deepEqual(videoPublish.mediaKeys, [videoPublish.videoKey]);
  assert.ok(videoPublish.posterKey && videoPublish.thumbKey && videoPublish.previewKey && videoPublish.lowKey);
  assert.ok(videoPublish.lowKey.endsWith('.low.mp4'));
  assert.notEqual(videoPublish.thumbKey, videoPublish.previewKey);
  assert.equal(videoPublish.mediaMetadata.kind, 'video');
  assert.equal(videoPublish.mediaMetadata.format, 'h264-mp4');
  assert.equal(videoPublish.mediaMetadata.low.format, 'h264-mp4');
  console.log('Video pipeline: H.264 main + low quality, poster, thumbnail, preview, publish keys');

  // 3. Scheduled post uses the private ai-scheduled namespace.
  calls.length = 0;
  uploadSequence.length = 0;
  const when = '2026-12-21T10:00:00.000Z';
  const scheduled = await aiPublish.uploadPreparedAiPost({ characterId: 'c1', body: 'Later', photos: [photo('s')], scheduledAt: when });
  assert.equal(scheduled.scheduled_at, when);
  assert.ok(calls.filter((call) => call.type === 'upload').every((call) => call.kind === 'ai-scheduled' && call.key.startsWith('ai-scheduled/')));
  assert.equal(calls.find((call) => call.type === 'publish').input.scheduledAt, when);
  console.log('Scheduled pipeline: ai-scheduled key namespace and scheduledAt passed to publish');

  // 4. Background queue: enqueue returns at once and the job is persisted before upload.
  resetQueue();
  storage.map.clear();
  calls.length = 0;
  uploadSequence.length = 0;
  maxActiveUploads = 0;
  delay.optimize = 30;
  delay.low = 15;
  delay.upload = 40;
  delay.publish = 20;
  const uploadStart = performance.now();
  const jobA = queue.enqueueAiPost({ characterId: 'c1', characterName: 'Nova', body: 'Background A', photos: [photo('bg')], previewUri: 'file:///cache/bg.jpg' });
  const enqueueMs = performance.now() - uploadStart;
  assert.ok(enqueueMs < 30, `enqueue must return at once (took ${enqueueMs.toFixed(2)} ms)`);
  const immediate = useAiUploadStore.getState().jobs.find((job) => job.id === jobA.id);
  assert.ok(immediate, 'saved in the queue at once');
  assert.ok(['queued', 'preparing', 'uploading'].includes(immediate.status));
  assert.equal(immediate.previewUri, 'file:///cache/bg.jpg');
  await sleep(2);
  const savedRaw = storage.map.get(AI_UPLOAD_STORAGE_KEY);
  assert.ok(savedRaw, 'job persisted to AsyncStorage before upload finishes');
  const savedJobs = JSON.parse(savedRaw);
  assert.ok(savedJobs.some((job) => job.id === jobA.id && job.body === 'Background A'), 'saved job keeps the optimistic post');
  assert.equal(maxActiveUploads <= 1, true);
  assert.ok(calls.filter((call) => call.type === 'publish').length === 0, 'publish has not happened yet when enqueue returns');
  const jobStart = performance.now();
  await waitFor(() => useAiUploadStore.getState().completedTick === 1);
  const backgroundMs = performance.now() - jobStart;
  const finished = useAiUploadStore.getState().jobs.find((job) => job.id === jobA.id);
  assert.equal(finished.status, 'done');
  assert.equal(finished.progress, 100);
  assert.equal(finished.resultId, 'post-1');
  assert.ok(finished.phase === 'Published');
  assert.ok(backgroundMs >= 30 + 40 * 3 + 20 - 15, 'upload ran fully in the background');
  await sleep(5); // the AsyncStorage write is asynchronous
  const afterSave = JSON.parse(storage.map.get(AI_UPLOAD_STORAGE_KEY) || '[]');
  assert.equal(afterSave.some((job) => job.id === jobA.id), false, 'finished job leaves the saved queue');

  // 5. Two posts queue one at a time and both keep the UI non-blocking.
  resetQueue();
  calls.length = 0;
  uploadSequence.length = 0;
  maxActiveUploads = 0;
  delay.upload = 25;
  const firstStart = performance.now();
  const jobB = queue.enqueueAiPost({ characterId: 'c1', characterName: 'Nova', body: 'B', photos: [photo('b1')] });
  const jobC = queue.enqueueAiPost({ characterId: 'c2', characterName: 'Orion', body: 'C', video: video('c1') });
  const twoEnqueueMs = performance.now() - firstStart;
  assert.ok(twoEnqueueMs < 40, `two enqueues return at once (took ${twoEnqueueMs.toFixed(2)} ms)`);
  assert.ok(jobB.id !== jobC.id);
  assert.equal(useAiUploadStore.getState().jobs.length >= 2, true);
  await waitFor(() => useAiUploadStore.getState().completedTick === 2, 6000);
  assert.equal(maxActiveUploads, 1, 'queue uploads one job at a time');
  const publishedBodies = calls.filter((call) => call.type === 'publish').map((call) => call.input.body);
  assert.deepEqual(publishedBodies, ['B', 'C'], 'posts upload in the order they were saved');
  console.log(`Timing: enqueue returned in ${enqueueMs.toFixed(2)} ms; background upload finished in ${backgroundMs.toFixed(1)} ms (simulated delays); two enqueues in ${twoEnqueueMs.toFixed(2)} ms`);

  // 6. Failure stays in the queue with its error; retry publishes it.
  resetQueue();
  calls.length = 0;
  uploadSequence.length = 0;
  delay.upload = 10;
  let attempts = 0;
  publishImpl = async (input) => {
    attempts += 1;
    if (attempts === 1) throw new Error('network down');
    return { id: 'post-retry' };
  };
  const jobD = queue.enqueueAiPost({ characterId: 'c1', characterName: 'Nova', body: 'Retry me', photos: [photo('r')] });
  await waitFor(() => useAiUploadStore.getState().jobs.find((job) => job.id === jobD.id)?.status === 'failed');
  const failed = useAiUploadStore.getState().jobs.find((job) => job.id === jobD.id);
  assert.equal(failed.error, 'network down');
  assert.ok(JSON.parse(storage.map.get(AI_UPLOAD_STORAGE_KEY)).some((job) => job.id === jobD.id && job.status === 'failed'));
  queue.retryAiUpload(jobD.id);
  await waitFor(() => useAiUploadStore.getState().jobs.find((job) => job.id === jobD.id)?.status === 'done');
  assert.equal(useAiUploadStore.getState().jobs.find((job) => job.id === jobD.id).resultId, 'post-retry');
  assert.equal(attempts, 2);
  publishImpl = null;
  console.log('Queue failure + retry: failed job stays saved with its error, retry completes');

  // 7. Cancel stops a running upload and removes it from the queue.
  resetQueue();
  calls.length = 0;
  uploadSequence.length = 0;
  delay.upload = 120;
  publishImpl = async () => { throw new Error('should not publish a cancelled job'); };
  const jobE = queue.enqueueAiPost({ characterId: 'c1', characterName: 'Nova', body: 'Cancel me', photos: [photo('x')] });
  await waitFor(() => useAiUploadStore.getState().jobs.find((job) => job.id === jobE.id)?.status === 'uploading');
  queue.cancelAiUpload(jobE.id);
  await waitFor(() => !useAiUploadStore.getState().jobs.some((job) => job.id === jobE.id));
  assert.equal(calls.some((call) => call.type === 'publish'), false);
  publishImpl = null;
  console.log('Queue cancel: aborted upload is removed without a publish');

  // 8. Restart: an interrupted saved job resumes and publishes.
  await sleep(5); // let the cancelled job's last AsyncStorage write finish
  resetQueue();
  calls.length = 0;
  uploadSequence.length = 0;
  delay.upload = 10;
  storage.map.set(AI_UPLOAD_STORAGE_KEY, JSON.stringify([{
    id: 'saved-job', characterId: 'c1', characterName: 'Nova', body: 'After restart', scheduledAt: null,
    photos: [photo('resume')], video: null, previewUri: 'file:///cache/resume.jpg',
    status: 'uploading', progress: 45, phase: 'Uploading photo', error: null,
    createdAt: Date.now(), updatedAt: Date.now(), resultId: null, resultScheduledAt: null,
  }]));
  await queue.resumeAiUploads();
  await waitFor(() => useAiUploadStore.getState().completedTick === 1);
  const resumed = useAiUploadStore.getState().jobs.find((job) => job.id === 'saved-job');
  assert.equal(resumed.status, 'done');
  assert.equal(calls.filter((call) => call.type === 'publish').length, 1);
  assert.equal(calls.find((call) => call.type === 'publish').input.body, 'After restart');
  console.log('Queue resume: interrupted saved job re-queued, finished and published');

  // 9. Source wiring checks.
  const studio = fs.readFileSync('app/studio/characters.tsx', 'utf8');
  assert.ok(studio.includes('enqueueAiPost('));
  assert.ok(studio.includes('resumeAiUploads()'));
  assert.ok(studio.includes('retryAiUpload('));
  assert.ok(studio.includes('cancelAiUpload('));
  assert.ok(studio.includes('Background uploads'));
  assert.ok(!studio.includes('await aiCharacters.publish('), 'publish no longer blocks the studio');
  const apiSource = fs.readFileSync('lib/aiCharactersApi.ts', 'utf8');
  assert.ok(apiSource.includes('publishPrepared'));
  assert.ok(apiSource.includes('rememberCharacterDirectory'));
  assert.ok(apiSource.includes('optimizeMedia(photo'));
  const optimizeSource = fs.readFileSync('lib/media/optimize.ts', 'utf8');
  assert.ok(optimizeSource.includes('export async function makeLowQualityVideo'));
  assert.ok(optimizeSource.includes("preserveMetadata: false"));
  const uploadsSource = fs.readFileSync('lib/uploads.ts', 'utf8');
  assert.ok(uploadsSource.includes('uploadAiMedia'));
  assert.ok(uploadsSource.includes("'ai-character' | 'ai-scheduled'"));
  const reelSource = fs.readFileSync('lib/media/publishReel.ts', 'utf8');
  assert.ok(reelSource.includes('makeLowQualityVideo'));
  assert.ok(reelSource.includes('lowKey,'));
  console.log('Source wiring: studio queue, prepared publish, WebP/H.264 helpers, low video quality');

  console.log('AI fast upload checks passed');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

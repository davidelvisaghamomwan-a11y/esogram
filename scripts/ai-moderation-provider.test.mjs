import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifySightengineResult, scanMediaWithSightengine } from '../worker/src/ai-moderation.js';
import { captionIssue, characterCount, mentionsIn, STORY_TEXT_LIMIT } from '../lib/textLimits.js';

const env = { AI_MODERATION_ENABLED: 'true', SIGHTENGINE_API_USER: 'synthetic-user', SIGHTENGINE_API_SECRET: 'synthetic-secret' };
const media = { bytes: new Uint8Array([1, 2, 3]), mimeType: 'video/mp4', fileName: 'clip.mp4' };
const nativeFetch = globalThis.fetch;
const originalError = console.error;
let response = { status: 'success', data: { frames: [{ nudity: { sexual_activity: 0.01, sexual_display: 0.01, erotica: 0.01 } }] } };
let providerCalls = 0;
globalThis.fetch = async (url, options) => {
  providerCalls++;
  assert.equal(url, options.body.get('media').type.startsWith('video/')
    ? 'https://api.sightengine.com/1.0/video/check-sync.json'
    : 'https://api.sightengine.com/1.0/check.json');
  assert.equal(options.body.get('api_user'), 'synthetic-user');
  assert.equal(options.body.get('models'), 'nudity-2.1,violence,weapon,gore-2.0,offensive-2.0,self-harm,recreational_drug');
  return Response.json(response, { status: response.status === 'success' ? 200 : 400 });
};

try {
  assert.equal((await scanMediaWithSightengine(env, media)).decision, 'approved');
  // A fully clothed fashion photo can score high as suggestive or very_suggestive.
  // That alone must not put it behind a sensitive-content cover.
  const fashion = classifySightengineResult({ nudity: {
    sexual_activity: 0.01, sexual_display: 0.08, erotica: 0.02, very_suggestive: 0.91, suggestive: 0.95,
  } });
  assert.equal(fashion.decision, 'approved');
  assert.equal(classifySightengineResult({ nudity: { sexual_display: 0.55, very_suggestive: 0.2 } }).decision, 'review');
  response = { status: 'success', data: { frames: [{ nudity: { sexual_activity: 0.95 } }] } };
  assert.equal((await scanMediaWithSightengine(env, media)).decision, 'blocked');
  response = { status: 'failure', error: { code: 710, message: 'synthetic-secret' } };
  await assert.rejects(() => scanMediaWithSightengine(env, media), (error) =>
    error.providerCode === 710 && error.providerStatus === 400 && !error.message.includes('synthetic-secret'));

  const source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function inspectR2Media(');
  const end = source.indexOf('\nfunction combineModerationResults(', start);
  assert.ok(start >= 0 && end > start);
  class HttpError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
  const inspect = new Function('scanMediaWithSightengine', 'HttpError', source.slice(start, end) + '\nreturn inspectR2Media;')(scanMediaWithSightengine, HttpError);
  const logs = [];
  console.error = (...args) => logs.push(args);
  const fixture = { ...env, FILES: {
    head: async () => ({ size: media.bytes.length }),
    get: async () => ({ httpMetadata: { contentType: 'video/mp4' }, arrayBuffer: async () => media.bytes }),
  } };
  let calls = providerCalls;
  const video = await inspect(fixture, 'private/path/clip.mp4', 'video/mp4');
  assert.equal(video.category, 'video_scan_excluded');
  assert.equal(video.enabled, false);
  assert.equal(video.decision, 'approved');
  assert.equal(providerCalls, calls, 'uploaded video must not reach Sightengine');
  fixture.FILES.get = async () => ({ httpMetadata: { contentType: 'image/jpeg' }, arrayBuffer: async () => media.bytes });
  assert.ok(!JSON.stringify(logs).includes('synthetic-secret'));
  assert.ok(!JSON.stringify(logs).includes('private/path'));
  response = { status: 'failure', error: { code: 1, message: 'synthetic-secret' } };
  await assert.rejects(() => inspect(fixture, 'private/path/poster.jpg', 'image/jpeg'), { status: 503, code: 'moderation_unavailable' });
  assert.equal(providerCalls, calls + 1, 'image scans must still fail closed');
  assert.ok(!JSON.stringify(logs).includes('synthetic-secret'));
  calls = providerCalls;
  response = { status: 'success', nudity: { sexual_activity: 0.95 } };
  assert.equal((await inspect(fixture, 'private/path/poster.jpg', 'image/jpeg')).decision, 'blocked');
  assert.equal(providerCalls, calls + 1, 'image content must still be classified');
  fixture.FILES.get = async () => null;
  await assert.rejects(() => inspect(fixture, 'private/path/missing.mp4', 'video/mp4'), { status: 400, code: 'invalid_media' });
  fixture.FILES.get = async (key) => ({
    httpMetadata: { contentType: key.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4' },
    arrayBuffer: async () => media.bytes,
  });
  const editorHelpers = source.slice(source.indexOf('const EDITOR_DATA_LIMIT'), source.indexOf('function parseEditorData('));
  const createStart = source.indexOf('async function createPost(');
  const createEnd = source.indexOf('async function permanentlyDeletePostMedia(', createStart);
  assert.ok(createStart >= 0 && createEnd > createStart);
  const create = new Function('requireUser', 'postHashtags', 'inspectR2Media', 'HttpError', 'captionIssue',
    editorHelpers + source.slice(createStart, createEnd) + '\nreturn createPost;')(
    async () => ({ id: 'synthetic-user' }), () => [], inspect, HttpError, captionIssue
  );
  response = { status: 'failure', error: { code: 1, message: 'synthetic-secret' } };
  const request = new Request('https://fixture.test/api/posts', { method: 'POST', body: JSON.stringify({
    image_key: 'post/synthetic-user/clip.mp4', poster_key: 'post/synthetic-user/poster.jpg', media_type: 'video', caption: 'fixture',
  }) });
  await assert.rejects(() => create(request, fixture), { status: 503, code: 'moderation_unavailable' });

  // Exercise the post handler through insertion with a video and poster. The
  // provider only sees the poster; the video entitlement error cannot block it.
  const combineStart = source.indexOf('function combineModerationResults(');
  const combineEnd = source.indexOf('\nasync function saveAiModerationItem(', combineStart);
  const combine = new Function(source.slice(combineStart, combineEnd) + '\nreturn combineModerationResults;')();
  let batches = 0;
  fixture.DB = {
    prepare: () => ({ bind: () => ({}) }),
    batch: async () => { batches++; },
  };
  const publish = new Function('requireUser', 'postHashtags', 'inspectR2Media', 'HttpError', 'captionIssue', 'characterCount',
    'combineModerationResults', 'now', 'captionMentionTargets', 'saveAiModerationItem', 'postPayload', 'json', 'POST_AUDIENCES',
    editorHelpers + source.slice(createStart, createEnd) + '\nreturn createPost;')(
    async () => ({ id: 'synthetic-user' }), () => [], inspect, HttpError, captionIssue, characterCount, combine,
    () => '2026-01-01T00:00:00.000Z', async () => [], async () => null,
    async (_request, _env, id) => ({ id }), (payload, status) => ({ payload, status }),
    new Set(['EVERYONE', 'FOLLOWERS_ONLY', 'CLOSE_FRIENDS'])
  );
  response = { status: 'success', nudity: { sexual_activity: 0.01 } };
  calls = providerCalls;
  const published = await publish(new Request('https://fixture.test/api/posts', { method: 'POST', body: JSON.stringify({
    image_key: 'post/synthetic-user/clip.mp4', poster_key: 'post/synthetic-user/poster.jpg', media_type: 'video',
  }) }), fixture);
  assert.equal(published.status, 201);
  assert.equal(batches, 1);
  assert.equal(providerCalls, calls + 1, 'only the poster is scanned');

  // The story handler shares the same scanner boundary. A video story must
  // still publish when the video provider would reject video requests.
  const storyStart = source.indexOf('async function createStory(');
  const storyEnd = source.indexOf('\nasync function deleteStory(', storyStart);
  assert.ok(storyStart >= 0 && storyEnd > storyStart);
  let stories = 0;
  fixture.DB.prepare = () => ({ bind: () => ({ run: async () => { stories++; } }) });
  const createStory = new Function('requireUser', 'STORY_MEDIA_TYPES', 'STORY_AUDIENCES', 'HttpError', 'characterCount', 'STORY_TEXT_LIMIT', 'mentionsIn',
    'captionMentionTargets', 'now', 'inspectR2Media', 'one', 'saveAiModerationItem', 'mapStoryRow', 'json',
    source.slice(storyStart, storyEnd) + '\nreturn createStory;')(
    async () => ({ id: 'synthetic-user', username: 'synthetic' }), new Set(['IMAGE', 'VIDEO', 'TEXT', 'BOOMERANG']),
    new Set(['EVERYONE', 'CLOSE_FRIENDS']), HttpError, characterCount, STORY_TEXT_LIMIT, mentionsIn, async () => [],
    () => '2026-01-01T00:00:00.000Z', inspect, async () => null, async () => null,
    (_request, row) => row, (payload, status) => ({ payload, status })
  );
  calls = providerCalls;
  const story = await createStory(new Request('https://fixture.test/api/stories', { method: 'POST', body: JSON.stringify({
    media_type: 'VIDEO', media_key: 'story/synthetic-user/clip.mp4',
  }) }), fixture);
  assert.equal(story.status, 201);
  assert.equal(stories, 1);
  assert.equal(providerCalls, calls, 'video stories must not reach Sightengine');
  console.log('Uploaded videos bypass the scanner; image and poster moderation remain enforced.');
} finally {
  globalThis.fetch = nativeFetch;
  console.error = originalError;
}

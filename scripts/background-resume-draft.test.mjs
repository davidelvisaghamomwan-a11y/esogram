import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const { clipResumePosition, shouldReleaseEditorMedia } = await import('../lib/editorResume.ts');

const read = (path) => readFileSync(path, 'utf8');
const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
const layout = read('app/_layout.tsx');
const editorRoute = read('app/create-flow/editor.tsx');
const editorDraft = read('src/screens/TikTokStyleEditor/editorDraft.ts');
const feedVideo = read('components/posts/PostVideoPlayer.tsx');
const reelVideo = read('components/reels/ReelVideo.tsx');
const storyMedia = read('components/story/StoryMedia.tsx');

test('background release state applies only to background and inactive', () => {
  assert.equal(shouldReleaseEditorMedia('background'), true);
  assert.equal(shouldReleaseEditorMedia('inactive'), true);
  assert.equal(shouldReleaseEditorMedia('active'), false);
  assert.equal(shouldReleaseEditorMedia('unknown'), false);
});

test('editor video resumes from the same source frame after a player remount', () => {
  const base = { clipStart: 2, clipEnd: 20, timelineStart: 10, playhead: 15, clipSpeed: 2 };
  assert.equal(clipResumePosition(base), 12, 'global playhead maps through timeline speed and clip trim');
  assert.equal(clipResumePosition({ ...base, playhead: 0 }), 2, 'before the clip starts it holds the trim start');
  assert.equal(clipResumePosition({ ...base, playhead: 100 }), 20, 'past the clip end it holds the trim end');
  assert.equal(clipResumePosition({ ...base, clipSpeed: 0, playhead: 12 }), 4, 'invalid speed falls back to 1x');
});

test('shared editor releases players and saves metadata on background', () => {
  assert.match(editor, /setAppActive\(nextActive\)/);
  assert.match(editor, /clipResumePosition\(/);
  assert.match(editor, /resumePositionRef\.current =/);
  assert.match(editor, /setStatusAsync\(\{ positionMillis: Math\.round\(at \* 1000\), shouldPlay: shouldResume \}\)/);
  assert.match(editor, /\{appActive \? \(\s*<Video/);
  assert.match(editor, /writeEditorCheckpoint\(checkpointOwner\.current, \{ \.\.\.checkpoint/);
  assert.match(editor, /latestDraftRef\.current = \{[\s\S]*?clips, currentClip, speed/);
});

test('feed, reel and story players unload media in background and reload lazily', () => {
  assert.match(feedVideo, /const screenFocused = useIsFocused\(\);/);
  assert.match(feedVideo, /const shouldLoad = screenFocused && \(shouldLoadAudio \|\| prepare\) && appActive;/);
  assert.match(feedVideo, /const shouldLoadAudio = active && screenFocused;/);
  assert.ok(!feedVideo.includes('hasBeenVisible'), 'off-screen cards release their players instead of keeping them loaded');
  assert.match(feedVideo, /setAppActive\(false\);/);
  assert.match(feedVideo, /audioPlayer\.replace\(null\)/);
  assert.match(reelVideo, /setAppActive\(false\);/);
  assert.match(reelVideo, /if \(next !== 'active'\) \{[\s\S]*?player\.pause\(\); if \(musicUrl\) audioPlayer\.pause\(\);/);
  assert.match(storyMedia, /const playerSource = appActive \? source : null;/);
});

test('draft JSON stays small, rejects inline bitmaps and recovers only an interrupted session on a cold editor route', () => {
  assert.match(editorDraft, /SHARED_DRAFT_MAX_CHARS = 512_000/);
  assert.match(editorDraft, /data:image/);
  assert.match(editorDraft, /assertSmallDraftPayload\(payload,/);
  assert.match(editorRoute, /uid \? await readEditorCheckpoint\(uid\) : null/);
  assert.ok(!editorRoute.includes('loadSharedEditorDraft'), 'cold editor route does not load an old draft');
  assert.match(read('app/create/drafts.tsx'), /loadSharedEditorDraft/, 'saved editor drafts stay reachable from the explicit Drafts screen');
});

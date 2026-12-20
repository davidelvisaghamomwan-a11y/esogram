const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const read = (file) => fs.readFileSync(file, 'utf8');

/* -------------------------------------------------------------------------- */
/* Pure client helpers from lib/audioPage.ts                                  */
/* -------------------------------------------------------------------------- */

const transpiled = ts.transpileModule(read('lib/audioPage.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const audioModule = { exports: {} };
const customRequire = (name) => {
  if (name === './api') {
    return {
      ApiError: class ApiError extends Error {
        constructor(message, status) {
          super(message);
          this.status = status;
        }
      },
      apiRequest: async () => {
        throw new Error('network not available in this test');
      },
    };
  }
  if (name === './config') return { isApiConfigured: false };
  if (name === './audioPlayback') return { getTrackStreamUrl: () => null };
  if (name === './globalMusic') return {};
  if (name === './feed') return {};
  if (name === './reels') {
    return {
      isOriginalAudioId: (id) => /^(orig_|audio-original-)/.test(String(id ?? '')),
      mapReelRow: (row) => ({
        id: row.id,
        username: row.username,
        audio: {
          id: row.audio_id ?? `audio-original-${row.username}`,
          name: row.audio_name || 'Original audio',
          artist: row.audio_artist || row.username,
          isOriginal: !row.has_music,
        },
        views: row.views ?? 0,
        createdAt: row.created_at ?? '',
      }),
    };
  }
  throw new Error(`Unexpected import ${name}`);
};
new Function('require', 'module', 'exports', transpiled)(
  customRequire,
  audioModule,
  audioModule.exports
);
const {
  formatAudioTime,
  sortAudioGrid,
  audioPageFromReels,
  mapAudioInfo,
  mapAudioGridItem,
  toAudioTrack,
} = audioModule.exports;

assert.equal(formatAudioTime(0), '0:00');
assert.equal(formatAudioTime(6), '0:06');
assert.equal(formatAudioTime(65), '1:05');
assert.equal(formatAudioTime(-4), '0:00');

const sorted = sortAudioGrid([
  { id: 'low', views: 10, createdAt: '2026-01-03', isOriginalCreator: false },
  { id: 'high', views: 500, createdAt: '2026-01-01', isOriginalCreator: false },
  { id: 'original', views: 1, createdAt: '2025-12-01', isOriginalCreator: true },
  { id: 'newer', views: 10, createdAt: '2026-01-05', isOriginalCreator: false },
]);
assert.deepEqual(sorted.map((item) => item.id), ['original', 'high', 'newer', 'low'], 'original post first, then most viewed, then newest');

const sampleReels = [
  {
    id: 'post2', username: 'fan', audio: { id: 'orig_post1', name: 'Original audio', artist: 'creator', isOriginal: true },
    avatar: '', poster: '', video: 'https://cdn.test/fan.mp4', views: 400, createdAt: '2026-01-03', mediaKind: 'video',
  },
  {
    id: 'post1', username: 'creator', audio: { id: 'orig_post1', name: 'Original audio', artist: 'creator', isOriginal: true },
    avatar: 'https://cdn.test/creator.jpg', poster: '', video: 'https://cdn.test/original.mp4', views: 50, createdAt: '2026-01-01', mediaKind: 'video',
  },
  {
    id: 'other-audio', username: 'other', audio: { id: 'song-9', name: 'Song', artist: 'Artist', isOriginal: false },
    avatar: '', poster: '', video: '', views: 9999, createdAt: '2026-01-02', mediaKind: 'video',
  },
];
const fallback = audioPageFromReels('orig_post1', sampleReels);
assert.equal(fallback.info.id, 'orig_post1');
assert.equal(fallback.info.isOriginal, true);
assert.equal(fallback.info.title, 'Original audio');
assert.equal(fallback.info.username, 'creator');
assert.equal(fallback.info.reelsCount, 2, 'only reels with the same audio_id count');
assert.equal(fallback.info.plays, 450);
assert.equal(fallback.info.streamUrl, 'https://cdn.test/original.mp4', 'original audio streams from its source clip');
assert.deepEqual(fallback.items.map((item) => item.id), ['post1', 'post2'], 'original creator post is first even with fewer views');
assert.equal(fallback.items[0].isOriginalCreator, true);
assert.equal(fallback.items[1].isOriginalCreator, false);

const info = mapAudioInfo({
  id: 'orig_post1', title: 'Original audio', artist: 'creator', username: 'creator',
  avatar_url: 'https://cdn.test/a.jpg', artwork_url: null, is_original: 1,
  reels_count: 392, plays: 12000, stream_url: 'https://cdn.test/v.mp4', duration: 12, saved_by_me: true,
});
assert.equal(info.reelsCount, 392);
assert.equal(info.isOriginal, true);
assert.equal(info.savedByMe, true);
assert.equal(info.duration, 12);
const item = mapAudioGridItem({
  id: 'post1', username: 'creator', media_type: 'image', is_original_creator: 1,
  audio_id: 'orig_post1', audio_name: 'Original audio', audio_artist: 'creator', has_music: 0, views: 1335,
});
assert.equal(item.mediaKind, 'image');
assert.equal(item.isOriginalCreator, true);
const track = toAudioTrack(info, 'https://cdn.test/v.mp4');
assert.equal(track.id, 'orig_post1');
assert.equal(track.previewUrl, 'https://cdn.test/v.mp4');
assert.equal(track.title, 'Original audio');

/* -------------------------------------------------------------------------- */
/* Entry points: Home feed, Reels pill and profile reel                       */
/* -------------------------------------------------------------------------- */

const postHeader = read('components/posts/PostHeader.tsx');
assert.match(postHeader, /const audioId = post\.audio\?\.id \?\? `audio-original-\$\{post\.author\.username\}`/, 'Home audio line has an exact audio_id fallback');
assert.match(postHeader, /const audioLine = post\.audio[\s\S]*?· Original audio/, 'Home line shows "username · Original audio" or "song · artist"');
assert.match(postHeader, /onPress=\{openAudio\}[\s\S]*?Open audio \$\{audioLine\}/, 'the audio line is its own tappable control');
assert.match(postHeader, /router\.push\(`\/reels\/audio\/\$\{encodeURIComponent\(audioId\)\}`/, 'tap opens the audio page for that exact audio_id');

const reelFeed = read('components/reels/ReelFeed.tsx');
assert.match(reelFeed, /go\(`\/reels\/audio\/\$\{encodeURIComponent\(reel\.audio\.id\)\}`\)/, 'Reels and profile reels open the audio page by reel.audio.id');
const reelInfo = read('components/reels/ReelInfo.tsx');
assert.match(reelInfo, /const audioText = reel\.audio\?\.isOriginal[\s\S]*?· Original audio/, 'Reel music pill labels original audio');
assert.match(reelInfo, /\{reel\.audio\?\.id && audioText \? \([\s\S]*?onPress=\{onAudio\}/, 'the Reel pill is tappable for songs and original audio');
const profileScreen = read('components/profile/ProfileScreen.tsx');
assert.match(profileScreen, /go\('\/reel\/' \+ reelId \+ \(order \? '\?order=' \+ encodeURIComponent\(order\) : ''\)\)/, 'profile reels open the shared Reel player, which carries the same audio pill');
const postAudioRow = read('components/posts/PostAudioRow.tsx');
assert.match(postAudioRow, /\/reels\/audio\/\$\{encodeURIComponent\(audio\.id\)\}/, 'photo/video soundtrack rows open the same audio page by id');
const reelsLib = read('lib/reels.ts');
assert.match(reelsLib, /row\.has_music !== undefined && row\.has_music !== null\s*\? Boolean\(row\.has_music\)\s*: Boolean\(row\.audio_id && !isOriginalAudioId\(row\.audio_id\)\)/, 'client rows also mark orig_ ids as original audio, not catalogue music');

/* -------------------------------------------------------------------------- */
/* Audio page layout and actions                                              */
/* -------------------------------------------------------------------------- */

const audioPage = read('app/reels/audio/[audioId].tsx');
assert.match(audioPage, /const \{ audioId: raw \} = useLocalSearchParams/, 'page key is the route audioId');
assert.match(audioPage, /fetchAudioInfo\(audioId\)/, 'header and real count load by audio_id');
assert.match(audioPage, /fetchAudioReels\(audioId, 1, AUDIO_GRID_PAGE_SIZE\)/, 'grid loads by the same audio_id');
assert.match(audioPage, />Audio<\/Text>/, 'top bar title Audio');
assert.match(audioPage, /accessibilityLabel="Back"/, 'top bar back arrow');
assert.match(audioPage, /accessibilityLabel="Share audio"/, 'top bar share icon');
assert.match(audioPage, /saved \? 'bookmark' : 'bookmark-outline'/, 'bookmark fills when saved');
assert.match(audioPage, /accessibilityLabel="More options"/, 'top bar three-dot menu');
assert.match(audioPage, /\{reelsCount\} \{reelsCount === 1 \? 'reel' : 'reels'\}/, 'real reel count line');
assert.match(audioPage, /Original audio/, 'original audio title');
assert.match(audioPage, /onPress=\{openCreator\}[\s\S]*?Open \$\{info\?\.username \|\| info\?\.artist \|\| 'creator'\} profile/, 'creator username opens the profile');
assert.match(audioPage, /accessibilityLabel="Use audio"[\s\S]*?>Use audio<\/Text>/, 'blue full-width Use audio button');
assert.match(audioPage, /openCreateWithAudio\(\{[\s\S]*?id: info\.id,[\s\S]*?isOriginal: info\.isOriginal,/, 'Use audio sends the exact audio_id into Create');
assert.match(audioPage, /accessibilityLabel=\{playing \? 'Pause audio' : 'Play audio'\}/, 'play/pause control');
assert.match(audioPage, /onResponderMove=\{\(event\) => onScrub\(ratioFromEvent\(event\)\)\}[\s\S]*?accessibilityRole="adjustable"[\s\S]*?accessibilityLabel="Seek audio"/, 'draggable seek slider');
assert.match(audioPage, /player\.currentTime = seconds/, 'scrubbing seeks the player');
assert.match(audioPage, /if \(playing && focused && streamUrl && playerStatus !== 'error'\) player\.play\(\);\s*else player\.pause\(\);/, 'autoplay on open, pause off-screen');
assert.match(audioPage, /setPlaying\(false\);\s*try \{\s*player\.pause\(\);/, 'opening a reel pauses the audio');
assert.match(audioPage, /formatAudioTime\(remaining\)\} \/ \{formatAudioTime\(total\)\}/, 'remaining/total time on the right');
assert.match(audioPage, /numColumns=\{3\}/, 'three-column grid');
assert.match(audioPage, /const tileHeight = Math\.round\(\(tileWidth \* 4\) \/ 3\)/, 'tall 3:4 thumbnails');
assert.match(audioPage, /onEndReached=\{\(\) => void loadMore\(\)\}/, 'infinite scroll pagination');
assert.match(audioPage, /item\.isOriginalCreator \?[\s\S]*?<Text style=\{styles\.originalPillText\}>Original<\/Text>/, 'Original pill on the first/original tile');
assert.match(audioPage, /formatCount\(item\.views\)/, 'view count in short format');
assert.match(audioPage, /go\(`\/reel\/\$\{encodeURIComponent\(item\.id\)\}\?\$\{query\.join\('&'\)\}`\)/, 'tile opens the reel with the audio grid order');
assert.match(audioPage, /order=\$\{encodeURIComponent\(order\.join\(','\)\)\}/, 'swipe order continues through reels using this audio only');
assert.match(audioPage, /useReelsStore\.getState\(\)\.mergeReels\(videos\)/, 'grid reels are added to the player store for swiping');
assert.match(audioPage, /Share\.share\(\{[\s\S]*?message: shareLink/, 'share sheet carries the audio link');
assert.match(audioPage, /generateAudioLink\(audioId\)/, 'audio link uses the share link helper');
assert.match(audioPage, /useMusicStore\.getState\(\)\.toggleSave\(audioId, toAudioTrack\(info, streamUrl\)\)/, 'bookmark saves to Saved Audios');
assert.match(audioPage, /saveAudioRemote\(audioId, next\)/, 'bookmark syncs to the server');
assert.match(audioPage, /Report audio/, 'three-dot menu has Report audio');
assert.match(audioPage, /Copy link/, 'three-dot menu and share sheet have Copy link');
assert.match(audioPage, /reportAudioRemote\(audioId, 'audio'\)/, 'Report audio calls the report endpoint');
assert.match(audioPage, /useTheme\(\)/, 'page follows the active theme, dark or light');

/* -------------------------------------------------------------------------- */
/* Create flow: Use audio attaches the same audio_id                          */
/* -------------------------------------------------------------------------- */

const createFlow = read('src/navigation/createFlow.ts');
assert.match(createFlow, /export function openCreateWithAudio\(audio: CreateAudioPreset\)/, 'Use audio opens the Create flow');
assert.match(createFlow, /createAudioPreset = \{ \.\.\.audio \}/, 'the audio preset waits for the picker and editor');
assert.match(createFlow, /router\.push\(cameraPath\('reel'\) as Href\)/, 'Use audio opens the Create camera/picker');
assert.match(createFlow, /audio: record\.audio === null \? null : recordAudio \?\? createAudioPreset/, 'the preset travels into the Editor handoff');

const camera = read('src/screens/CameraScreen.tsx');
assert.match(camera, /const audioPreset = getCreateAudioPreset\(\)/, 'Create picker shows the chosen sound');
assert.match(camera, /audioPreset\.isOriginal \? 'Original audio' : audioPreset\.title/, 'audio chip names the chosen sound');
assert.match(camera, /audio: audioPreset \?\? undefined/, 'picker passes the chosen sound to the Editor');

const editorRoute = read('app/create-flow/editor.tsx');
assert.match(editorRoute, /initialAudio=\{handoff\.audio \?\? null\}/, 'editor route passes the chosen sound');
const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
assert.match(editor, /initialAudio\?: \{ id: string; title: string; artist: string; isOriginal\?: boolean; streamUrl\?: string \} \| null/, 'editor accepts the audio preset');
assert.match(editor, /useState<MusicChoice \| null>\(\(\) =>\s*initialAudio\s*\? \{/, 'editor preselects the sound as music');
assert.match(editor, /previewUrl: initialAudio\.streamUrl,\s*isOriginal: initialAudio\.isOriginal/, 'screen keeps the original flag and stream URL');
assert.match(editor, /music\.previewUrl \|\| getAudiusStreamUrl\(music\.id\)/, 'player previews original and catalogue audio');
assert.match(editor, /const usingOriginalAudio = Boolean\(music\?\.isOriginal\)/, 'original audio is attached without mixing a catalogue track');
assert.match(editor, /audioId: music\.id, audioName: 'Original audio', audioArtist: music\.artist/, 'publishing sends the exact audio_id');
assert.match(editor, /music: usingOriginalAudio \? null : music,\s*\.\.\.attachedAudio/, 'reel publish carries the attached audio');
assert.match(editor, /\.\.\.attachedAudio,\s*videoVolume/, 'photo post publish carries the attached audio');

const publishReel = read('lib/media/publishReel.ts');
assert.match(publishReel, /audioArtist\?: string;/, 'reel publisher accepts the audio artist');
assert.match(publishReel, /input\.audioId\s*\?\s*\{ id: input\.audioId, name: input\.audioName \?\? 'Audio', artist: input\.audioArtist \?\? '', artworkUrl: null \}/, 'reel publisher stores the attached audio_id');
const publishPost = read('lib/media/publishPost.ts');
assert.match(publishPost, /audioId\?: string;/, 'photo publisher accepts an attached audio_id');
assert.match(publishPost, /: input\.audioId\s*\?\s*\{\s*id: input\.audioId,/, 'photo publisher stores the attached audio_id');

const gallery = read('src/screens/GalleryPicker.tsx');
assert.match(gallery, /navigation\.navigate\('Editor', \{[\s\S]*?direct: true/, 'gallery picker opens the shared Editor');
assert.match(createFlow, /routeTo\(name: string, params: unknown, replace: boolean\)[\s\S]*?audio: record\.audio === null/, 'gallery route also picks up the pending sound');

console.log('Audio page and Create flow checks passed');

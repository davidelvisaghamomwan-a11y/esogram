const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');
const slice = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing block: ${start}`);
  return source.slice(from, to);
};

const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');

/* Footer: Sound (crossed music note) | Volume. Sound mutes only added music. */
const footer = slice(editor, '<View style={styles.musicFooter}>', '{/* Full-screen text screen');
assert.equal((footer.match(/<Pressable/g) || []).length, 2, 'the footer has only Sound and Volume');
assert.ok(!footer.includes('originalOn') && !footer.includes('toggleSheetOriginal'), 'the footer has no Original toggle');
assert.match(editor, /import \{ Ionicons, MaterialCommunityIcons \} from '@expo\/vector-icons';/, 'the music-off icon is imported');
assert.match(footer, /accessibilityLabel=\{musicMuted \? 'Sound off' : 'Sound on'\}/, 'the Sound button names its on and off states');
assert.match(footer, /onPress=\{toggleMusicMuted\}/, 'the Sound button toggles the mute state');
assert.match(footer, /name=\{musicMuted \? 'music-off' : 'music-note'\}/, 'muted shows a crossed music note; unmuted shows a normal note');
assert.match(footer, /color=\{musicMuted \? SHEET_MUTED : colors\.danger\}/, 'muted is grey; unmuted is red and active');
assert.match(footer, /\{musicMuted \? 'Sound off' : 'Sound on'\}/, 'the visible label reads Sound off or Sound on');
assert.match(footer, /styles\.musicFooterLabelMuted : styles\.musicFooterLabelActive/, 'the label is greyed when off and bold red when on');
assert.match(editor, /musicFooterButton: \{ flex: 1, minHeight: TOUCH \+ 16,/, 'the Sound button has a big tap area');
assert.match(editor, /musicFooterLabelActive: \{ color: colors\.danger, fontWeight: '700' \},/, 'the on label is bold and red');
assert.match(editor, /musicFooterLabelMuted: \{ color: SHEET_MUTED, fontWeight: '500' \},/, 'the off label is greyed');

const toggle = slice(editor, 'const toggleMusicMuted = useCallback', '// The song list keeps the video');
assert.match(toggle, /lightHaptic\(\);/, 'Sound gives a light haptic on toggle');
assert.match(toggle, /setMusicMuted\(\(value\) => !value\);/, 'Sound flips only the added-music mute state');
assert.ok(!/videoRef|pauseAsync|setMusicVolume|videoVolume/.test(toggle), 'Sound never pauses the video or changes a volume slider');

/* Muting is a volume of zero: the song keeps playing in place and keeps its slider level. */
const derived = slice(editor, 'const effectiveMusicVolume =', 'const musicActive =');
assert.match(derived, /const effectiveMusicVolume = musicMuted && !volumePageOpen \? 0 : previewMusicVolume;/, 'Sound off sets the effective level to zero without touching the slider');
assert.match(derived, /const musicLive =[\s\S]*?Boolean\(music\) &&/, 'the chosen song stays loaded while muted');
const musicLiveBlock = slice(editor, 'const musicLive =', 'const musicLiveRef = useRef');
assert.ok(!musicLiveBlock.includes('musicMuted'), 'muting does not pause or stop the chosen song');
assert.match(musicLiveBlock, /soundOpen && soundView === 'list' && !previewId && \(clip\?\.type === 'video' \? playing : true\)/, 'the chosen song keeps playing behind the song list');
assert.match(editor, /const musicActive = Boolean\(music\) && musicLive && !musicMuted;/, 'the top pill is active only when the song is not muted');
assert.match(editor, /volume: effectiveMusicVolumeRef\.current \}/, 'a loaded song starts at its effective level');
assert.match(editor, /await sound\.setVolumeAsync\(effectiveMusicVolumeRef\.current\)\.catch\(\(\) => \{\}\);/, 'a loaded song sets its effective level');

const volumeEffect = slice(editor, '// The level follows the slider, or zero while Sound is off', '// Dragging the Original slider');
assert.match(volumeEffect, /if \(musicMuted && !volumePageOpen\) \{\s*void sound\.setVolumeAsync\(0\)\.catch\(\(\) => \{\}\);\s*return;\s*\}/, 'muting sets the music player to zero at once');
assert.match(volumeEffect, /sound\.setVolumeAsync\(previewMusicVolume\)/, 'unmuting restores the slider volume, not full blast');
assert.ok(!volumeEffect.includes('setPositionAsync') && !volumeEffect.includes('pauseAsync') && !volumeEffect.includes('playAsync'), 'the mute volume change never seeks, pauses or restarts the song');
assert.match(volumeEffect, /\}, \[previewMusicVolume, musicLive, music, musicMuted, volumePageOpen\]\);/, 'the level follows mute changes live');

const sheetEffect = slice(editor, '// The song list keeps the video', 'const favoriteTracks = useMemo');
assert.ok(!sheetEffect.includes('setPlaying(false)'), 'opening the song list keeps the video playing');
assert.match(sheetEffect, /if \(soundView === 'volume'\) \{\s*resumeVideoAfterSheet\.current = true;\s*setPlaying\(true\);\s*void player\.playAsync\(\)/, 'the Volume page plays the video');

/* Volume sliders stay separate: Original controls the video, Sound controls added music. */
const videoTag = slice(editor, '<Video', 'onPlaybackStatusUpdate');
assert.match(videoTag, /volume=\{previewVideoVolume\}/, 'the video keeps its own Original volume');
assert.match(videoTag, /shouldPlay=\{playing\}/, 'the video keeps its play state');

/* Both the top pill and the footer use the same mute toggle. */
assert.match(editor, /accessibilityLabel=\{musicMuted \? 'Unmute music' : 'Mute music'\}[\s\S]*?onPress=\{toggleMusicMuted\}/, 'the top bar mute uses the same toggle');

/* Story, Reel and photo post keep the slider level and save the mute state. */
const post = slice(editor, 'const post = useCallback', 'const uploadCoverPicture = useCallback');
assert.match(post, /musicVolume,\s*musicMuted,\s*audience: PHOTO_AUDIENCE\[audience\]/, 'photo posts send the slider level and mute state');
assert.match(post, /musicVolume,\s*musicMuted,\s*videoVolume:/, 'reels send the slider level and mute state');
assert.match(post, /buildEditorData\(\{ \.\.\.state, drawings: strokes, music, musicVolume, musicMuted,/, 'editor data saves the mute state');
const editorData = read('src/screens/TikTokStyleEditor/editorData.ts');
assert.match(editorData, /musicMuted\?: boolean;/, 'editor data types the mute state');
assert.match(editorData, /music_muted: state\.musicMuted === true,/, 'editor data uses the music_muted key');
const storyPost = slice(editor, 'const postStory = useCallback', 'const goNext = useCallback');
assert.match(storyPost, /music_volume: musicVolume,\s*music_muted: musicMuted,/, 'stories send the slider level and mute state');
assert.match(storyPost, /music: localMusic,\s*videoVolume,\s*musicVolume,\s*musicMuted,/, 'the local story ring carries the mute state');

const download = slice(editor, 'const downloadEdited = useCallback', '// Story posts the edited current photo');
assert.match(download, /musicVolume: musicMuted \? 0 : musicVolume,/, 'downloads use zero music volume when muted');
assert.match(download, /musicVolume: musicMuted \? 0 : musicVolume,/, 'video downloads use zero music volume when muted');

/* Reel and photo publishers. */
const publishReel = read('lib/media/publishReel.ts');
assert.match(publishReel, /musicMuted\?: boolean;/, 'the reel publisher accepts the mute state');
assert.match(publishReel, /musicVolume: input\.musicMuted \? 0 : input\.musicVolume \?\? 1,/, 'a muted reel mixes no added music');
assert.match(publishReel, /musicVolume: input\.musicVolume \?\? 1,\s*musicMuted: input\.musicMuted \?\? false,/, 'the reel post keeps the slider level and the mute state');
const publishPost = read('lib/media/publishPost.ts');
assert.match(publishPost, /musicMuted\?: boolean;/, 'the photo publisher accepts the mute state');
assert.match(publishPost, /musicVolume: input\.musicVolume \?\? 1,\s*musicMuted: input\.musicMuted \?\? false,/, 'the photo post keeps the slider level and the mute state');
const api = read('lib/api.ts');
assert.match(api, /music_muted: input\.musicMuted \?\? false,/, 'the post API sends music_muted');
assert.match(api, /musicMuted: input\.musicMuted \?\? false,/, 'the offline mock post keeps the mute state');

/* Worker: store the mute flag and return it with the music label. */
const worker = read('worker/src/index.js');
assert.match(worker, /ALTER TABLE posts ADD COLUMN music_muted INTEGER NOT NULL DEFAULT 0/, 'posts get a music_muted column');
assert.match(worker, /ALTER TABLE stories ADD COLUMN music_muted INTEGER NOT NULL DEFAULT 0/, 'stories get a music_muted column');
assert.match(worker, /p\.video_volume, p\.music_volume, p\.music_muted, p\.editor_data/, 'post lists return music_muted');
assert.match(worker, /music_muted: Number\(row\.music_muted \?\? 0\) === 1,\s*\};/, 'post audio includes music_muted');
assert.match(worker, /audio_start_at, audio_duration, video_volume, music_volume, music_muted,/, 'post inserts store music_muted');
assert.match(worker, /new Array\(39\)\.fill\('\?'\)/, 'the post insert binds music_muted');
assert.match(worker, /p\.audio_title, p\.audio_artist, p\.audio_artwork_url, p\.video_volume, p\.music_volume, p\.music_muted,/, 'reel lists return music_muted');
assert.match(worker, /audio_music_muted: Number\(row\.music_muted \?\? 0\) === 1,/, 'reels return audio_music_muted');
assert.match(worker, /video_volume, music_volume, music_muted, photo_x, photo_y\)/, 'story inserts store music_muted');
assert.match(worker, /music_volume: Number\(row\.music_volume \?\? 1\),\s*music_muted: Number\(row\.music_muted \?\? 0\) === 1,/, 'story rows return music_muted');

/* Playback: posted muted plays no added music, but the label stays. */
const feed = read('lib/feed.ts');
assert.match(feed, /musicMuted\?: boolean;/, 'feed audio carries the mute state');
assert.match(feed, /music_muted\?: number \| boolean \| null;/, 'feed rows read music_muted');
assert.match(feed, /musicMuted: row\.audio\.music_muted === true \|\| Number\(row\.audio\.music_muted \?\? 0\) === 1,/, 'feed maps music_muted');
const reels = read('lib/reels.ts');
assert.match(reels, /musicMuted\?: boolean;/, 'reel audio carries the mute state');
assert.match(reels, /audio_music_muted\?: number \| boolean \| null;/, 'reel rows read audio_music_muted');
assert.match(reels, /musicMuted: row\.audio_music_muted === true \|\| Number\(row\.audio_music_muted \?\? 0\) === 1,/, 'reels map audio_music_muted');
const postPlayer = read('components/posts/PostVideoPlayer.tsx');
assert.match(postPlayer, /const musicLevel = audio\?\.musicMuted \? 0 : clampVolume\(audio\?\.musicVolume\);/, 'muted posts play added music at zero');
assert.match(postPlayer, /audioPlayer\.muted = isMutedGlobal \|\| !audio\?\.id \|\| audio\?\.musicMuted \|\| musicLevel <= 0;/, 'muted posts keep the added-music player silent');
assert.match(postPlayer, /audio\.id\.startsWith\('audio-original-'\) \|\| audio\.musicMuted \|\| audio\.musicVolume === 0/, 'muted posts do not load the added music stream');
const reelPlayer = read('components/reels/ReelVideo.tsx');
assert.match(reelPlayer, /const musicId = reel\.audio\.isOriginal \|\| reel\.audio\.musicMuted \|\| reel\.audio\.musicVolume === 0 \? null : reel\.audio\.id;/, 'muted reels do not load the added music stream');
assert.match(reelPlayer, /const level = reel\.audio\.musicMuted \? 0 : clampVolume\(reel\.audio\.musicVolume\);/, 'muted reels play added music at zero');
const photoRow = read('components/posts/PostAudioRow.tsx');
assert.match(photoRow, /const \[muted, setMuted\] = useState\(Boolean\(audio\.musicMuted\)\);/, 'a muted photo post starts silent');

/* Stories: the viewer and the local store respect the mute state. */
const storyStore = read('store/storyStore.ts');
assert.match(storyStore, /musicMuted\?: boolean;/, 'story input carries the mute state');
assert.match(storyStore, /musicMuted: row\.music_muted === true \|\| Number\(row\.music_muted \?\? 0\) === 1,/, 'story rows map music_muted');
assert.match(storyStore, /musicVolume: story\.musicMuted \? 0 : story\.musicVolume \?\? 1,/, 'a muted story mixes no added music');
assert.match(storyStore, /music_volume: story\.musicVolume,\s*music_muted: story\.musicMuted === true,/, 'story posts send music_muted');
assert.match(storyStore, /musicVolume: input\.musicVolume,\s*musicMuted: input\.musicMuted,/, 'local stories keep the mute state');
const storyApi = read('lib/storyApi.ts');
assert.match(storyApi, /music_muted\?: number \| boolean \| null;/, 'story feed rows read music_muted');
assert.match(storyApi, /music_muted\?: boolean;/, 'story payloads send music_muted');
const storyViewer = read('app/story/[username].tsx');
assert.match(storyViewer, /volume=\{story\.musicMuted \? 0 : story\.musicVolume \?\? 1\}/, 'a muted story plays no added music');
const highlightViewer = read('app/profile/[username]/highlight/[highlightId].tsx');
assert.match(highlightViewer, /volume=\{story\.musicMuted \? 0 : story\.musicVolume \?\? 1\}/, 'a muted highlight plays no added music');

console.log('Editor music mute checks passed');

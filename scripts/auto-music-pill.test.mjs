import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const autoSource = readFileSync('lib/autoMusic.ts', 'utf8');
const compiled = ts.transpileModule(autoSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const auto = { exports: {} };
new Function('require', 'exports', 'module', compiled)(() => ({}), auto.exports, auto);
const { choosePreferenceTrack, chooseTrendingTrack, musicCategoryForRegion, describeAutoMusicPick } = auto.exports;

const track = (id) => ({ id, title: `Song ${id}`, artist: 'Artist', durationSec: 120, mood: 'Trending', previewUrl: `https://x/${id}`, artworkUrl: null });

test('rule 1: user preference picks the last used song, then the newest saved/liked song', () => {
  const recent = [track('recent-1')];
  const saved = [track('saved-1')];
  const first = choosePreferenceTrack(recent, saved);
  assert.equal(first.track.id, 'recent-1');
  assert.equal(first.rule, 'preference-recent');
  const second = choosePreferenceTrack([], saved);
  assert.equal(second.track.id, 'saved-1');
  assert.equal(second.rule, 'preference-saved');
  assert.equal(choosePreferenceTrack([], []), null);
  assert.match(describeAutoMusicPick(first), /picked by user preference/);
});

test('rule 2: region/locale chooses a regional category, not one hardcoded song', () => {
  assert.deepEqual(musicCategoryForRegion('NG', 'en'), { mode: 'search', value: 'Afrobeats', label: 'Afrobeats' });
  assert.deepEqual(musicCategoryForRegion('BR', 'pt'), { mode: 'trending', value: 'Latin', label: 'Latin' });
  assert.deepEqual(musicCategoryForRegion('KR', 'ko'), { mode: 'search', value: 'K-pop', label: 'K-pop' });
  assert.deepEqual(musicCategoryForRegion('US', 'en'), { mode: 'trending', value: 'Hip-Hop/Rap', label: 'Hip-Hop/Rap' });
  assert.equal(musicCategoryForRegion('XX', 'en').value, '');
  const ng = chooseTrendingTrack([track('ng-1')], 'country-trending');
  const br = chooseTrendingTrack([track('br-1')], 'country-trending');
  assert.notEqual(ng.track.id, br.track.id, 'different regions can get different first songs');
  assert.equal(ng.rule, 'country-trending');
  assert.match(describeAutoMusicPick(ng), /trending in the user country\/region/);
});

test('rule 3: global trending fills in when there is no preference or regional result', () => {
  const pick = chooseTrendingTrack([track('global-1')], 'global-trending');
  assert.equal(pick.track.id, 'global-1');
  assert.equal(pick.rule, 'global-trending');
  assert.match(describeAutoMusicPick(pick), /global latest trending/);
  assert.equal(chooseTrendingTrack([], 'global-trending'), null);
  assert.ok(!autoSource.includes('Hot Dance'), 'no hardcoded song title');
});

test('auto music runs on entering a new edit and applies through the normal music player', () => {
  const autoBlock = editor.slice(editor.indexOf('// Automatic first song for a new edit'), editor.indexOf('// Keep the saved music clip matched'));
  assert.match(autoBlock, /if \(autoMusicStarted\.current\) return;\n\s*autoMusicStarted\.current = true;\n\s*if \(draft \|\| initialAudio \|\| music\) return;/, 'drafts, audio picks and a removed song are not replaced');
  assert.match(autoBlock, /choosePreferenceTrack\(pickTrack\(library\.recentIds, library\.recentTracks\), pickTrack\(library\.savedIds, library\.savedTracks\)\)/, 'preference rule first');
  assert.match(autoBlock, /musicCategoryForRegion\(locale\?\.regionCode, locale\?\.languageCode\)/, 'device country/region chooses the regional category');
  assert.match(autoBlock, /chooseTrendingTrack\(rows, 'country-trending'\)/, 'country trending rule second');
  assert.match(autoBlock, /chooseTrendingTrack\(await fetchGlobalTracks\(\), 'global-trending'\)/, 'global trending rule last');
  assert.match(autoBlock, /track\('editor_auto_music', \{ rule, trackId: chosen\.track\.id, reason: describeAutoMusicPick\(chosen\) \}\)/, 'diagnostics record which rule picked the song');
  assert.match(autoBlock, /applySound\(chosen\.track\);/, 'the picked song becomes the editor music and starts playing');
  assert.match(editor, /const musicLive = Boolean\(music\) && \(/, 'music plays in the editor without a tap');
  assert.match(editor, /\(clip\?\.type === 'video' \? playing : true\)/, 'video music follows playback');
});

test('pill look: dark rounded pill, white note, white bold one-line title, divider, X, all centred', () => {
  const pill = editor.slice(editor.indexOf('<View style={styles.soundPillWrap}'), editor.indexOf('<EditorIcon label="Settings"'));
  assert.match(pill, /style=\{styles\.soundPill\}/);
  assert.match(pill, /name="musical-note" size=\{17\} color="#FFFFFF"/, 'white music note on the left');
  assert.match(pill, /<Text style=\{styles\.soundPillTitle\} numberOfLines=\{1\} ellipsizeMode="tail">/, 'one line, truncated with dots');
  assert.match(pill, /\{soundPillLabel\(music, originalSound\)\}/, 'pill shows the selected song name or the original video sound name');
  assert.match(pill, /styles\.soundPillDivider/, 'thin divider before X');
  assert.match(pill, /accessibilityLabel="Remove music" onPress=\{removeSound\}/, 'X removes the music');
  assert.match(pill, /onPress=\{showSoundPicker\}/, 'tapping the pill opens the music picker');
  assert.ok(!pill.includes('EDITOR_PINK') && !pill.includes('colors.danger'), 'no pink or red song name');
  assert.ok(!pill.includes('ScrollingTitle') && !editor.includes('ScrollingTitle'), 'no moving marquee title');
  assert.match(editor, /soundPillWrap: \{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', marginHorizontal: 10 \}/, 'pill sits between back and gear without overlap');
  assert.match(editor, /soundPill: \{ maxWidth: '100%', height: TOUCH, borderRadius: 24, backgroundColor: 'rgba\(0,0,0,0\.35\)', flexDirection: 'row', alignItems: 'center'/, 'dark rounded pill with one vertical centre line');
  assert.match(editor, /soundPillMain: \{ flexDirection: 'row', alignItems: 'center', height: TOUCH, flexShrink: 1, minWidth: 0 \}/, 'long names shrink instead of pushing X out');
  assert.match(editor, /soundPillNote: \{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' \}/, 'note icon is vertically centred');
  assert.match(editor, /soundPillTitle: \{ color: '#FFFFFF', fontSize: 15, fontWeight: '700', lineHeight: 20, paddingRight: 10, flexShrink: 1, minWidth: 0, includeFontPadding: false \}/, 'white bold title centred on one line');
  assert.match(editor, /soundPillDivider: \{ width: StyleSheet\.hairlineWidth, height: 20,[^}]*alignSelf: 'center' \}/, 'divider is vertically centred');
  assert.match(editor, /soundPillRemove: \{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' \}/, 'X is vertically centred');
});

test('controls: tap pill pauses and opens picker; previews play; X removes to silence; Add music opens picker', () => {
  const picker = editor.slice(editor.indexOf('const showSoundPicker = () =>'), editor.indexOf('const saveDraftAndClose'));
  assert.match(picker, /committedMusicRef\.current = music;/, 'opening remembers the attached song for cancel');
  assert.match(picker, /setSoundRows\(\[\]\);/, 'opening starts a fresh list so the first row previews');
  assert.match(picker, /setSoundOpen\(true\)/, 'tapping the pill opens the picker');
  assert.match(editor, /const musicLive = Boolean\(music\) && \(\n\s*\(soundOpen \? pickerPlaying :/, 'the picker preview follows its own play intent');
  const apply = editor.slice(editor.indexOf('const applySound = useCallback'), editor.indexOf('// Automatic first song for a new edit'));
  assert.match(apply, /if \(soundOpen\) setPickerPlaying\(true\);/, 'tapping a song row plays its preview');
  const close = editor.slice(editor.indexOf('const closeSounds = useCallback'), editor.indexOf('/** Make a track the chosen sound'));
  assert.match(close, /setPickerPlaying\(false\);\n\s*setSoundOpen\(false\)/, 'closing the picker returns to the editor song');
  const remove = editor.slice(editor.indexOf('const removeSound = useCallback'), editor.indexOf('const toggleMusicMuted = useCallback'));
  assert.match(remove, /void stopMusicSound\(\);\n\s*setPickerPlaying\(false\);\n\s*setMusic\(null\);/, 'X stops the sound and clears the song');
  assert.match(editor, /playsInSilentModeIOS: true,[\s\S]*?interruptionModeAndroid: InterruptionModeAndroid\.DoNotMix,[\s\S]*?shouldDuckAndroid: false,[\s\S]*?playThroughEarpieceAndroid: false,/, 'preview uses the normal media stream and audio focus so volume keys control it');
  assert.match(editor, /const defaultMusicLevel = originalAudioAvailable \? 0\.5 : 0\.4;/, 'music is mixed quietly, not at full blast');
});

test('draft reopen keeps the song and post story/reel attach the chosen or automatic song', () => {
  assert.match(editor, /if \(draft\) \{[\s\S]*?setMusic\(draft\.music\);/, 'draft keeps its saved song');
  assert.match(editor, /if \(draft \|\| initialAudio \|\| music\) return;/, 'draft does not trigger automatic music');
  assert.match(editor, /saveSharedEditorDraft\(owner, \{[\s\S]*?texts, stickers, music, musicMuted, musicLevel,/, 'draft saves the music choice');
  const postCall = editor.slice(editor.indexOf('await publishSinglePhotoPost({'), editor.indexOf('await finishPost('));
  assert.match(postCall, /id: music\.id,\n\s*title: music\.title,\n\s*artist: music\.artist,/, 'photo posts attach the song id, title and artist');
  assert.match(postCall, /startTime: 0, duration: PHOTO_MUSIC_MAX_SECONDS, loopToFit: true/, 'photo posts attach the start point and loop');
  assert.match(editor, /music: usingOriginalAudio \? null : music,/, 'reel posts attach the chosen track');
  const publishPost = readFileSync('lib/media/publishPost.ts', 'utf8');
  assert.match(publishPost, /audio: music[\s\S]*?id: music\.id,[\s\S]*?name: music\.title,[\s\S]*?startTime: window\.startTime,/, 'the post row stores the exact song and start time for viewers');
});

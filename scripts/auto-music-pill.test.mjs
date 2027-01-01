import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const timeline = readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');

test('auto music recommends tracks without attaching or exporting them', () => {
  const effect = editor.slice(editor.indexOf('// Only the initial editor load'), editor.indexOf('// Keep the saved music clip matched'));
  assert.match(effect, /if \(preference\.evaluated\) return;/);
  assert.match(effect, /preference\.userHasSelectedAudio \|\|/);
  assert.match(effect, /setMusicAlternatives\(primaryTrack \? \[primaryTrack, \.\.\.alternatives\] : alternatives\)/);
  assert.doesNotMatch(effect, /setMusic\(/, 'a recommendation never becomes the editor or export soundtrack');
  assert.doesNotMatch(effect, /rememberAutoMusic/, 'unselected recommendations are not recorded as assignments');
  assert.match(editor, /if \(!options\?\.automaticPreview\) \{\s*if \(soundOpen\) \{\s*pickerExplicitSelection\.current = true;/);
  assert.match(editor, /if \(pickerExplicitSelection\.current\) \{\s*autoMusicState\.current\.userHasSelectedAudio = true;/,
    'canceling a picker preview does not persist an audio-selection preference');
  assert.match(editor, /pickerExplicitSelection\.current\s*\?\s*pickerSelectedMusicRef\.current\s*:\s*committedMusicRef\.current/,
    'Done commits only a manually tapped track; autoplay restores the prior choice');
  assert.match(editor, /const wasUnselectedAutoMusic = Boolean\(draft\.autoMusic\?\.autoTrackId/);
  const removeSound = editor.slice(editor.indexOf('  const removeSound = '), editor.indexOf('  const toggleMusicMuted = '));
  assert.match(removeSound, /if \(music && preference\.autoTrackId === music\.id\) \{\s*preference\.userDismissedAutoAudio = true;\s*preference\.autoTrackId = undefined;\s*reportAutoMusicDismissal\([^;]+, music\);\s*\}/,
    'only removing an automatic recommendation records its dismissal for future ranking');
});

test('pill look: dark rounded pill, white note, white bold one-line title, divider, X, all centred', () => {
  const pill = editor.slice(editor.indexOf('<View style={styles.soundPillWrap}'), editor.indexOf('<EditorIcon label="Settings"'));
  assert.match(pill, /style=\{styles\.soundPill\}/);
  assert.match(pill, /name="musical-note" size=\{17\} color="#FFFFFF"/, 'white music note on the left');
  assert.match(pill, /<Text style=\{styles\.soundPillTitle\} numberOfLines=\{1\} ellipsizeMode="tail">/, 'one line, truncated with dots');
  assert.match(pill, /music \? music\.title : 'Add sound'/, 'pill name updates with the song and shows Add sound when empty');
  assert.match(pill, /styles\.soundPillDivider/, 'thin divider before X');
  assert.match(pill, /accessibilityLabel="Remove music" onPress=\{removeSound\}/, 'X removes the music');
  assert.match(pill, /onPress=\{showSoundPicker\}/, 'tapping the pill opens the music picker');
  assert.ok(!pill.includes('EDITOR_PINK') && !pill.includes('colors.danger'), 'no pink or red song name');
  assert.ok(!pill.includes('ScrollingTitle') && !editor.includes('ScrollingTitle'), 'no moving marquee title');
  assert.match(editor, /soundPillWrap: \{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', marginHorizontal: 10 \}/, 'pill sits between back and gear without overlap');
  assert.match(editor, /soundPill: \{ maxWidth: '100%', height: TOUCH, borderRadius: 24, backgroundColor: chrome\.control, flexDirection: 'row', alignItems: 'center'/, 'dark rounded pill with one vertical centre line');
  assert.match(editor, /soundPillMain: \{ flexDirection: 'row', alignItems: 'center', height: TOUCH, flexShrink: 1, minWidth: 0 \}/, 'long names shrink instead of pushing X out');
  assert.match(editor, /soundPillNote: \{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' \}/, 'note icon is vertically centred');
  assert.match(editor, /soundPillTitle: \{ color: chrome\.text, fontFamily: fonts2026\.sansSemiBold, fontSize: 15, fontWeight: '600', lineHeight: 20, paddingRight: 10, flexShrink: 1, minWidth: 0, includeFontPadding: false \}/, 'white semibold title centred on one line');
  assert.match(editor, /soundPillDivider: \{ width: StyleSheet\.hairlineWidth, height: 20,[^}]*alignSelf: 'center' \}/, 'divider is vertically centred');
  assert.match(editor, /soundPillRemove: \{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' \}/, 'X is vertically centred');
});

test('controls: tap pill pauses and opens picker; previews play; X removes to silence; Add sound opens picker', () => {
  const picker = editor.slice(editor.indexOf('const showSoundPicker = () =>'), editor.indexOf('const saveDraftAndClose'));
  assert.match(picker, /committedMusicRef\.current = music;/, 'opening remembers the attached song for cancel');
  assert.match(picker, /setSoundRows\(\[\]\);/, 'opening starts a fresh list so the first row previews');
  assert.match(picker, /setSoundOpen\(true\)/, 'tapping the pill opens the picker');
  assert.match(editor, /const musicLive = Boolean\(music\) && \(\n\s*\(soundOpen \? pickerPlaying :/, 'the picker preview follows its own play intent');
  const apply = editor.slice(editor.indexOf('const applySound = useCallback'), editor.indexOf('// Only the initial editor load'));
  assert.match(apply, /if \(soundOpen\) setPickerPlaying\(true\);/, 'tapping a song row plays its preview');
  const close = editor.slice(editor.indexOf('const closeSounds = useCallback'), editor.indexOf('/** Make a track the chosen sound'));
  assert.match(close, /setPickerPlaying\(false\);\n\s*setSoundOpen\(false\)/, 'closing the picker returns to the editor song');
  const remove = editor.slice(editor.indexOf('const removeSound = useCallback'), editor.indexOf('const toggleMusicMuted = useCallback'));
  assert.match(remove, /void stopMusicSound\(\);\n\s*setPickerPlaying\(false\);\n\s*setMusic\(null\);/, 'X stops the sound and clears the song');
  assert.match(editor, /playsInSilentModeIOS: true,[\s\S]*?interruptionModeAndroid: InterruptionModeAndroid\.DoNotMix,[\s\S]*?shouldDuckAndroid: false,[\s\S]*?playThroughEarpieceAndroid: false,/, 'preview uses the normal media stream and audio focus so volume keys control it');
  assert.match(editor, /const defaultMusicLevel = originalAudioAvailable \? 0\.5 : 0\.4;/, 'music is mixed quietly, not at full blast');
});

test('draft reopen keeps only selected audio and posts attach the chosen song', () => {
  assert.match(editor, /const restoredMusic = wasUnselectedAutoMusic \? null : draft\.music;\s*if \(wasUnselectedAutoMusic\) autoMusicState\.current\.autoTrackId = undefined;\s*setMusic\(restoredMusic\);/,
    'draft migration removes only a known, unselected auto-track');
  assert.match(editor, /evaluated: draft\?\.autoMusic\?\.evaluated \?\? Boolean\(draft\)/, 'older drafts do not trigger automatic music');
  assert.match(editor, /saveSharedEditorDraft\(owner, \{[\s\S]*?texts, stickers, music, musicMuted, musicLevel,/, 'draft saves the music choice');
  const postStart = editor.indexOf('const photoPayload = {');
  const postCall = editor.slice(postStart, editor.indexOf('...attachedAudio', postStart));
  assert.match(postCall, /id: music\.id,\n\s*title: music\.title,\n\s*artist: music\.artist,/, 'photo posts attach the song id, title and artist');
  assert.match(postCall, /startTime: 0, duration: PHOTO_MUSIC_MAX_SECONDS, loopToFit: true/, 'photo posts attach the start point and loop');
  assert.match(editor, /music: usingOriginalAudio \? null : music,/, 'reel posts attach the chosen track');
  const publishPost = readFileSync('lib/media/publishPost.ts', 'utf8');
  assert.match(publishPost, /audio: music[\s\S]*?id: music\.id,[\s\S]*?name: music\.title,[\s\S]*?startTime: window\.startTime,/, 'the post row stores the exact song and start time for viewers');
});

test('empty soundtrack lane invites sound selection without looking like an attached song', () => {
  assert.match(timeline, /music\?\.title \?\? addSoundLabel/);
  assert.match(timeline, /!music && styles\.audioEmpty/);
  assert.match(timeline, /audioEmpty: \{[^}]*backgroundColor: '#202124'[^}]*borderStyle: 'dashed'/);
});

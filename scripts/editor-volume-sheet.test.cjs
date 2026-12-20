const assert = require('node:assert/strict');
const fs = require('node:fs');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const slider = fs.readFileSync('components/create/editor/CustomSlider.tsx', 'utf8');
const route = fs.readFileSync('app/create-flow/editor.tsx', 'utf8');

const slice = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing block: ${start}`);
  return source.slice(from, to);
};

/* Modal windows need their own gesture root on Android. */
const routeModal = slice(route, '<Modal visible', '</Modal>');
assert.match(
  routeModal,
  /<GestureHandlerRootView style=\{styles\.root\}>[\s\S]*?<TikTokStyleEditor/,
  'the full-screen editor Modal wraps the editor in a gesture root'
);
const soundModal = slice(editor, '<Modal visible={soundOpen}', '</Modal>');
assert.match(
  soundModal,
  /<GestureHandlerRootView style=\{styles\.modalRoot\}>[\s\S]*?<View style=\{\[styles\.musicScrim, soundView === 'volume' && styles\.volumeScrim/,
  'the sound Modal wraps its sheet and sliders in a gesture root'
);
assert.match(editor, /modalRoot: \{ flex: 1 \}/, 'the modal gesture root fills the window');
assert.match(soundModal, /onRequestClose=\{closeSounds\}/, 'the Android back button closes the sheet');
assert.match(soundModal, /<Pressable style=\{styles\.sheetBackdrop\}[^>]*onPress=\{closeSounds\}/, 'tapping outside the sheet closes it');

/* Sliders report live values while dragging and show percentages. */
assert.match(slider, /onChange\?: \(value: number\) => void;/, 'the slider has an optional live change callback');
assert.match(slider, /runOnJS\(notifyChange\)\(Math\.round\(unit \* safeStep \* 1000\) \/ 1000\)/, 'onUpdate sends snapped live values to JS');
assert.match(slider, /runOnJS\(notifyEnd\)\(progress\.value\)/, 'onEnd still commits the final value');
const volumeView = slice(editor, "soundView === 'volume' ? styles.volumeSheet", 'musicFooter');
assert.match(
  volumeView,
  /<Text style=\{styles\.volumeValue\}>\{Math\.round\(draftVideoVolume \* 100\)\}%<\/Text>/,
  'Original shows its percentage'
);
assert.match(
  volumeView,
  /<Text style=\{styles\.volumeValue\}>\{Math\.round\(draftMusicVolume \* 100\)\}%<\/Text>/,
  'Sound shows its percentage'
);
assert.match(
  volumeView,
  /value=\{draftVideoVolume \* 100\}[\s\S]*?min=\{0\}[\s\S]*?max=\{100\}[\s\S]*?onChange=\{\(value\) => setDraftVideoVolume\(Math\.round\(value\) \/ 100\)\}/,
  'Original slider is 0-100 and updates the video draft live'
);
assert.match(
  volumeView,
  /value=\{draftMusicVolume \* 100\}[\s\S]*?min=\{0\}[\s\S]*?max=\{100\}[\s\S]*?onChange=\{\(value\) => setDraftMusicVolume\(Math\.round\(value\) \/ 100\)\}/,
  'Sound slider is 0-100 and updates the music draft live'
);
assert.match(editor, /void videoRef\.current\?\.setVolumeAsync\(Math\.max\(0, Math\.min\(1, draftVideoVolume\)\)\)/, 'dragging Original changes video sound live');
assert.match(editor, /void sound\.setVolumeAsync\(previewMusicVolume\)/, 'dragging Sound changes music sound live');
assert.match(editor, /volumePageOpen \|\|/, 'chosen music stays live on the Volume page');

/* The song list keeps the video and the chosen song playing, so Sound can mute mid-song. */
const soundEffect = slice(editor, '// The song list keeps the video', 'const favoriteTracks = useMemo');
assert.ok(!soundEffect.includes('setPlaying(false)'), 'the song list does not pause the video');
assert.ok(!/if \(soundView === 'list'\) \{[\s\S]*?pauseAsync\(\)/.test(soundEffect), 'opening the song list does not pause the video');
assert.match(soundEffect, /if \(soundView === 'volume'\) \{[\s\S]*?resumeVideoAfterSheet\.current = true;[\s\S]*?setPlaying\(true\)[\s\S]*?player\.playAsync\(\)/, 'the Volume page resumes and plays the video');
assert.match(editor, /volumeScrim: \{ backgroundColor: 'transparent' \}/, 'the Volume page scrim is not dark');

/* Done saves levels, closes the sheet and resumes the editor. */
const closeSheet = slice(editor, 'const closeSoundSheet = useCallback', '/** Make a track');
assert.match(closeSheet, /setSoundOpen\(false\)/, 'closing hides the Modal and leaves no overlay');
assert.match(closeSheet, /setSoundView\('list'\)/, 'closing resets the volume subpage');
assert.match(closeSheet, /resumeVideoAfterSheet\.current = false/, 'closing clears the resume flag');
assert.match(closeSheet, /setPlaying\(true\)[\s\S]*?videoRef\.current\?\.playAsync\(\)/, 'closing resumes video playback');
const applyVolumes = slice(editor, 'const applyVolumes = useCallback', 'const closeSounds = useCallback');
assert.match(applyVolumes, /setVideoVolume\(Math\.max\(0, Math\.min\(1, draftVideoVolume\)\)\)/, 'Done saves Original volume');
assert.match(applyVolumes, /setMusicVolume\(Math\.max\(0, Math\.min\(1, draftMusicVolume\)\)\)/, 'Done saves Sound volume');
assert.match(applyVolumes, /setMusicMuted\(false\)/, 'Done unmutes the mix');
assert.match(applyVolumes, /resumeVideoAfterSheet\.current = true;[\s\S]*?closeSoundSheet\(\)/, 'Done closes the sheet with playback resuming');
assert.match(volumeView, /accessibilityLabel="Done, apply volume"[\s\S]*?onPress=\{applyVolumes\}/, 'the Done button calls applyVolumes');
const closeSounds = slice(editor, 'const closeSounds = useCallback', 'const chooseSound = useCallback');
assert.match(closeSounds, /if \(soundView === 'volume'\) \{[\s\S]*?applyVolumes\(\)/, 'tapping outside on the Volume page saves and closes like Done');

/* Remove music clears the song, resets Original to 100% and closes. */
const removeSound = slice(editor, 'const removeSound = useCallback', '// Footer Sound:');
assert.match(removeSound, /setMusic\(null\)/, 'Remove music clears the chosen song');
assert.match(removeSound, /setVideoVolume\(1\)/, 'Remove music resets the real video volume to 100%');
assert.match(removeSound, /setDraftVideoVolume\(1\)/, 'Remove music resets the Original slider draft to 100%');
assert.match(removeSound, /resumeVideoAfterSheet\.current = true;[\s\S]*?closeSoundSheet\(\)/, 'Remove music closes the sheet and resumes playback');
assert.match(editor, /accessibilityLabel="Remove music" onPress=\{removeSound\}/, 'the Remove music button calls removeSound');
assert.match(editor, /accessibilityLabel="Add music"/, 'the empty music pill uses Add music');
assert.match(editor, /♫ Add music<\/Text>/, 'the empty music pill label resets to Add music');
assert.ok(!editor.includes('♫ Add sound'), 'the old Add sound label is gone');

console.log('Editor volume sheet checks passed');

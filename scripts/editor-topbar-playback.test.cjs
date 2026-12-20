const assert = require('node:assert/strict');
const fs = require('node:fs');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const slice = (start, end) => {
  const from = editor.indexOf(start);
  const to = editor.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing editor block: ${start}`);
  return editor.slice(from, to);
};

/* Top bar: [X] [wide music pill] [Next], with no download circle. */
const topBar = slice('<View style={styles.topBar}', '{/* Photo carousel');
const editTopBar = topBar.slice(topBar.indexOf("step === 'edit' ? ("), topBar.indexOf(') : music ? ('));
assert.match(topBar, /accessibilityLabel=\{step === 'edit' \? 'Close editor' : 'Back to editing'\}/, 'close button stays on the left');
assert.match(topBar, /accessibilityLabel="Next"[\s\S]*?<Text style=\{styles\.topPrimaryLabel\}>Next<\/Text>/, 'Next stays at the right');
assert.ok(!editTopBar.includes('downloadEdited'), 'edit top bar has no download action');
assert.ok(!editor.includes('Download edited media'), 'download circle is removed from the top bar');
assert.match(editTopBar, /styles\.soundButton, styles\.soundPill, styles\.soundPillWide/, 'music pill fills the free space between close and Next');
assert.match(editTopBar, /styles\.soundButton, styles\.soundPillWide/, 'Add music pill also fills the free space');
assert.ok(!/style=\{styles\.soundButton\}/.test(editTopBar), 'edit-step sound pills do not keep the narrow width');

assert.match(editor, /topBar: \{[^}]*gap: 8/, 'top bar has an even gap between children');
assert.match(editor, /topActions: \{[^}]*flexShrink: 0/, 'Next action column cannot be squeezed');
assert.match(editor, /publishButton: \{[^}]*flexShrink: 0/, 'Next button cannot be squeezed or cut');
assert.match(editor, /iconButton: \{[^}]*flexShrink: 0/, 'close button keeps its full size');
assert.match(editor, /soundButton: \{[^}]*flexShrink: 1/, 'the sound button can shrink instead of pushing Next');
assert.match(editor, /soundPillWide: \{ flex: 1, maxWidth: '100%', minWidth: 0 \}/, 'wide music pill takes all free width');
assert.match(editor, /soundNameButton: \{ flex: 1, minWidth: 0,/, 'song name area fills the pill');
assert.match(editor, /marqueeViewport: \{ flex: 1, minWidth: 0, overflow: 'hidden' \}/, 'long title is clipped inside the pill only');

/* Download lives in the More sheet and uses the same download function. */
const moreSheet = slice('{/* More: solid white bottom sheet', '{/* Video Size sheet');
assert.match(
  moreSheet,
  /<GridTool styles=\{styles\} label="Download" icon="download-outline" disabled=\{busy\} onPress=\{\(\) => \{ setMoreOpen\(false\); void downloadEdited\(\); \}\} \/>/,
  'More has a download icon, a Download label and calls downloadEdited'
);
assert.equal((editor.match(/label="Download"/g) || []).length, 1, 'only the More sheet has the Download tool');
assert.ok(editor.includes('const downloadEdited = useCallback'), 'the same downloadEdited function is kept');

/* Active music turns the note and title red and scrolls a long title. */
const marquee = slice('function ScrollingTitle(', 'export type TikTokStyleEditorProps');
assert.match(marquee, /const canScroll = active && viewportWidth > 0 && textWidth > viewportWidth \+ 1/, 'only a title wider than the pill scrolls');
assert.match(marquee, /Animated\.delay\(MARQUEE_START_PAUSE_MS\)/, 'marquee pauses briefly at the start');
assert.match(marquee, /easing: Easing\.linear/, 'marquee scrolls at a smooth linear speed');
assert.match(marquee, /toValue: -travel/, 'marquee moves by one title width plus the gap');
assert.match(marquee, /toValue: 0,\s+duration: 1/, 'marquee returns to the start for the next loop');
assert.match(marquee, /resetBeforeIteration: true/, 'marquee loops back seamlessly');
assert.match(marquee, /Animated\.loop\(/, 'marquee uses a loop');
assert.match(marquee, /translateX\.setValue\(0\)/, 'title returns to the start when inactive');
assert.ok((marquee.match(/\{text\}/g) || []).length >= 2, 'two title copies make the loop seamless');
assert.match(marquee, /numberOfLines=\{1\}/, 'title stays on one line');
assert.match(marquee, /onLayout=\{\(event\) => \{[\s\S]*?setViewportWidth/, 'measure the pill viewport');
assert.match(marquee, /onLayout=\{\(event\) => \{[\s\S]*?setTextWidth/, 'measure the natural title width');

assert.match(editor, /const musicActive = Boolean\(music\) && musicLive && !musicMuted;/, 'music is active only while the chosen song plays');
assert.match(editTopBar, /<Ionicons name=\{musicMuted \? 'volume-mute' : 'musical-notes'\} size=\{20\} color=\{musicActive \? colors\.danger : SOLID_BLACK\} \/>/, 'music note turns red when active and black when inactive');
assert.match(
  editTopBar,
  /<ScrollingTitle\s+text=\{music\.title\}\s+active=\{musicActive\}\s+color=\{musicActive \? colors\.danger : SOLID_BLACK\}/,
  'song name turns red when active and black when inactive'
);
assert.match(
  editTopBar,
  /accessibilityLabel=\{`Change sound, \$\{music\.title\}`\}[\s\S]*?setSoundOpen\(true\)/,
  'tapping the pill still opens the music picker'
);

/* Video and chosen music keep playing while the listed tools are open. */
const musicLive = slice('const musicLive =', '// The top pill is red');
for (const flag of ['textEditing', 'captionsOpen', 'coverOpen', 'moreOpen', 'videoSizeOpen', 'panel', 'busy']) {
  assert.ok(!musicLive.includes(flag), `music stays live with ${flag}`);
}
assert.match(musicLive, /clip\?\.type === 'video' \? playing : true/, 'music follows the video play state');

const rail = slice('{/* Right tool rail', '{/* More: solid white bottom sheet');
assert.ok(!rail.includes('pauseVideo'), 'Text, Stickers, Filters, Effects and More do not pause the video');
for (const label of ['Add text', 'Add sticker', 'Filters', 'Effects', 'More tools']) {
  assert.ok(rail.includes(`accessibilityLabel="${label}"`), `${label} button is present`);
}

const dock = slice('{/* Keep the video dock out of the layout', '{/* Drawing bar');
assert.ok(!dock.includes('pauseVideo'), 'opening Video Size does not pause the video');
assert.match(dock, /accessibilityLabel=\{`Video size \$\{videoSize\}`\}[\s\S]*?setVideoSizeOpen\(true\)/, 'Video Size button opens the size sheet');

assert.ok(!/label="Download"[^\n]*pauseVideo/.test(moreSheet), 'Download in More does not pause the video');
assert.ok(!/label="Cover"[^\n]*pauseVideo/.test(moreSheet), 'Cover from More does not pause the video');
assert.ok(!/label="Captions"[^\n]*pauseVideo/.test(moreSheet), 'Captions from More do not pause the video');
assert.match(editor, /if \(tool === 'trim' \|\| tool === 'split'\) pauseVideo\(\);/, 'only Trim and Split hold a paused frame');

assert.match(
  editor,
  /accessibilityLabel=\{playing \? 'Pause video' : 'Play video'\}\s+onPress=\{togglePlay\}/,
  'tapping the video toggles pause and play'
);
assert.match(
  editor,
  /<Video[\s\S]*?shouldPlay=\{playing\}[\s\S]*?progressUpdateIntervalMillis=\{100\}[\s\S]*?onPlaybackStatusUpdate=\{onPlaybackStatus\}/,
  'the video stays mounted and follows the play state'
);

const playback = slice('const onPlaybackStatus = useCallback', 'const togglePlay = useCallback');
assert.match(playback, /status\.didJustFinish && playing/, 'an untrimmed clip loops at its last frame');
assert.match(playback, /setPositionAsync\(Math\.max\(0, trimStart\) \* 1000\)/, 'a single clip loops back to its trimmed start');
assert.match(playback, /\.then\(\(\) => player\.playAsync\(\)\)/, 'looping restarts playback without stopping');
assert.match(playback, /setPlaying\(true\)/, 'the preview stays in the playing state after a loop');

console.log('Editor top bar and playback checks passed');

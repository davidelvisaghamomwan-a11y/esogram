const assert = require('node:assert/strict');
const fs = require('node:fs');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const chrome = fs.readFileSync('src/screens/TikTokStyleEditor/editorChrome.tsx', 'utf8');
const slice = (start, end) => {
  const from = editor.indexOf(start);
  assert.ok(from >= 0, `Missing editor block: ${start}`);
  const to = editor.indexOf(end, from);
  assert.ok(to > from, `Missing editor block end: ${end}`);
  return editor.slice(from, to);
};

/* Top bar: [Back] [Add sound pill] [Settings], like the TikTok reference. */
const topBar = slice("{!drawing && !textEditing && step === 'edit' && !soundOpen && panel !== 'stickers' ? (", '{soundOpen ? <View');
assert.match(topBar, /<EditorIcon label="Back" icon="chevron-back" onPress=\{requestClose\} \/>/, 'back arrow stays on the left');
assert.match(topBar, /accessibilityLabel=\{music \? `Change music, \$\{music\.title\}` : 'Add sound'\}/, 'sound pill opens the picker');
assert.match(topBar, /\{music \? music\.title : 'Add sound'\}/, 'sound pill shows the song title or Add sound');
assert.match(topBar, /numberOfLines=\{1\} ellipsizeMode="tail"/, 'song title stays on one line');
assert.match(topBar, /accessibilityLabel="Remove music" onPress=\{removeSound\}/, 'the X removes the chosen song');
assert.match(topBar, /clip\.type === 'photo'\s*\?\s*<View style=\{styles\.topBarSpacer\} \/>\s*:\s*<EditorIcon label="Settings" icon="settings-outline"/, 'video shows the settings gear and photo hides it');
assert.ok(!topBar.includes('Next'), 'Next lives in the bottom dock, not the top bar');
assert.ok(!topBar.includes('downloadEdited'), 'the top bar has no download action');
assert.ok(!editor.includes('Download edited media'), 'download circle is removed from the top bar');

assert.match(editor, /topBar: \{[^}]*justifyContent: 'space-between'/, 'top bar spreads back, sound pill and gear');
assert.match(editor, /soundPillWrap: \{[^}]*flex: 1[^}]*minWidth: 0/, 'sound pill area takes the free width');
assert.match(editor, /soundPill: \{[^}]*maxWidth: '100%'[^}]*height: TOUCH[^}]*borderRadius: 24/, 'sound pill is a rounded capsule');
assert.match(editor, /soundPillMain: \{[^}]*flexShrink: 1[^}]*minWidth: 0/, 'sound pill main area can shrink');
assert.match(editor, /soundPillTitle: \{[^}]*flexShrink: 1[^}]*minWidth: 0/, 'long song title is clipped inside the pill');

/* Download and the extra video tools live in the More sheet. */
const moreSheet = slice('{/* Existing timeline and authoring tools remain available under Settings. */}', '{/* Crop choices overlay');
assert.match(
  moreSheet,
  /<GridTool styles=\{styles\} label="Download" icon="download-outline" disabled=\{busy\} onPress=\{\(\) => \{ setMoreOpen\(false\); void downloadEdited\(\); \}\} \/>/,
  'More has a download icon, a Download label and calls downloadEdited'
);
assert.equal((editor.match(/label="Download"/g) || []).length, 1, 'only the More sheet has the Download tool');
assert.ok(editor.includes('const downloadEdited = useCallback'), 'the same downloadEdited function is kept');
assert.match(moreSheet, /label="Share" icon="arrow-redo-outline"/, 'Share moved into More with the other extra video tools');
assert.match(editor, /label=\{t\.editor\.autocut\.pill\}[^>]*onPress=\{\(\) => \{ setMoreOpen\(false\); openAutoCut\(\); \}\}/, 'AutoCut stays reachable in More');
assert.ok(!/label="Download"[^\n]*pauseVideo/.test(moreSheet), 'Download in More does not pause the video');
assert.ok(!/label="Cover"[^\n]*pauseVideo/.test(moreSheet), 'Cover from More does not pause the video');
assert.ok(!/label="Captions"[^\n]*pauseVideo/.test(moreSheet), 'Captions from More do not pause the video');
assert.match(editor, /if \(tool === 'trim' \|\| tool === 'split'\) pauseVideo\(\);/, 'only Trim and Split hold a paused frame');

/* Right tool rail follows the TikTok video order without pausing playback. */
const rail = slice("{step === 'edit' && !drawing && !textEditing && !soundOpen && !filterPickerVisible ? (", '{/* Existing timeline and authoring tools');
assert.ok(!rail.includes('pauseVideo'), 'rail tools do not pause the video');
for (const label of ['Add text', 'Stickers', 'Filters', 'Effects', 'More video tools']) {
  assert.ok(rail.includes(`label="${label}"`), `${label} button is present`);
}
const videoRail = rail.slice(rail.indexOf("{clip.type === 'video' ? ("), rail.indexOf(') : (', rail.indexOf("{clip.type === 'video' ? (")));
const railOrder = ['Save', 'Templates', 'Text', 'Stickers', 'Effects', 'Filters', 'More', 'Voiceover'].map((title) => videoRail.indexOf(`railTitle="${title}"`));
assert.ok(railOrder.every((index) => index >= 0), 'all TikTok video rail icons are present');
assert.deepEqual([...railOrder].sort((a, b) => a - b), railOrder, 'video rail follows the TikTok reference order');
assert.match(videoRail, /rail iconOnly railTitle="Save"/, 'video rail icons are icon-only like the reference');

/* Video bottom dock has Story and Next, no Edit, and both buttons are wired. */
const dock = slice('!autoCutOpen ? <EditorDock', 'onStory={() => {');
assert.ok(!dock.includes('pauseVideo'), 'the dock setup does not pause the video');
assert.match(dock, /video=\{clip\.type === 'video'\}/, 'video dock uses the video button style');
assert.doesNotMatch(dock, /onEdit=|accessibilityLabel="Edit video"/, 'the Edit button is removed from the dock');
assert.match(chrome, /accessibilityLabel=\{storyLabel\} onPress=\{onStory\}/, 'Story button calls onStory');
assert.match(chrome, /accessibilityLabel="Next" onPress=\{onNext\}/, 'Next button calls onNext');
assert.match(chrome, /video && styles\.storyDark/, 'video Story pill is dark');
assert.match(chrome, /video \? <Ionicons name="arrow-forward"/, 'video Next pill has the arrow');
assert.match(editor, /onStory=\{\(\) => \{[\s\S]*?if \(!storySelected\) \{[\s\S]*?setStorySelected\(true\);\s*return;\s*\}\s*void postStory\(storyAudience\);/, 'Story selects then posts the Story');
assert.match(editor, /onNext=\{goNext\}/, 'Next opens the post step');

/* The video stays mounted and follows the play state. */
assert.match(editor, /const onCanvasPress = \(\) => \{[\s\S]*?if \(clip\?\.type === 'video'\) togglePlay\(\);/, 'tapping a video toggles pause and play');
assert.match(editor, /accessibilityLabel=\{canvasSheetOpen \? 'Close editor sheet' : playing \? 'Pause video' : 'Play video'\}[\s\S]*?onPress=\{onCanvasPress\}/, 'the video preview has the play and pause label');
assert.match(
  editor,
  /<Video[\s\S]*?shouldPlay=\{playing && \(step === 'edit' \|\| postPreview\) && !reversePlayback && !freezePlayback\}[\s\S]*?onPlaybackStatusUpdate=\{onPlaybackStatus\}/,
  'the video stays mounted and follows the play state'
);

const playback = slice('const onPlaybackStatus = useCallback', 'const togglePlay = useCallback');
assert.match(playback, /playingRef\.current && \(status\.didJustFinish \|\|/, 'an untrimmed clip loops at its last frame');
assert.match(playback, /setStatusAsync\(\{ positionMillis: previewStart \* 1000, shouldPlay: true \}\)/, 'a clip loops back to its trimmed start');
assert.match(playback, /setPlaying\(true\)/, 'the preview stays in the playing state after a loop');
assert.match(playback, /setPlayhead\(timelineAtSource\(clips, state\.currentClip, Math\.max\(trimStart, position\), speed\)\)/, 'playhead follows the video position');

const toggle = slice('const togglePlay = useCallback', 'const pauseVideo = useCallback');
assert.match(toggle, /if \(playing\) \{[\s\S]*?setPlaying\(false\)[\s\S]*?pauseAsync\(\)/, 'Play toggles pause when playing');
assert.match(toggle, /setPlaying\(true\);[\s\S]*?playAsync\(\)/, 'Play toggles play when paused');

console.log('Editor top bar and playback checks passed');

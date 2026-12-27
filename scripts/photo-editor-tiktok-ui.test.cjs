const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const chrome = fs.readFileSync('src/screens/TikTokStyleEditor/editorChrome.tsx', 'utf8');
const onlinePanel = fs.readFileSync('src/screens/TikTokStyleEditor/OnlineFiltersPanel.tsx', 'utf8');
const worker = fs.readFileSync('worker/src/index.js', 'utf8');

test('photo editor top bar keeps back arrow and sound pill and hides the settings gear', () => {
  assert.match(editor, /clip\.type === 'photo'\s*\?\s*<View style=\{styles\.topBarSpacer\} \/>\s*:\s*<EditorIcon label="Settings"/);
  assert.match(editor, /soundTitle|soundpill|SoundPill|soundPill/);
  assert.match(editor, /accessibilityLabel="Back"|label="Back"/);
  assert.match(editor, /<GridTool styles=\{styles\} label="Settings" icon="settings-outline"/);
});

test('photo right rail shows the TikTok primary tools and keeps extra tools behind the chevron', () => {
  for (const title of ['Text', 'Stickers', 'Filters', 'Crop', 'Add Yours', 'Save']) {
    assert.match(editor, new RegExp(`railTitle="${title}"`), title);
  }
  const expanded = editor.slice(editor.indexOf('{photoRailExpanded ? ('), editor.indexOf('styles.railToggle'));
  for (const title of ['Adjust', 'Retouch', 'Effects', 'Templates', 'Share', 'More']) {
    assert.match(expanded, new RegExp(`railTitle="${title}"`), title);
  }
  const photoTextAt = editor.lastIndexOf('railTitle="Text"');
  const primary = editor.slice(photoTextAt, editor.indexOf('{photoRailExpanded ? (', photoTextAt));
  for (const title of ['Adjust', 'Retouch', 'Effects', 'Templates', 'Share']) {
    assert.doesNotMatch(primary, new RegExp(`railTitle="${title}"`), `${title} must stay hidden until expanded`);
  }
  assert.match(editor, /setPhotoRailExpanded\(\(value\) => !value\)/);
  assert.match(chrome, /export function EditorIcon\(\{[\s\S]*?railTitle[\s\S]*?\}: \{/);
});

test('video right rail can open the video tools sheet', () => {
  const videoRail = editor.slice(editor.indexOf("{clip.type === 'video' ? (", editor.indexOf("{clip.type === 'video' ? (") + 1800));
  assert.match(videoRail, /railTitle="More"[^>]*onPress=\{\(\) => \{ closeCanvasSheet\(\); setMoreOpen\(true\); \}\}/);
  for (const label of ['Draw', 'Cover', 'Speed', 'Trim', 'Split', 'Trans', 'Time', 'Reverse', 'Freeze', 'Flip', 'Animation', 'Download']) {
    assert.match(editor, new RegExp(`label=\\{?["\`]${label}`), label);
  }
});

test('photo primary rail actions keep the existing sheets and export wired', () => {
  assert.match(editor, /railTitle="Text"[^>]*onPress=\{\(\) => \{ closeCanvasSheet\(\); onAddText\(\); \}\}/);
  assert.match(editor, /railTitle="Crop"[^>]*onPress=\{\(\) => \{ closeCanvasSheet\(\); setPhotoCropOpen\(true\); \}\}/);
  assert.match(editor, /railTitle="Save"[^>]*onPress=\{\(\) => \{ closeCanvasSheet\(\); void downloadEdited\(\); \}\}/);
  assert.match(editor, /<EditorPhotoCrop clip=\{clip\}/);
  assert.match(editor, /<PhotoRetouchSheet/);
  assert.match(editor, /<TimelineAdjustSheet/);
  assert.match(editor, /renderEffectsPicker\(\)/);
  assert.match(editor, /<TextEditor/);
  assert.match(editor, /<EditorStickerPicker/);
});

test('Add Yours prompt inserts a question card sticker and resets the input', () => {
  assert.match(editor, /type AttachTab = 'stickers' \| 'addYours'/);
  assert.match(editor, /\{ id: 'addYours', label: 'Add Yours' \}/);
  assert.match(editor, /setDrawerTab\('addYours'\)/);
  assert.match(editor, /placeholder="Add yours…"/);
  assert.match(editor, /addAttachmentSticker\('Question', `Add yours: \$\{prompt\}`, '\+'\)/);
  assert.match(editor, /setAddYoursPrompt\(''\)/);
});

test('video dock shows wired Story and Next and removes Edit', () => {
  assert.match(editor, /video=\{clip\.type === 'video'\}/, 'video dock uses the video button style');
  assert.match(editor, /storyLabel=\{clip\.type === 'video' \? 'Story' : 'Your Story'\}/);
  assert.match(editor, /onStory=\{\(\) => \{[\s\S]*?setStorySelected\(true\);\s*return;\s*\}\s*void postStory\(storyAudience\);/, 'Story is wired to select and post');
  assert.match(editor, /onNext=\{goNext\}/, 'Next is wired to the post step');
  assert.match(chrome, /accessibilityLabel=\{storyLabel\} onPress=\{onStory\}/, 'Story button calls onStory');
  assert.match(chrome, /accessibilityLabel="Next" onPress=\{onNext\}/, 'Next button calls onNext');
  assert.doesNotMatch(editor, /onEdit=|accessibilityLabel="Edit video"/, 'Edit is removed from the dock');
  assert.doesNotMatch(chrome, /accessibilityLabel="Edit video"|onEdit/, 'Edit is removed from the dock');
  assert.match(chrome, /video && styles\.storyDark/, 'video Story pill is dark');
  assert.match(chrome, /video \? <Ionicons name="arrow-forward"/, 'video Next pill has the arrow');
  assert.doesNotMatch(editor, /styles\.autoCutPill\b/, 'the video dock does not show the AutoCut pill');
  assert.match(editor, /label=\{t\.editor\.autocut\.pill\}[^>]*onPress=\{\(\) => \{ setMoreOpen\(false\); openAutoCut\(\); \}\}/);
});

test('video timeline editor header uses Cancel and Save like the TikTok editor', () => {
  const multi = fs.readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');
  assert.match(multi, /accessibilityLabel="Cancel"[^>]*onPress=\{onBack\}[^>]*>[\s\S]*?<Text style=\{styles\.headerText\}>Cancel<\/Text>/);
  assert.match(multi, /accessibilityLabel="Save"[^>]*onPress=\{onNext\}[^>]*>[\s\S]*?<Text style=\{styles\.headerText\}>Save<\/Text>/);
  assert.doesNotMatch(multi, /styles\.next\b/, 'the editor header no longer uses the pink arrow button');
  assert.match(multi, /accessibilityLabel="Trim clip start"[\s\S]*?leftTrimPan\.panHandlers/, 'left trim handle drags the clip start');
  assert.match(multi, /accessibilityLabel="Trim clip end"[\s\S]*?rightTrimPan\.panHandlers/, 'right trim handle drags the clip end');
  assert.match(multi, /Math\.max\(total, untrimmedTotal\)/, 'trimming keeps the timeline scale so the edge moves with the finger');
  for (const label of ['Split', 'Speed', 'Delete', 'Voice effect', 'Motion blur']) {
    assert.ok(multi.includes(label), `timeline keeps the ${label} edit tool`);
  }
});

test('photo tray uses the black TikTok dock and rectangle Your Story / Next buttons', () => {
  assert.match(editor, /photo=\{clip\.type === 'photo'\}/);
  assert.match(chrome, /photo\?: boolean;/);
  assert.match(chrome, /photo && styles\.dockPhoto/);
  assert.match(chrome, /photo && styles\.publishPhoto/);
  assert.match(chrome, /dockPhoto: \{ backgroundColor: '#000000', borderTopWidth: 0 \}/);
  assert.match(chrome, /publishPhoto: \{ borderRadius: 10 \}/);
  assert.match(chrome, /Your Story/);
});

test('open-source LUT filters are loaded first in the photo filter sheet in larger pages', () => {
  assert.match(onlinePanel, /const PAGE_SIZE = 48;/);
  assert.match(onlinePanel, /initialSource\?: string;/);
  assert.match(onlinePanel, /fetchOnlineFilters\(\{ search: debounced, category, source, page, limit: PAGE_SIZE \}\)/);
  assert.match(onlinePanel, /chip\('Open LUTs', source === 'open'/);
  assert.match(onlinePanel, /SOURCE_LABELS/);
  assert.match(editor, /<OnlineFiltersPanel[\s\S]*?initialSource=\{clip\?\.type === 'photo' \? 'open' : undefined\}/);
  assert.match(worker, /source === 'open' \? rowSource === 'photdev'/);
  assert.match(editor, /\['Trending', 'Online', \.\.\.FILTER_TABS\]/, 'Online Filters sits right after Trending');
  assert.doesNotMatch(onlinePanel, /Free filters:|licence\.attribution/, 'the online filter sheet has no credit note under the filters');
});

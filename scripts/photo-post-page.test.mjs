import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const composer = fs.readFileSync('src/screens/TikTokStyleEditor/postComposer.tsx', 'utf8');
const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');

test('post page header, cover, add media and Preview stay wired', () => {
  assert.match(composer, /styles\.headerTitle\]\}>Post<\/Text>/);
  assert.match(composer, /accessibilityLabel="Preview post"[^>]*onPress=\{onPreview\}/);
  assert.match(composer, /accessibilityLabel="Back to editing"[^>]*onPress=\{onBack\}/);
  assert.match(composer, /accessibilityLabel=\{editableCover \? 'Edit cover' : 'Cover'\}[\s\S]*?onPress=\{onCover\}/);
  assert.match(composer, /style=\{styles\.coverLabelWrap\}[\s\S]*?Edit cover/);
  assert.match(composer, /accessibilityLabel="Add media"[\s\S]*?onPress=\{onAdd\}/);
  assert.match(composer, /style=\{\[styles\.cover, editableCover && styles\.coverEditable\]\}/);
});

test('caption hashtags, mention, expand and counter stay wired', () => {
  assert.match(composer, /accessibilityLabel="Post description"[\s\S]*?onChangeText=\{editDescription\}/);
  assert.match(composer, /accessibilityLabel="Find hashtags"[^>]*onPress=\{\(\) => show\('hashtag'\)\}/);
  assert.match(composer, /accessibilityLabel="Mention someone"[^>]*onPress=\{\(\) => show\('mention'\)\}/);
  assert.match(composer, /accessibilityLabel="Expand description"[^>]*onPress=\{\(\) => show\('expand'\)\}/);
  assert.match(composer, /\{characterCount\(caption\)\} \/ \{CAPTION_LIMIT\}/);
  assert.match(composer, /flexWrap: 'wrap'/);
});

test('every post option row stays connected to its existing sheet or action', () => {
  assert.match(composer, /label="Content disclosure and ads"[\s\S]*?show\('disclosure'\)/);
  assert.match(composer, /styles\.quickPlaces[\s\S]*?selectPlace\(/);
  assert.match(composer, /label="Add link"[\s\S]*?show\('link'\)/);
  assert.match(composer, /label=\{`\$\{choices\.find[\s\S]*?show\('audience'\)/);
  assert.match(composer, /label="Allow comments"[\s\S]*?onPrivacy\?\.\(\{ allowComments \}\)/);
  assert.match(composer, /label="Allow reuse of content"[\s\S]*?onPrivacy\?\.\(\{ allowReuse \}\)/);
  assert.match(composer, /label="More options"[\s\S]*?show\('more'\)/);
  assert.match(composer, /label="Share to"[\s\S]*?show\('share'\)/);
  assert.match(composer, /onPress=\{onDraft\}[\s\S]*?Drafts/);
  assert.match(composer, /onPress=\{onPost\}[\s\S]*?postLabel/);
});

test('post page gets the selected sound and Edit cover opens the new cover editor', () => {
  assert.match(editor, /soundTitle=\{music\?\.title\}/);
  assert.match(composer, /\{soundTitle \? \([\s\S]*?styles\.soundNote/);
  assert.match(editor, /editableCover onCover=\{openCoverEditor\}/);
  assert.match(editor, /const openCoverEditor = useCallback\(\(\) => \{[\s\S]*?if \(!cover && clips\[0\]\?\.type === 'photo'\) setCover\(\{ kind: 'picture', uri: clips\[0\]\.uri[^}]*\}\);[\s\S]*?setCoverOpen\(true\)/);
  assert.match(editor, /coverOpen && !drawing[\s\S]*?styles\.coverEditor[\s\S]*?Edit cover[\s\S]*?CoverArt uri=\{coverPreviewUri\}/);
});

test('cover editor has crop preview, photo strip, upload, text, colours, Cancel and Save', () => {
  assert.match(editor, /styles\.coverCropFrame[\s\S]*?3:4 cover/);
  assert.match(editor, /coverPhotoClips\.map[\s\S]*?setCover\(\{ kind: 'picture', uri: item\.uri[^}]*\}\)/);
  assert.match(editor, /accessibilityLabel="Upload picture"[\s\S]*?onPress=\{uploadCoverPicture\}/);
  assert.match(editor, /placeholder="Add text on cover"/);
  assert.match(editor, /onChangeText=\{setCoverText\}/);
  assert.match(editor, /TEXT_COLORS\.map[\s\S]*?onPress=\{\(\) => setCoverColor\(color\)\}/);
  assert.match(editor, /accessibilityLabel="Cancel" onPress=\{cancelCoverEdit\}/);
  assert.match(editor, /accessibilityLabel="Save cover"[\s\S]*?onPress=\{saveCoverEdit\}/);
});

test('cover Cancel restores the old cover and Save keeps the new one', () => {
  assert.match(editor, /coverBackup\.current = \{ cover, text: coverText, color: coverColor, time: coverTimeMs \}/);
  assert.match(editor, /setCover\(backup\.cover\)/);
  assert.match(editor, /setCoverText\(backup\.text\)/);
  assert.match(editor, /setCoverColor\(backup\.color\)/);
  assert.match(editor, /setCoverTimeMs\(backup\.time\)/);
  assert.match(editor, /coverBackup\.current = null;[\s\S]*?setCoverOpen\(false\)/);
});

test('existing cover features stay available', () => {
  assert.match(editor, /clips\[0\]\?\.type === 'video' && !typingCover \? coverFrames\.map/);
  assert.match(editor, /accessibilityLabel="Use this frame as the cover"/);
  assert.match(editor, /accessibilityLabel="Use current photo"/);
  assert.match(editor, /accessibilityLabel="Reset cover"/);
  assert.match(editor, /Cover text colour \$\{color\}/);
});

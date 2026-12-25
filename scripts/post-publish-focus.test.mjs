import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function load(path) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', js)((id) => { throw new Error('Unexpected import: ' + id); }, mod.exports);
  return mod.exports;
}

test('home post focus stores one post id until Home takes it', () => {
  const focus = load('lib/postFocus.ts');
  assert.equal(focus.takeHomePostFocus(), null);
  focus.requestHomePostFocus('');
  assert.equal(focus.peekHomePostFocus(), null);
  focus.requestHomePostFocus(' post-1 ');
  assert.equal(focus.peekHomePostFocus(), 'post-1');
  assert.equal(focus.takeHomePostFocus(), 'post-1');
  assert.equal(focus.peekHomePostFocus(), null);
  focus.requestHomePostFocus('post-2');
  focus.requestHomePostFocus('post-3');
  assert.equal(focus.takeHomePostFocus(), 'post-3');
});

test('picture and reel publish screens send Home the new post id', () => {
  const read = (path) => fs.readFileSync(path, 'utf8');
  const post = read('src/screens/PostCaption.tsx');
  assert.match(post, /requestHomePostFocus\(result\.id\)[\s\S]*?router\.replace\('\/home' as never\)/);

  const editorRoute = read('app/create-flow/editor.tsx');
  assert.match(editorRoute, /onPosted=\{\(postId\) => \{[\s\S]*?requestHomePostFocus\(postId\)[\s\S]*?router\.replace\('\/home' as Href\)/);

  const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
  assert.match(editor, /onPosted: \(postId\?: string\) => void/);
  assert.match(editor, /else await onPosted\(id\)/);
  assert.match(editor, /finishPost\(result\.id \?\? result\.serverId/);
  assert.match(editor, /if \(result\.row\?\.id\) useFeedStore\.getState\(\)\.prependPost\(feedPostFromRow\(result\.row\)\)/);

  const reelShare = read('src/screens/ReelShare.tsx');
  assert.match(reelShare, /requestHomePostFocus\(reelId\)[\s\S]*?router\.replace\('\/home' as never\)/);
  assert.match(reelShare, /requestHomePostFocus\(row\.id\)[\s\S]*?router\.replace\('\/home' as never\)/);
  assert.doesNotMatch(reelShare, /router\.replace\('\/reels'/);

  const oldCaption = read('app/create/reel/caption.tsx');
  assert.match(oldCaption, /if \(!publishing && publishedReelId\) \{[\s\S]*?requestHomePostFocus\(publishedReelId\)[\s\S]*?goReplace\('\/home'\)/);
  assert.match(oldCaption, /requestHomePostFocus\(id\);[\s\S]*?goReplace\('\/home'\)/);
  assert.doesNotMatch(oldCaption, /goReplace\('\/reels'\)/);
});

test('Home puts the requested post first and scrolls to it once', () => {
  const home = fs.readFileSync('app/(tabs)/home.jsx', 'utf8');
  assert.match(home, /peekHomePostFocus\(\) && feedView !== 'forYou'[\s\S]*?setFeedView\('forYou'\)/);
  assert.match(home, /const focusId = takeHomePostFocus\(\);/);
  assert.equal((home.match(/takeHomePostFocus\(\)/g) ?? []).length, 1, 'focus is consumed in one place');
  assert.match(home, /if \(focusId\) \{[\s\S]*?void loadFirstPage\(\);/);
  assert.match(home, /fetchPostById\(focusId\)/);
  assert.match(home, /const isOwnPost = Boolean\(target && target\.author\?\.username === me\);/);
  assert.match(home, /if \(target && isOwnPost && isVisible\) \{[\s\S]*?nextPosts = \[target, \.\.\.nextPosts\.filter\(\(post\) => post\.id !== focusId\)\]/);
  assert.match(home, /focusTargetRef\.current = null;\n\s+if \(!target \|\| !isOwnPost \|\| !isVisible\)/);
  assert.doesNotMatch(home, /setTimeout\([\s\S]{0,160}350\)/, 'focus is not left active for a timer window');
  assert.match(home, /setFocusTargetId\(\(current\) => \(current === focusTargetId \? null : current\)\)/);
  assert.match(home, /feedGeneration\.current \+= 1;[\s\S]{0,300}focusTargetRef\.current = null;[\s\S]{0,80}setFocusTargetId\(null\);/);
  assert.match(home, /listRef\.current\?\.scrollToIndex\(\{ index, animated: false, viewPosition: 0 \}\)/);
});

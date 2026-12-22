import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('feed header puts location under username and before music, truncating safely', () => {
  const header = read('components/posts/PostHeader.tsx');
  const loc = header.indexOf('{post.location ? (');
  const audio = header.indexOf('{audioLine ? (');
  assert.ok(loc > 0 && audio > 0);
  assert.ok(loc < audio, 'location line must render before the music line');
  assert.match(header, /ellipsizeMode="tail"/);
  assert.match(header, /styles\.authorText[\s\S]*minWidth: 0/);
  assert.match(header.slice(loc, audio), /mutedColor/);
  assert.doesNotMatch(header, /Suggested:/);
});

test('caption flows never auto-add a location and allow X removal', () => {
  const reel = read('app/create/reel/caption.tsx');
  assert.doesNotMatch(reel, /suggestedLocation/);
  assert.match(reel, /value=\{location\?\.name\} onClear=\{location \? clearLocation : undefined\}/);
  assert.match(reel, /editing \? \([\s\S]*?<CaptionRow[\s\S]*?title="Add location"[\s\S]*?onClear=\{location \? clearLocation : undefined\}/);
  const post = read('src/screens/PostCaption.tsx');
  assert.match(post, /onClear=\{location \? clearLocation : undefined\}/);
  assert.match(post, /setLocation\(null\)/);
  const composer = read('src/screens/TikTokStyleEditor/postComposer.tsx');
  assert.match(composer, /accessibilityLabel="Remove location"/);
  assert.match(composer, /label=\{location \? `Location · \$\{location\.name\}` : 'Location'\}/);
  const editReel = read('src/screens/ReelEditCaption.tsx');
  assert.match(editReel, /accessibilityLabel="Remove location"/);
});

test('new posts and reels send location id to the API', () => {
  const reel = read('app/create/reel/caption.tsx');
  assert.match(reel, /locationId: location\?\.id/);
  assert.match(reel, /locationId: location\?\.id/);
  const post = read('src/screens/PostCaption.tsx');
  assert.match(post, /publishSinglePhotoPost/);
  const api = read('lib/api.ts');
  assert.match(api, /location_id: input\.locationId/);
  assert.match(api, /body\.location_id = edits\.locationId \?\? null/);
});

test('edit post sends location changes and updates feed, profile, reels', () => {
  const reel = read('app/create/reel/caption.tsx');
  assert.match(reel, /updatePostCaption\(editPostId, text, \{[\s\S]*?locationId:/);
  assert.match(reel, /useFeedStore\.getState\(\)\.updatePostEdits\(editPostId/);
  assert.match(reel, /useReelsStore\.getState\(\)\.updateReelEdits\(editPostId/);
  assert.match(reel, /useProfileStore\.getState\(\)\.updatePostEdits\(editPostId/);
  const edit = read('lib/postEdit.ts');
  assert.match(edit, /location=\$\{encodeURIComponent/);
  assert.match(edit, /locationId=\$\{encodeURIComponent/);
});

test('private account content is excluded from public location pages and maps', () => {
  const worker = read('worker/src/index.js');
  assert.match(worker, /LOCATION_POST_VISIBLE[\s\S]*?AND COALESCE\(pu\.is_private,0\)=0/);
  assert.doesNotMatch(worker.match(/const LOCATION_POST_VISIBLE = `[\s\S]*?`;/)[0], /pu\.id=\? OR EXISTS\(SELECT 1 FROM follows f/);
  assert.match(worker, /const locationParams = \(user\) => Array\(14\)\.fill\(user\?\.id \?\? ''\)/);
  assert.match(worker, /p\.location_id = \? AND COALESCE\(\(SELECT is_private FROM users WHERE id=p\.user_id\),0\)=0/);
});

test('location page has place map header, Top/Recent tabs and opens content', () => {
  const page = read('screens/PlaceFeedScreen.tsx');
  assert.match(page, /place\?\.name \?\? 'Place'/);
  assert.match(page, /\/explore\/location\/\$\{encodeURIComponent\(id\)\}\/map/);
  assert.match(page, /'top','recent'/);
  assert.match(page, /PostsViewer/);
  assert.match(page, /onPress=\{\(\) => setViewerIndex\(index\)\}/);
});

test('location search finds Paris and nearby is opt-in', () => {
  const search = read('lib/mockSearch.ts');
  assert.match(search, /id: 'paris', name: 'Paris', city: 'France'/);
  const add = read('src/screens/AddLocation.tsx');
  assert.match(add, /Find places near me/);
  assert.match(add, /requestForegroundPermissionsAsync/);
  assert.ok(add.indexOf('loadNearby') < add.indexOf('requestForegroundPermissionsAsync'));
});

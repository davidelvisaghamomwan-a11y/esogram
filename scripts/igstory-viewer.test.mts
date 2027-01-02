// Source checks for the Instagram-style story viewer (replaces the old
// viewer tests, which read the deleted viewer code).
// Run from the repo root: node --test scripts/igstory-viewer.test.mts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');
const viewer = read('components/igstory/InstagramStoryViewer.tsx');
const route = read('app/story/ig-preview.tsx');
const dynamicRoute = read('app/story/[username].tsx');
const home = read('app/(tabs)/home.jsx');

test('the /story/:username route opens the Instagram-style viewer', () => {
  assert.match(dynamicRoute, /from '\.\/ig-preview'/);
  assert.match(route, /<InstagramStoryViewer/);
});

test('media fills the screen: cover, never contain (no black bars)', () => {
  assert.match(viewer, /contentFit="cover"/);
  assert.doesNotMatch(viewer, /contentFit="contain"/);
});

test('a broken last story stays on a card and never closes by itself', () => {
  assert.match(viewer, /brokenItemAction\(s\.index, s\.count\)/);
  assert.match(viewer, /count: items\.length/);
  assert.match(viewer, /Story unavailable/);
});

test('hold pauses the story; swipe down closes', () => {
  assert.match(viewer, /onPressIn=\{\(\) => setPaused\(true\)\}/);
  assert.match(viewer, /latest\.current\.onClose\(\)/);
});

test('owner bar: Activity, Create, Send, More, with no Facebook button', () => {
  for (const label of ['Activity', 'Create', 'Send', 'More']) {
    assert.match(viewer, new RegExp(`>${label}<`));
  }
  assert.doesNotMatch(viewer, /Facebook/);
});

test('other people\'s stories: Send message pill with heart and send', () => {
  assert.match(viewer, /placeholder="Send message"/);
  assert.match(viewer, /heart-outline/);
  assert.match(viewer, /paper-plane-outline/);
});

test('home uses the new story row and opens the new viewer', () => {
  assert.match(home, /IgStoryTray as StoryTray/);
  assert.match(home, /pathname: '\/story\/ig-preview'/);
});

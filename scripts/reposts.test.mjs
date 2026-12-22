import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const worker = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
const schema = readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8');
const feed = readFileSync(new URL('../lib/feed.ts', import.meta.url), 'utf8');
const store = readFileSync(new URL('../store/feedStore.ts', import.meta.url), 'utf8');
const actionBar = readFileSync(new URL('../components/posts/PostActionBar.tsx', import.meta.url), 'utf8');
const reelActions = readFileSync(new URL('../components/reels/ReelActions.tsx', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('../components/posts/RepostSheet.tsx', import.meta.url), 'utf8');
const postCard = readFileSync(new URL('../components/posts/PostCard.tsx', import.meta.url), 'utf8');
const tabs = readFileSync(new URL('../components/ProfileTabs.tsx', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../components/profile/ProfileScreen.tsx', import.meta.url), 'utf8');

test('reposts table is persistent and blocks duplicate reposts per user and post', () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS reposts \(\s*post_id TEXT NOT NULL,\s*user_id TEXT NOT NULL,\s*created_at TEXT NOT NULL,\s*PRIMARY KEY \(post_id, user_id\)/);
  assert.match(worker, /CREATE TABLE IF NOT EXISTS reposts/);
  assert.match(worker, /INSERT OR IGNORE INTO reposts \(post_id, user_id, created_at\)/);
});

test('repost endpoints are authenticated and reuse post visibility rules', () => {
  const routes = [
    "['POST', /^\\/api\\/posts\\/(?<id>[^/]+)\\/repost$/, repostPost],",
    "['DELETE', /^\\/api\\/posts\\/(?<id>[^/]+)\\/repost$/, unrepostPost],",
    "['GET', /^\\/api\\/posts\\/(?<id>[^/]+)\\/reposts$/, listPostReposters],",
    "['GET', /^\\/api\\/users\\/(?<username>[^/]+)\\/reposts$/, listUserReposts],",
    "['POST', /^\\/api\\/reels\\/(?<id>[^/]+)\\/repost$/, repostPost],",
    "['DELETE', /^\\/api\\/reels\\/(?<id>[^/]+)\\/repost$/, unrepostPost],",
  ];
  for (const route of routes) assert.ok(worker.includes(route), `missing route ${route}`);
  assert.match(worker, /async function repostPost[\s\S]*?requireUser\(request, env\)[\s\S]*?assertCanViewPost\(env, params\.id, user\.id\)/);
  assert.match(worker, /async function unrepostPost[\s\S]*?requireUser\(request, env\)/);
  assert.match(worker, /async function listUserReposts[\s\S]*?canViewPrivateAccount[\s\S]*?POST_AUDIENCE_VISIBILITY[\s\S]*?user_blocks/);
});

test('repost creation notifies once, never self, and has rate limiting', () => {
  assert.match(worker, /REPOST_MAX_PER_WINDOW = 30/);
  assert.match(worker, /Too many reposts/);
  assert.match(worker, /changes \?\? 0\) > 0 && post\.user_id !== user\.id[\s\S]*?notify\(request, env, post\.user_id, user\.id, 'repost', params\.id\)/);
  assert.doesNotMatch(worker, /UPDATE posts SET .*repost/);
});

test('home feed keeps reposter separate from original post and author', () => {
  assert.match(worker, /FROM reposts r[\s\S]*?JOIN posts p ON p\.id = r\.post_id[\s\S]*?reposter_username/);
  assert.match(feed, /repostedBy\?: \{[\s\S]*?username: string;/);
  assert.match(postCard, /repostedByOther[\s\S]*?\{repostedByOther\.username\}[\s\S]*?reposted/);
  assert.match(postCard, /post\.repostedBy\.username !== post\.author\.username/);
  assert.match(postCard, /onOpenProfile=\{openProfile\}/);
});

test('confirmation sheet uses the exact wording and actions', () => {
  assert.match(sheet, /Repost this post\?/);
  assert.match(sheet, /It will appear in your feed with the original creator&apos;s name\.|It will appear in your feed with the original creator's name\./);
  assert.match(sheet, /Reposted!/);
  assert.match(sheet, /Remove repost/);
  assert.match(sheet, /View in Feed/);
  assert.match(sheet, /accessibilityRole="button"/);
});

test('post and reel action bars show repost icon, count and purple active state', () => {
  assert.match(actionBar, /name="repeat"[\s\S]*?#8B5CF6|Ionicons name="repeat"[\s\S]*?#8B5CF6/);
  assert.match(actionBar, /repostCount/);
  assert.match(reelActions, /Ionicons name="repeat"[\s\S]*?#A78BFA/);
  assert.match(reelActions, /onRepost/);
});

test('client API is persistent and optimistic UI rolls back on failure', () => {
  assert.match(feed, /export async function setPostReposted[\s\S]*?method: reposted \? 'POST' : 'DELETE'/);
  assert.match(feed, /export async function loadUserReposts[\s\S]*?\/reposts/);
  assert.match(store, /toggleRepost:[\s\S]*?Reposted! This post is now in your feed\.[\s\S]*?setPostReposted\(postId, next\)\.catch\([\s\S]*?posts: before/);
});

test('profile has fourth Reposts tab in Posts, Reels, Tagged, Reposts order', () => {
  const keys = [...tabs.matchAll(/key: '(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual(keys, ['posts', 'reels', 'tagged', 'reposts']);
  assert.match(profile, /loadUserReposts\(accountName\)/);
  assert.match(profile, /Posts you have reposted/);
});

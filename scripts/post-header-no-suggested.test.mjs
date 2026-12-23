import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const header = readFileSync('components/posts/PostHeader.tsx', 'utf8');
const postCard = readFileSync('components/posts/PostCard.tsx', 'utf8');
const aiCard = readFileSync('components/feed/AiCharacterPostCard.tsx', 'utf8');
const exploreViewer = readFileSync('components/explore/ExplorePhotoViewer.tsx', 'utf8');
const profilePosts = readFileSync('components/profile/PostsViewer.tsx', 'utf8');

test('post header has no Suggested for you label anywhere', () => {
  assert.doesNotMatch(header, /Suggested for you/i);
  assert.ok(!header.includes("post.source === 'suggested'"), 'suggested source no longer renders a header label');
  assert.ok(header.includes("post.source === 'followedHashtag'"), 'hashtag-followed marker is unchanged');
});

test('header keeps username, Follow button and three-dot menu in one right-aligned row', () => {
  const author = header.indexOf('<View style={styles.author}>');
  const follow = header.indexOf('!isOwn && (!isFollowing || followedHere) ? (');
  const more = header.indexOf('accessibilityLabel="More options"');
  assert.ok(author > 0 && follow > author && more > follow, 'author block sits left, Follow then menu sit right');
  assert.match(header, /author: \{\s*flex: 1,/, 'author block takes the free width so no blank label gap remains');
  assert.match(header, /accessibilityLabel=\{isFollowing \? `Following \$\{post\.author\.username\}` : isRequested \? `Follow request sent to \$\{post\.author\.username\}` : `Follow \$\{post\.author\.username\}`\}/, 'Follow button accessibility label stays');
  assert.match(header, /\{offline \? 'Offline' : isRequested \? 'Requested' : followingNow \? 'Following' : 'Follow'\}/, 'Follow button toggles optimistically between Follow and Following');
  assert.match(header, /onPress=\{onOpenProfile\}/, 'username and avatar still open the profile');
  assert.match(header, /\{post\.location \? \([\s\S]*?onOpenLocation[\s\S]*?\{audioLine \? \(/, 'location then music lines stay under the username');
});

test('feed, Explore and profile post views all use the shared PostCard header', () => {
  assert.match(postCard, /<PostHeader/);
  assert.match(aiCard, /<PostHeader/);
  assert.match(exploreViewer, /<PostCard/);
  assert.match(profilePosts, /<PostCard/);
});

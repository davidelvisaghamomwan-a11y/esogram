const assert = require('node:assert/strict');
const fs = require('node:fs');

// Static checks for the Story viewer, DM story cards and the stores they use.
const read = (path) => fs.readFileSync(path, 'utf8');
const viewer = read('app/story/[username].tsx');
const viewerSheet = read('components/story/StoryViewersSheet.tsx');
const messageBubble = read('components/dm/MessageBubble.tsx');
const dmScreen = read('app/direct/t/[threadId]/index.tsx');
const dmStore = read('store/dmStore.ts');
const storyStore = read('store/storyStore.ts');
const storyApi = read('lib/storyApi.ts');
const dmApi = read('lib/dmApi.ts');
const dmData = read('lib/dmData.ts');
const storyData = read('lib/storyData.ts');
const viewersStore = read('store/storyViewersStore.ts');
const viewersApi = read('lib/storyViewersApi.ts');
const storyControls = read('app/settings/story-controls.tsx');
const storyPrivacy = read('app/story/privacy-settings.tsx');

// Viewer: edge-to-edge media with soft gradients only, never solid bands or a tablet frame.
assert.ok(viewer.includes("import { LinearGradient } from 'expo-linear-gradient'"));
assert.ok(viewer.includes('styles.topFade') && viewer.includes('styles.bottomFade'));
assert.ok(!viewer.includes('styles.topScrim') && !viewer.includes('styles.bottomScrim'));
assert.ok(!viewer.includes('storyFrameWidth'), 'tablet 9:16 frame with black bars is removed');
assert.ok(!/topScrim:\s*\{[\s\S]*?backgroundColor/.test(viewer), 'no solid top band');
assert.ok(!/bottomScrim:\s*\{[\s\S]*?backgroundColor/.test(viewer), 'no solid bottom band');
assert.ok(viewer.includes('rgba(0,0,0,0.58)') && viewer.includes('rgba(0,0,0,0.66)'), 'fades use soft alpha stops');
assert.ok(viewer.includes('<StatusBar style="light" />'));

// Real profile photo first, letter placeholder only when there is none.
assert.ok(viewer.includes('source={story.avatarUrl ?? user?.avatar}'), 'header avatar uses the story owner real photo');
assert.ok(storyData.includes('avatarUrl?: string;'));
assert.ok(storyData.includes('replyPrivacy?'));
assert.ok(storyData.includes('canReply?: boolean;'));
assert.ok(storyStore.includes('avatarUrl: row.avatar_url ?? undefined'));
assert.ok(storyStore.includes('avatarUrl: remote.avatarUrl ?? item.avatarUrl'));
assert.ok(storyApi.includes('reply_privacy?: string | null;'));
assert.ok(storyApi.includes('can_reply?: boolean | null;'));

// Progress segmented per story; tap right/left, hold to pause, swipe down to close.
assert.ok(viewer.includes('<StoryProgress') && viewer.includes('count={stories.length} index={index} progress={progress} paused={isPaused}'));
assert.ok(viewer.includes('if (!held.current) previous();') && viewer.includes('if (!held.current) next();'));
assert.ok(viewer.includes('held.current = true;') && viewer.includes('if (held.current) setHolding(false);'));
assert.ok(viewer.includes('onMoveShouldSetPanResponder'));
assert.ok(viewer.includes('closeScale'), 'swipe down shrinks the story instead of only fading it');
assert.ok(viewer.includes('storyOpenOrigin'), 'the shrink aims at the tray ring that opened the story');
assert.ok(viewer.includes('openingFromTray ? 0.16 : 1'), 'opening from the tray grows the story out of the ring');
assert.ok(viewer.includes('toValue: 0.2') === false, 'the closing card stays opaque while it shrinks');

// Bottom bar: reply placeholder, heart, send icon; typing swaps the icon to Send.
assert.ok(viewer.includes('placeholder={`Reply to ${storyOwner}...`}'));
assert.ok(viewer.includes('const typingReply = reply.trim().length > 0;'));
assert.ok(viewer.includes('{typingReply ? (') && viewer.includes('Send</Text>'));
assert.ok(viewer.includes('name="paper-plane-outline"'));
assert.ok(viewer.includes('onSubmitEditing={() => void submitReply()}'));
assert.ok(viewer.includes("name={liked[story.id] ? 'heart' : 'heart-outline'}"));
assert.ok(viewer.includes('color={liked[story.id] ? STORY.heart : STORY.text}'));
assert.ok(viewer.includes('onFocus={() => setPaused(true)}') && viewer.includes('onBlur={() => setPaused(false)}'));
assert.ok(viewer.includes('Keyboard.dismiss()'));
assert.ok(storyStore.includes('// Optimistic: the heart fills red before the network answers.'));
assert.ok(storyStore.includes('toggleLike: (id, onResult) => {'));
assert.ok(storyStore.includes('onResult?.(result ?? null)'));
assert.ok(storyStore.includes('likeStoryRemote(story.remoteId, next)'));

// Reply is a private DM; AI characters start typing immediately and get polled.
assert.ok(viewer.includes('sendStoryReply(story.id, text, clientReplyId)'));
assert.ok(viewer.includes('Failed to send. Tap to retry'));
assert.ok(viewer.includes('Message sent'));
assert.ok(viewer.includes('heartScale'));
assert.ok(viewer.includes('viewerToast'));
assert.ok(viewer.includes('if (result.aiReplying) watchAiReply(result.threadId);'));
assert.ok(viewer.includes('dm.setTyping(threadId, owner, true);'));
assert.ok(viewer.includes('void dm.syncThreadTyping(threadId);'));
assert.ok(viewer.includes('void dm.loadMessages(threadId);'));
assert.ok(storyStore.includes('Promise<StoryReplyResult | null>'));
assert.ok(storyApi.includes('export type StoryReplyResult'));
assert.ok(storyApi.includes('export type StoryReactionResult'));

// Username/time opens profile; ... menu has Mute, Report, View profile only for other people's stories.
assert.ok(viewer.includes("go(`/profile/${owner}`)"));
assert.ok(viewer.includes('normalizeId(activeStory?.username) === normalizeId(me)'), 'own story is recognized by username when the id is missing');
assert.ok(viewer.includes('label="Delete story"'), 'own story options include Delete story');
assert.ok(viewer.includes('const user = isMine ? users[me] : users[storyOwner];'), 'story page uses the ownership passed by the viewer');
assert.ok(viewer.includes('label="Mute"'));
assert.ok(viewer.includes('label="Report"'));
assert.ok(viewer.includes('label="View profile"'));
assert.ok(!viewer.includes('label={`Block @${owner}`}'));
assert.ok(!viewer.includes('BlockConfirmSheet'));
assert.ok(!viewer.includes("label={following.includes(owner) ? 'Unfollow' : 'Follow'}"));
assert.ok(!viewer.includes('setBlockOpen'));

// Own story: no reply box, viewers and likes pills open the sheet on the matching tab.
assert.ok(viewer.includes('Your own story: viewers, likes and insights only, never a reply box.'));
assert.ok(viewer.includes('setViewersTab(\'viewers\')') && viewer.includes('setViewersTab(\'likes\')'));
assert.ok(viewer.includes('initialTab={viewersTab}'));
assert.ok(viewerSheet.includes('if (visible) setTab(initialTab);'));
assert.ok(viewersApi.includes('export async function fetchStoryLikesRemote'));
assert.ok(viewersApi.includes('/api/stories/${encodeURIComponent(storyId)}/likes'));
assert.ok(viewersStore.includes('fetchStoryLikesRemote(remoteId)'));
assert.ok(viewersStore.includes('likes: { ...state.likes, [storyId]: likes }'));

// Privacy Off hides the reply box; the server answer also wins.
assert.ok(viewer.includes("story?.replyPrivacy !== 'off' && story?.canReply !== false"));
assert.ok(viewer.includes(') : canReply ? ('));
assert.ok(viewer.includes(') : null}'));
assert.ok(viewer.includes('if (!story || !reply.trim() || !canReply || sendingReply.current) return;'));
assert.ok(storyControls.includes("label: 'People I follow'"));
assert.ok(storyControls.includes("value: 'everyone'") && storyControls.includes("value: 'off'"));
assert.ok(storyPrivacy.includes("useSettingsStore.getState().updateSetting('storyReplies', value as Audience)"), 'story settings screen persists reply privacy');
assert.ok(storyPrivacy.includes("'People I follow'"), 'story settings screen uses People I follow');
assert.ok(storyPrivacy.includes('remote?.storyReplies'), 'story settings screen loads saved reply privacy');

// DM thread: story thumbnail + Replied to your story + message; after expiry Story unavailable.
assert.ok(dmData.includes('storyReply?: boolean;'));
assert.ok(dmData.includes('storyUnavailable?: boolean;'));
assert.ok(dmApi.includes('story_reply?: boolean;'));
assert.ok(dmApi.includes('story_unavailable?: boolean;'));
assert.ok(dmStore.includes("storyReply: row.kind === 'story_reply'"));
assert.ok(dmStore.includes("storyLike: row.story_like === true || row.story_action === 'like'"));
assert.ok(dmStore.includes('storyHighlightId: row.story_highlight_id ?? undefined'));
assert.ok(messageBubble.includes("'Replied to your story'"));
assert.ok(messageBubble.includes("'You replied to their story'"));
assert.ok(messageBubble.includes("'Liked your story'"));
assert.ok(messageBubble.includes("'You liked their story'"));
assert.ok(messageBubble.includes("'Replied to your highlight'"));
assert.ok(messageBubble.includes("'Story unavailable'"));
assert.ok(messageBubble.includes('storyThumbFrame'));
assert.ok(messageBubble.includes('width: 90, height: 160'));
assert.ok(messageBubble.includes('storyHeartBadge'));
assert.ok(messageBubble.includes('storyPlayBadge'));
assert.ok(messageBubble.includes('onStoryUnavailable'));
assert.ok(dmScreen.includes('showStoryThumb={item.showStoryThumb}'));
assert.ok(dmScreen.includes("onStoryUnavailable={() => show('Story unavailable')}"));
assert.ok(dmScreen.includes('sameStoryReply'));
assert.ok(dmData.includes('storyLike?: boolean;'));
assert.ok(dmData.includes('storyHighlightId?: string;'));
assert.ok(messageBubble.includes("storyLike"));

// DM typing sync: server route, store action, chat screen polling while an AI answer is pending.
assert.ok(dmApi.includes('export async function fetchThreadTyping'));
assert.ok(dmApi.includes('/api/threads/${encodeURIComponent(threadId)}/typing'));
assert.ok(dmStore.includes('syncThreadTyping: async (threadId) => {'));
assert.ok(dmStore.includes('fetchThreadTyping(threadId)'));
assert.ok(dmStore.includes('setTyping, syncThreadTyping, armDisappearing'));
assert.ok(dmScreen.includes('void syncThreadTyping(threadId);'));
assert.ok(dmScreen.includes('}, 1200);'));
assert.ok(dmScreen.includes('const typingCount = typing.length;'));

console.log('Story viewer, reply and AI typing UI checks passed');

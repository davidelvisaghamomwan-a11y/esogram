/**
 * Guard the Reel bottom UI contract from the reference photos:
 * owner row, caption, comment preview, music/people pills and the
 * "In this reel" tagged-people sheet.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const info = read('components/reels/ReelInfo.tsx');
const feed = read('components/reels/ReelFeed.tsx');
const sheet = read('components/reels/ReelTaggedSheet.tsx');
const create = read('app/create/reel/caption.tsx');
const edit = read('src/screens/ReelEditCaption.tsx');
const api = read('lib/api.ts');
const publish = read('lib/media/publishReel.ts');
const reels = read('lib/reels.ts');

/* Bottom-left order in the source: owner row, caption, comment preview, pills. */
const ownerAt = info.indexOf('styles.ownerRow');
const captionAt = info.indexOf('styles.caption');
const commentAt = info.indexOf('styles.commentPreview');
const pillsAt = info.indexOf('styles.pillsRow');
assert.ok(ownerAt > 0 && captionAt > ownerAt, 'owner row comes before the caption');
assert.ok(commentAt > captionAt, 'caption comes before the comment preview');
assert.ok(pillsAt > commentAt, 'comment preview comes before the pills row');

/* Owner row: avatar, username, Follow/Following/Requested. */
assert.match(info, /Following[^]*Requested/);
assert.match(info, /styles\.followPillMuted/);
assert.match(info, /ensureReelProfile|handleFollow/);

/* Caption: one line collapsed, full when expanded, tappable links. */
assert.match(info, /numberOfLines=\{expanded \? undefined : 1\}/);
assert.match(info, /ellipsizeMode="tail"/);
assert.match(info, /parseCaption\(caption\)/);
assert.match(info, /hashtagRoute\(segment\.value\)/);
assert.match(info, /openMention\(segment\.value\)/);
assert.match(info, /profileRoute\(partialProfileFromAuthor/);
assert.match(info, /setExpanded\(\(value\) => !value\)/);

/* Comment preview: hidden when zero, points at latest commenter. */
assert.match(info, /totalComments > 0 \? \(/);
assert.match(info, /otherComments > 0/);
assert.match(info, /others commented/);
assert.match(info, /onPress=\{onComments\}/);

/* Pills: every reel has an audio id (song or original sound), people hidden with no tags. */
assert.match(info, /reel\.audio\?\.id && audioText \? \(/);
assert.match(info, /name="musical-note"/);
assert.match(info, /onPress=\{onAudio\}/);
assert.match(info, /taggedPeople\.length > 0 \? \(/);
assert.match(info, /name="person"/);
assert.match(info, /taggedPeople\.length === 1 \? 'person' : 'people'/);
assert.match(info, /onPress=\{onPeople\}/);
assert.doesNotMatch(info, /reelHasMusic/, 'original audio also shows the tappable pill');
assert.match(info, /maxWidth: Math\.max\(180, width - 84\)/);

/* Tagged sheet like photo 1. */
assert.match(sheet, /In this reel/);
assert.match(sheet, /styles\.handle/);
assert.match(sheet, /<Modal/);
assert.match(sheet, /<FlatList/);
assert.match(sheet, /FOLLOW_BLUE = '#0095F6'/);
assert.match(sheet, /isFollowing \? 'Following' : requested \? 'Requested' : 'Follow'/);
assert.match(sheet, /onPress=\{\(\) => openProfile\(item\)\}/);
assert.match(sheet, /onPress=\{\(\) => toggleFollow\(item\)\}/);
assert.match(sheet, /ensureReelProfile\(/);
assert.match(sheet, /followUser\(username\)|unfollowUser\(username\)/);
/* toggleFollow must not close the sheet; only openProfile closes it. */
const toggleBody = sheet.slice(sheet.indexOf('const toggleFollow'), sheet.indexOf('return ('));
assert.ok(!/onClose\(/.test(toggleBody), 'Follow toggle keeps the sheet open');
const profileBody = sheet.slice(sheet.indexOf('const openProfile'), sheet.indexOf('const toggleFollow'));
assert.match(profileBody, /onClose\(\)/);
assert.match(profileBody, /go\(route\)/);

/* ReelFeed wires comments + people pills and reactive follow/unfollow. */
assert.match(feed, /'options' \| 'tags'/);
assert.match(feed, /onComments=\{\(\) => setSheet\('comments'\)\}/);
assert.match(feed, /onPeople=\{\(\) => setSheet\('tags'\)\}/);
assert.match(feed, /<ReelTaggedSheet/);
assert.match(feed, /people=\{currentReel\.tagPins\}/);
assert.match(feed, /unfollowUser\(reel\.username\)/);
assert.match(feed, /ensureReelProfile\(\{/);

/* Create and Edit save tagged user ids to the API. */
assert.match(create, /\/create\/tag-people\?reel=1/);
assert.match(create, /taggedUsers: tags\.map/);
assert.match(create, /user_id: profileUsers\[tag\.username\]\.id/);
assert.match(create, /tagPins: tags\.map/);
assert.match(edit, /userId: user\.id/);
assert.match(edit, /user_id: pin\.userId/);
assert.match(edit, /taggedUsers: pins\.map/);
assert.match(api, /user_id\?: string/);
assert.match(publish, /user_id\?: string/);

/* Reel response mapping carries the new fields. */
assert.match(reels, /tagged_users\?: ReelTagRow\[\] \| null/);
assert.match(reels, /comment_preview\?: \{/);
assert.match(reels, /has_music\?: number \| boolean \| null/);
assert.match(reels, /normalizeTagPins\(row\.tagged_users\)/);
assert.match(reels, /commentPreview: preview/);
assert.match(reels, /isOriginal: !hasMusic/);

console.log('Reel bottom UI and tagged sheet checks passed');

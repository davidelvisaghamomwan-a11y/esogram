/**
 * Profile media tab separation checks.
 *
 * Grid = photos only (plus mixed carousels, marked with the carousel icon).
 * Reels = videos/reels only. Grid tiles never show duration labels. Empty
 * tabs never borrow media from the other tab. AI profiles use the same path.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (file) => fs.readFileSync(file, 'utf8');

const tabs = read('components/ProfileTabs.tsx');
assert.match(tabs, /\{ key: 'posts', label: 'Photos', icon: 'grid-outline' \}/, 'Grid tab uses the 4-square icon');
assert.match(tabs, /\{ key: 'reels', label: 'Reels', icon: 'film-outline' \}/, 'Reels tab uses the film icon');

const grid = read('components/ProfileGrid.tsx');
assert.ok(!/item\.type === 'post'[\s\S]{0,200}formatDuration/.test(grid), 'Grid photo tiles never render a duration');
assert.match(grid, /item\.type === 'reel' \? \([\s\S]*?formatDuration\(item\.duration\)/, 'Reels tiles render duration');
assert.match(grid, /item\.type === 'reel' \? \([\s\S]*?item\.views/, 'Reels tiles render the view count');
assert.match(grid, /\) : item\.carousel \? \([\s\S]*?copy-outline/, 'Grid carousel posts show the carousel mark');
assert.ok(!grid.includes("Ionicons name={item.carousel ? \"copy-outline\" : \"videocam\"}"), 'Grid has no video duration badge');

const screen = read('components/profile/ProfileScreen.tsx');
assert.match(screen, /function sliderIsPhoto\(type: string \| undefined\): boolean \{\s*return type !== 'video' && type !== 'reel';/, 'Grid classifies media types as photo only');
assert.match(screen, /const hasPhoto = \([\s\S]*?slides\.some\(\(slide\) => sliderIsPhoto\(slide\.type\)\)/, 'Grid requires a photo slide');
assert.match(screen, /if \(item\.video \|\| !item\.id/, 'Grid rejects any video tile');
assert.match(screen, /carousel: item\.carousel === true,[\s\S]*?video: false,/, 'Grid uses the server carousel flag and never marks a video');
assert.ok(!/for \(const item of slimGridItems\) \{[\s\S]{0,160}duration: item\.duration/.test(screen), 'Grid does not pass video duration to tiles');
assert.match(screen, /type: 'reel' as const,[\s\S]*?duration: reel\.duration/, 'Reels pass their duration to the tile overlay');
assert.match(screen, /fromServer = storeReels[\s\S]*?Boolean\(reel\.video\)/, 'Reels tab only uses reels with video');
assert.match(screen, /fromDevice = reels[\s\S]*?Boolean\(reel\.video\)/, 'Device reels also require video');
assert.match(screen, /profileReelOrder=\{myReelOrder\}/, 'Reels viewer is limited to this profile reel order');
assert.match(screen, /onPressReel=\{\(reelId\) => \{[\s\S]*?setReelsViewerStartId\(reelId\);\s*setReelsViewerOpen\(true\);/, 'A Reel tile opens the full-screen reel viewer');
assert.match(screen, /const gridIds = visibleGridItems\.filter\(\(item\) => item\.type === 'post'\)\.map\(\(item\) => item\.id\)/, 'Photo viewer swipes through Grid photo posts only');
assert.match(screen, /: 'No reels yet'/, 'Reels empty state says No reels yet');
assert.match(screen, /: 'No photos yet'/, 'Grid empty state says No photos yet');
assert.ok(!screen.includes("No posts yet"), 'Old No posts yet text is removed');

const worker = read('worker/src/index.js');
assert.match(worker, /ALTER TABLE posts ADD COLUMN post_kind TEXT NOT NULL DEFAULT ''/, 'Worker stores server post classification');
assert.ok(worker.includes('const isReel = `((${explicitReel} AND ${video}) OR (${video} AND NOT ${photo}))`;'), 'Reels are videos/reels only');
assert.ok(worker.includes('const isPhoto = `(NOT ${explicitReel} AND ${photo})`;'), 'Grid is photo/mixed only and excludes Reels');
assert.ok(worker.includes("const filter = tab === 'reels' ? ` AND ${isReel}` : tab === 'posts' ? ` AND ${isPhoto}` : '';"), 'Tabs use mutually exclusive server filters');
assert.match(worker, /post_kind, duration_ms, caption, created_at\)[\s\S]*?mediaType === 'video' \? 'reel' : 'photo'/, 'AI mirrored posts receive the same server classification');
assert.match(read('lib/api.ts'), /post_kind: input\.postKind === 'reel' \? 'reel' : 'post'/, 'Client publishes the explicit Reel kind');
assert.match(read('lib/media/publishReel.ts'), /postKind: 'reel'/, 'Reel publish sends the Reel kind');
assert.match(read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx'), /postKind: state\.createType === 'reel' \? 'reel' : 'post'/, 'Mixed editor publish sends its Reel/Grid kind');

console.log('Profile media tab checks passed: Grid photos only, Reels videos only, mixed carousels in Grid, AI included, empty states exact.');

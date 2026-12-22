const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');
const slice = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing block: ${start}`);
  return source.slice(from, to);
};

const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
const worker = read('worker/src/index.js');

/* Song picker and Volume have distinct heights and leave media visible. */
assert.match(editor, /const musicSheetHeight = soundView === 'volume'[\s\S]*?screenHeight \* 0\.40[\s\S]*?: Math\.round\(screenHeight \* 0\.55\)/, 'Volume is compact while the picker keeps its list height');
assert.match(editor, /const activeMusicSheetHeight = soundOpen && soundView === 'list' && musicSheetDragHeight !== null/, 'picker sheet height can be dragged');
assert.match(editor, /const previewFrameWidth = videoFrameWidth;\s*const previewFrameHeight = videoFrameHeight;/, 'the video frame keeps its editor dimensions');
assert.match(editor, /const frame = photoFrameForClip\(item\);/, 'photos keep their editor frame');
assert.match(editor, /const videoStageInset = storyFooterVisible \|\| soundOpen \? storyFooterHeight : 0;/, 'the video retains the dock reserve');
assert.match(editor, /soundOpen \? <View pointerEvents="none" style=\{\{ height: 56 \+ insetTop \}\} \/> : null/, 'the hidden header keeps its layout space');
assert.match(editor, /soundOpen \? <View pointerEvents="none" style=\{\{ height: storyFooterHeight, marginTop: 'auto' \}\} \/> : null/, 'the hidden dock keeps its layout space');
assert.match(editor, /accessibilityLabel="Close music sheet"[\s\S]*?onPress=\{\(\) => \{ Keyboard\.dismiss\(\); commitSounds\(\); \}\}/, 'tapping the visible media keeps the selected sound');
assert.match(editor, /volume=\{soundOpen \? 0 : originalPreviewLevel\}/, 'video is muted while the song sheet previews music');
assert.match(editor, /musicScrim: \{ \.\.\.StyleSheet\.absoluteFillObject, justifyContent: 'flex-end', zIndex: 60 \}/, 'the transparent sheet wrapper sits above the preview');
assert.match(editor, /const next = clampNumber\(\s*sheetDragStartHeight\.current - gesture\.dy,\s*minMusicSheetHeight,\s*maxMusicSheetHeight\s*\);/, 'dragging the sheet changes its height');
assert.match(editor, /const dragged = sheetDragStartHeight\.current - gesture\.dy;[\s\S]*?gesture\.dy > 90 && compact <= minMusicSheetHeight \+ 12/, 'pulling the sheet far down still closes it');
assert.match(editor, /musicSheet: \{ backgroundColor: SOLID_WHITE, borderTopLeftRadius: 24, borderTopRightRadius: 24,/, 'sheet is white with rounded top corners');
assert.match(editor, /musicHandle: \{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#C7C7CC'/, 'small grey drag handle');
assert.match(editor, /const musicSheetPan = useMemo\([\s\S]*?PanResponder\.create\([\s\S]*?closeSounds\(\)/, 'dragging down closes the sheet');

/* Tabs use black active text, a black underline and a black search icon. */
assert.match(editor, /import \{ useLanguage \} from '@\/lib\/i18n';/, 'the sheet reads the shared language table');
assert.match(editor, /const \{ t \} = useLanguage\(\);/, 'the editor uses the current language');
assert.match(editor, /t\.soundPicker\[tab\.labelKey\]/, 'tab labels come from i18n');
assert.match(editor, /musicTabLabel: \{ color: '#8A8A8A', fontSize: 16, fontFamily: fonts2026\.sansMedium, fontWeight: 'normal' \}/, 'inactive tabs are grey Medium');
assert.match(editor, /musicTabLabelActive: \{ color: SOLID_BLACK, fontFamily: fonts2026\.sansBold \}/, 'active tab is bold black');
assert.match(editor, /musicTabUnderline: \{[^}]*backgroundColor: SOLID_BLACK \}/, 'underline is black');
assert.ok(!editor.includes("musicTabUnderline: { position: 'absolute', bottom: 4, height: 3, width: '100%', borderRadius: 2, backgroundColor: '#428BFF' }"), 'blue underline is gone');
assert.match(editor, /<Ionicons name="search" size=\{25\} color=\{SOLID_BLACK\} \/>/, 'search icon is black');
const searchHeader = slice(editor, '<View {...musicSheetPan.panHandlers}>', '{soundError ?');
assert.match(searchHeader, /\{!searchOpen \? <>[\s\S]*?SOUND_TABS\.map[\s\S]*?<\/\> : \([\s\S]*?styles\.musicSearchRow/, 'tabs are absent while searching');
assert.match(searchHeader, /value=\{soundQuery\}[\s\S]*?onChangeText=\{setSoundQuery\}/, 'search keeps its existing query');
assert.match(searchHeader, /setSearchOpen\(false\);[\s\S]*?\{t\.soundPicker\.cancel\}<\/Text>/, 'Cancel exits search');
assert.match(searchHeader, /placeholder=\{t\.soundPicker\.searchPlaceholder\}/, 'search placeholder is localized');
assert.match(editor, /\{!searchOpen \? <View style=\{styles\.musicFooter\}>/, 'the Sound and Volume controls are hidden in search');

/* Rows: real artwork with light fallback, title, post count, duration, bookmark, divider. */
assert.match(editor, /function MusicArtwork\(/, 'rows use the artwork component');
assert.match(editor, /musicArtworkFallback: \{[^}]*backgroundColor: '#FFE8EE'/, 'fallback artwork is light, not dark');
assert.ok(!/musicArtwork: \{[^}]*backgroundColor: '#263247'/.test(editor), 'no dark song artwork fallback remains');
assert.match(editor, /musicTitle: \{ color: SOLID_BLACK, flexShrink: 1, fontSize: 16, fontFamily: fonts2026\.sansSemiBold, fontWeight: 'normal' \}/, 'title is black TikTok Sans SemiBold');
assert.match(editor, /musicTitleActive: \{ color: EDITOR_PINK, fontFamily: fonts2026\.sansBold \}/, 'active title is bold red/pink');
assert.match(editor, /musicMeta: \{ color: SHEET_MUTED, fontSize: 13, fontFamily: fonts2026\.sansMedium, fontWeight: 'normal', fontVariant: \['tabular-nums'\] \}/, 'subtitle is grey TikTok Sans Medium with tabular numbers');
assert.match(editor, /meta=\{`\$\{track\.artist\} \\u00B7 \$\{posts\} \$\{posts === 1 \? t\.soundPicker\.post : t\.soundPicker\.posts\} \\u00B7 \$\{formatTrackTime\(track\.durationSec\)\}`\}/, 'subtitle shows artist, localized posts and duration');
assert.match(editor, /name=\{favourite \? 'bookmark' : 'bookmark-outline'\} size=\{24\} color=\{SOLID_BLACK\}/, 'bookmark is black and fills when saved');
assert.match(editor, /musicRow: \{[^}]*borderBottomWidth: StyleSheet\.hairlineWidth/, 'rows have a hairline divider');
assert.match(editor, /musicRow: \{[^}]*paddingVertical: 6, minHeight: 64,/, 'rows use compact TikTok density');
assert.match(editor, /musicList: \{ flex: 1 \}/, 'list scrolls inside the sheet');

/* Playing or chosen row: red title, equalizer bars and red artwork border. */
assert.match(editor, /const active = music\?\.id === track\.id;/, 'playing and selected rows both show active style');
assert.match(editor, /playing=\{playingNow\}/, 'equalizer bars follow the real playback state, not selection');
assert.match(editor, /const playingNow = active && previewStatus === 'playing';/, 'bars animate only after the native sound starts');
assert.match(editor, /musicArtworkPlaying: \{ borderWidth: 2\.5, borderColor: EDITOR_PINK \}/, 'active artwork has a red/pink border');
assert.match(editor, /onPress=\{\(\) => applySound\(track\)\}/, 'one tap selects and previews');
assert.ok(!editor.includes('musicCheckButton'), 'the extra red check badge is gone');
assert.ok(!editor.includes('musicProgressRow'), 'the extra pink progress bar is gone');
assert.ok(!editor.includes('musicProgressFill'), 'no progress fill remains');
assert.ok(!editor.includes('checkmark-circle'), 'active rows use the equalizer only');

/* Fixed white footer: black Sound and Volume icons/labels, list pads under it. */
const footer = slice(editor, '<View style={styles.musicFooter}>', '</View> : null}');
assert.equal((footer.match(/<Pressable/g) || []).length, 2, 'footer has only Sound and Volume');
assert.match(footer, /accessibilityLabel=\{addedSoundMuted \? 'Unmute added sound' : 'Mute added sound'\}[\s\S]*?onPress=\{toggleMusicMuted\}/, 'Sound controls added sound only');
assert.match(footer, /name=\{addedSoundMuted \? 'music-off' : 'music-note'\}[\s\S]*?size=\{27\}[\s\S]*?color=\{SOLID_BLACK\}/, 'Sound icon is black');
assert.match(footer, /<Text style=\{styles\.musicFooterLabel\}>\{t\.soundPicker\.sound\}<\/Text>/, 'left footer label is localized Sound');
assert.ok(!footer.includes('Sound on') && !footer.includes('Sound off'), 'red Sound on/off text is removed');
assert.match(editor, /<Ionicons name="volume-high-outline" size=\{26\} color=\{SOLID_BLACK\} \/>/, 'Volume icon is black');
assert.match(footer, /<Text style=\{styles\.musicFooterLabel\}>\{t\.soundPicker\.volume\}<\/Text>/, 'right footer label is localized Volume');
assert.match(editor, /musicFooter: \{ flexShrink: 0,[^}]*backgroundColor: SOLID_WHITE/, 'footer is fixed at the bottom on white');
assert.match(editor, /musicFooterLabel: \{ color: SOLID_BLACK, fontSize: 14, fontFamily: fonts2026\.sansSemiBold, fontWeight: 'normal' \}/, 'footer labels use TikTok Sans SemiBold');
assert.match(editor, /musicListContent: \{ paddingBottom: 8 \}/, 'last row scrolls clear of the footer');

/* Every sheet text style binds to a bundled TikTok Sans face. */
const sheet = slice(editor, '{soundOpen ? (', '{textEditing && selectedText ?');
const sheetStyles = slice(editor, 'musicTabLabel:', 'volumeZero:');
const usedStyles = new Set();
for (const match of sheet.matchAll(/<Text[^>]*style=\{\s*(?:\[\s*)?styles\.(\w+)/g)) usedStyles.add(match[1]);
for (const match of sheet.matchAll(/<TextInput[\s\S]*?style=\{\s*styles\.(\w+)/g)) usedStyles.add(match[1]);
for (const name of ['musicTitle', 'musicMeta', 'musicRowError']) usedStyles.add(name);
assert.ok(usedStyles.size >= 8, 'audit finds the sheet text styles');
for (const name of usedStyles) {
  const definition = sheetStyles.match(new RegExp(`${name}: \\{[^}]*\\}`));
  assert.ok(definition, `${name} style exists`);
  assert.match(definition[0], /fontFamily: fonts2026\.(sansMedium|sansSemiBold|sansBold|mono)/, `${name} binds a bundled font face`);
}
assert.match(read('lib/i18n.tsx'), /soundPicker: \{[\s\S]*?hot: 'Hot',[\s\S]*?forYou: 'For You',[\s\S]*?favorites: 'Favorites',[\s\S]*?recent: 'Recent',/, 'sheet tab names are in the shared i18n table');

/* Editor controls hide while the sheet is open. */
assert.match(editor, /const storyFooterVisible = step === 'edit' && !drawing && !textEditing && !captionsOpen && !voiceOpen && !coverOpen && !soundOpen;/, 'dock and timeline hide while the sheet is open');
assert.match(editor, /\{!drawing && !textEditing && step === 'edit' && !soundOpen && panel !== 'stickers' \? \(/, 'top bar hides while the sheet is open');
assert.match(editor, /\{step === 'edit' && !drawing && !textEditing && !soundOpen \? \(/, 'side tools hide while the sheet is open');

/* Search, Favorites, Recent and Hot use live data; Hot ranks by real use count. */
assert.match(editor, /if \(searchOpen\) return fetchGlobalTracks\(query\);/, 'search fetches the typed query live');
assert.match(editor, /if \(!searchOpen && \(soundTab === 'favorites' \|\| soundTab === 'recent'\)\)/, 'search also runs from Favorites and Recent');
assert.match(editor, /if \(soundTab === 'favorites'\) return favoriteTracks;/, 'Favorites shows bookmarked tracks');
assert.match(editor, /if \(soundTab === 'recent'\) return recentTracks;/, 'Recent shows used tracks');
assert.match(editor, /if \(soundTab === 'hot'\) return \[\.\.\.soundRows\]\.sort\(\(left, right\) => \(right\.postsCount \?\? 0\) - \(left\.postsCount \?\? 0\)\);/, 'Hot sorts by post count');
assert.match(editor, /const musicLive = Boolean\(music\) && \(\n\s*\(soundOpen \? pickerPlaying :/, 'the chosen song plays in the editor and a picker row previews while the list is open');

/* Worker returns real post counts and falls back to the artist avatar for missing art. */
assert.match(worker, /async function withMusicPostCounts\(env, tracks\)/, 'Worker adds real post counts');
assert.match(worker, /SELECT audio_track_id, COUNT\(\*\) AS posts_count FROM posts[\s\S]*?WHERE deleted_at IS NULL AND audio_track_id IN/, 'post count comes from posts.audio_track_id');
assert.match(worker, /avatar\['480x480'\] \?\? avatar\['150x150'\] \?\? avatar\['1000x1000'\] \?\? null/, 'missing artwork falls back to the artist avatar');
assert.match(worker, /tracks: await withMusicPostCounts\(env, tracks\)/, 'trending and search include post counts');

const globalMusic = read('lib/globalMusic.ts');
assert.match(globalMusic, /postsCount\?: number;/, 'AudioTrack carries postsCount');
assert.match(globalMusic, /postsCount: Math\.max\(0, Math\.round\(Number\(track\.postsCount \?\? 0\) \|\| 0\)\),/, 'toAppTrack maps postsCount');
const musicStore = read('store/musicStore.ts');
assert.match(musicStore, /postsCount: Math\.max\(0, Math\.round\(Number\(track\.postsCount \?\? 0\) \|\| 0\)\),/, 'saved and recent tracks keep postsCount');

console.log('TikTok music sheet checks passed');

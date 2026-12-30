import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { getAuthenticatedMediaHeaders } from '@/lib/api';
import { aiCharacters, type AiManagedPost, type AiManagedPostDetail, type AiPostFilter, type AiPostFolder, type AiPostFolderCharacter } from '@/lib/aiCharactersApi';
import { localScheduleToIso } from '@/lib/aiSchedule';
import { API_BASE_URL } from '@/lib/config';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { confirm } from '@/utils/confirm';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('');
const FILTERS: { label: string; value: AiPostFilter }[] = [
  { label: 'All', value: 'all' }, { label: 'Photos', value: 'photos' },
  { label: 'Videos/Reels', value: 'videos' }, { label: 'Scheduled', value: 'scheduled' }, { label: 'Paused', value: 'paused' },
];
const errorMessage = (problem: unknown) => problem instanceof Error ? problem.message : 'Try again.';
const postCount = (count: number) => `${count} ${count === 1 ? 'post' : 'posts'}`;
const day = (date: string) => new Date(date).toLocaleDateString();

type Destination = { kind: 'folders' } | { kind: 'letter'; letter: string } |
  { kind: 'posts'; id: string; name?: string; letter?: string };
type Page = { folders: AiPostFolder[] } | { characters: AiPostFolderCharacter[] } |
  { posts: AiManagedPost[]; next: string | null; character: AiPostFolderCharacter | null };
type Row = { kind: 'folder'; key: string; folder?: AiPostFolder } |
  { kind: 'character'; key: string; character: AiPostFolderCharacter } |
  { kind: 'post'; key: string; post: AiManagedPost };

function usePrivateMedia(path: string | null) {
  const [result, setResult] = useState<{ path: string; uri?: string; headers?: Record<string, string>; failed?: boolean }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void (async () => {
      const headers = await getAuthenticatedMediaHeaders();
      if (controller.signal.aborted) return;
      const uri = API_BASE_URL + path;
      if (Platform.OS !== 'web') { setResult({ path, uri, headers }); return; }
      // Blob URLs allow authenticated images and clips in web media elements.
      // The Offscreen row cleanup cancels the HTTP request and releases the blob.
      const response = await fetch(uri, { headers, signal: controller.signal });
      if (!response.ok) throw new Error('Media unavailable');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setResult({ path, uri: objectUrl });
    })().catch(() => { if (!controller.signal.aborted) setResult({ path, failed: true }); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);
  return result?.path === path ? result : undefined;
}

function PrivateImage({ path, style, fallback }: { path: string | null; style: React.ComponentProps<typeof Image>['style']; fallback?: ReactNode }) {
  const source = usePrivateMedia(path);
  const [failed, setFailed] = useState<string | null>(null);
  if (!source?.uri || failed === path) return fallback ?? null;
  return <Image source={source} style={style} contentFit="cover" cachePolicy="disk"
    recyclingKey={path ?? undefined} onError={() => setFailed(path)} />;
}

function Player({ source }: { source: { uri: string; headers?: Record<string, string> } }) {
  const player = useVideoPlayer(source);
  return <VideoView player={player} nativeControls contentFit="contain" style={styles.preview} />;
}

function PostMedia({ post }: { post: AiManagedPostDetail }) {
  const theme = useTheme();
  const [slide, setSlide] = useState(0);
  const [play, setPlay] = useState(false);
  const isVideo = post.media_type === 'video';
  const path = post.media_paths[slide] ?? null;
  const video = usePrivateMedia(isVideo && play ? path : null);
  if (!path) return null;
  if (isVideo) {
    return play
      ? video?.uri ? <Player source={{ uri: video.uri, headers: video.headers }} />
        : video?.failed ? <Text style={{ color: theme.danger }}>Video unavailable.</Text> : <ActivityIndicator color={theme.ai} />
      : <Pressable accessibilityRole="button" style={styles.control} onPress={() => setPlay(true)}>
          <Text style={{ color: theme.ai }}>Load video</Text>
        </Pressable>;
  }
  return <>
    <View style={[styles.preview, { backgroundColor: theme.surface }]}>
      <PrivateImage key={path} path={path} style={StyleSheet.absoluteFill} />
    </View>
    {post.media_paths.length > 1 ? <View style={styles.row}>
      <Pressable accessibilityRole="button" disabled={!slide} onPress={() => setSlide(slide - 1)} style={styles.control}>
        <Text style={{ color: slide ? theme.ai : theme.textMuted }}>Previous</Text>
      </Pressable>
      <Text style={{ color: theme.text }}>{slide + 1} / {post.media_paths.length}</Text>
      <Pressable accessibilityRole="button" disabled={slide + 1 >= post.media_paths.length} onPress={() => setSlide(slide + 1)} style={styles.control}>
        <Text style={{ color: slide + 1 < post.media_paths.length ? theme.ai : theme.textMuted }}>Next</Text>
      </Pressable>
    </View> : null}
  </>;
}

export function AiCharacterPostBrowser({ visible, revision, jump, uploadPanel, onLeave, onCompose, onReplies }: {
  visible: boolean; uploadPanel: ReactNode; revision: number; jump: { id: string } | null; onLeave: () => void;
  onCompose: (id: string, schedule: boolean) => void; onReplies: (post: AiManagedPostDetail) => void;
}) {
  const theme = useTheme();
  const { gutter, contentMax, safeBottom, headerTop } = useLayout();
  const [destination, setDestination] = useState<Destination>({ kind: 'folders' });
  const [filter, setFilter] = useState<AiPostFilter>('all');
  const [query, setQuery] = useState('');
  const [settledQuery, setSettledQuery] = useState('');
  const [display, setDisplay] = useState<{ key: string; page: Page }>();
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [detail, setDetail] = useState<AiManagedPostDetail | null>(null);
  const [opening, setOpening] = useState(false);
  const [action, setAction] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [editing, setEditing] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const cache = useRef(new Map<string, Page>());
  const offsets = useRef(new Map<string, number>());
  const seenRevision = useRef(revision);
  const seenJump = useRef<typeof jump>(null);
  const [onScreen, setOnScreen] = useState<Set<string>>(new Set());
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 10 }).current;
  const updateVisible = useRef(({ viewableItems }: { viewableItems: { key: string }[] }) => {
    setOnScreen(new Set(viewableItems.map((item) => item.key)));
  }).current;
  const list = useRef<FlatList<Row>>(null);
  const request = useRef(0);
  const pagination = useRef<string | null>(null);
  const search = destination.kind !== 'posts' ? settledQuery : '';
  const postId = destination.kind === 'posts' ? destination.id : '';
  const letter = destination.kind === 'letter' ? destination.letter : '';
  const key = search ? `search:${search}` : destination.kind === 'posts' ? `posts:${postId}:${filter}` : letter || 'folders';
  const page = display?.key === key ? display.page : cache.current.get(key);
  const selected = page && 'posts' in page ? page.character : null;
  const currentLetter = selected?.letter ?? (destination.kind === 'posts' ? destination.letter : letter);
  const restore = useRef<{ key: string; offset: number } | null>(null);
  const viewport = useRef(0);
  const contentHeight = useRef(0);

  function navigate(next: Destination) {
    setRename(null);
    setQuery('');
    setSettledQuery('');
    setFilter('all');
    setDestination(next);
  }
  function refresh() {
    cache.current.clear();
    restore.current = null;
    offsets.current.delete(key);
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setReload((value) => value + 1);
  }
  useEffect(() => {
    const timeout = setTimeout(() => setSettledQuery(query.trim()), 220);
    return () => clearTimeout(timeout);
  }, [query]);
  useEffect(() => {
    if (!jump || seenJump.current === jump) return;
    seenJump.current = jump;
    navigate({ kind: 'posts', id: jump.id });
  }, [jump]);

  useEffect(() => {
    if (!visible) return;
    const invalidated = seenRevision.current !== revision;
    seenRevision.current = revision;
    if (invalidated) cache.current.clear();
    const version = ++request.current;
    const saved = cache.current.get(key);
    setError('');
    setLoading(!saved);
    setLoadingMore(false);
    pagination.current = null;
    if (saved) {
      setDisplay({ key, page: saved });
      return;
    }
    const result = key === 'folders' ? aiCharacters.postFolders() :
      search ? aiCharacters.postFolderCharacters({ q: search }) :
      letter ? aiCharacters.postFolderCharacters({ letter }) : aiCharacters.managedPosts(postId, filter);
    void result.then((value) => {
      if (request.current !== version) return;
      if (!search) cache.current.set(key, value);
      setDisplay({ key, page: value });
    }).catch((problem) => {
      if (request.current === version) setError(errorMessage(problem));
    }).finally(() => {
      if (request.current === version) setLoading(false);
    });
    return () => { request.current += 1; };
  }, [visible, key, filter, letter, postId, search, reload, revision]);

  function back() {
    if (destination.kind === 'posts') navigate(currentLetter ? { kind: 'letter', letter: currentLetter } : { kind: 'folders' });
    else if (destination.kind === 'letter' || query) navigate({ kind: 'folders' });
    else onLeave();
  }
  useEffect(() => {
    if (!visible || (destination.kind === 'folders' && !query)) return;
    const handler = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => handler.remove();
  });
  useLayoutEffect(() => {
    const offset = offsets.current.get(key) ?? 0;
    restore.current = offset && cache.current.has(key) ? { key, offset } : null;
    contentHeight.current = 0;
  }, [key, visible]);

  function restorePosition() {
    const pending = restore.current;
    if (pending?.key !== key || !viewport.current || !contentHeight.current) return;
    // A virtualized list initially measures only its first window. Advance to
    // the end of each measured window until the cached offset is reachable.
    const target = Math.min(pending.offset, Math.max(0, contentHeight.current - viewport.current));
    if (!target) return;
    requestAnimationFrame(() => {
      if (restore.current !== pending) return;
      if (target >= pending.offset) restore.current = null;
      list.current?.scrollToOffset({ offset: target, animated: false });
    });
  }

  function more() {
    if (!visible || loading || error || !page || !('posts' in page) || !page.next || pagination.current) return;
    const version = request.current;
    const cursor = page.next;
    pagination.current = cursor;
    setLoadingMore(true);
    void aiCharacters.managedPosts(postId, filter, cursor).then((next) => {
      if (request.current !== version) return;
      const ids = new Set(page.posts.map((post) => post.id));
      const combined = { ...next, posts: [...page.posts, ...next.posts.filter((post) => !ids.has(post.id))] };
      cache.current.set(key, combined);
      setDisplay({ key, page: combined });
    }).catch((problem) => {
      if (request.current === version) setError(errorMessage(problem));
    }).finally(() => {
      if (request.current === version) { pagination.current = null; setLoadingMore(false); }
    });
  }

  function inspect(post: AiManagedPost) {
    if (opening) return;
    setOpening(true);
    setError('');
    void aiCharacters.managedPost(post.id, Boolean(post.scheduled_at)).then(({ post: item }) => {
      setEditing(false);
      setDetailError('');
      setDetail(item);
    }).catch((problem) => setError(errorMessage(problem))).finally(() => setOpening(false));
  }
  function run(operation: () => Promise<void>) {
    if (action) return;
    setAction(true);
    setDetailError('');
    void operation().catch((problem) => setDetailError(errorMessage(problem))).finally(() => setAction(false));
  }
  function mutation() {
    refresh();
  }
  function startEdit(post: AiManagedPostDetail) {
    setCaption(post.body);
    if (post.scheduled_at) {
      const when = new Date(post.scheduled_at);
      const pad = (n: number) => String(n).padStart(2, '0');
      setDate(`${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`);
      setTime(`${pad(when.getHours())}:${pad(when.getMinutes())}`);
    }
    setEditing(true);
  }

  const rowStyle = [styles.card, { backgroundColor: theme.surface, borderColor: theme.border }];
  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.border }];
  function control(label: string, invoke: () => void, chosen = false, disabled = false) {
    return <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled} onPress={invoke} style={[styles.control, { backgroundColor: chosen ? theme.aiSurface : theme.background, borderColor: theme.border }]}>
      <Text style={{ color: disabled ? theme.textMuted : chosen ? theme.ai : theme.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>;
  }
  const dim = { color: theme.textMuted };
  const heading = [styles.heading, { color: theme.text }];
  const rows = useMemo<Row[]>(() => page && 'posts' in page
    ? page.posts.map((post) => ({ kind: 'post', key: post.id, post }))
    : page && 'characters' in page
      ? page.characters.map((character) => ({ kind: 'character', key: character.id, character }))
      : key === 'folders' && page && 'folders' in page
        ? LETTERS.map((item) => ({ kind: 'folder', key: item, folder: page.folders.find((folder) => folder.letter === item) }))
        : [], [key, page]);
  const columns = key === 'folders' ? 3 : 1;
  const header = <View style={styles.stack}>
    {uploadPanel}
    {destination.kind !== 'posts' ? <>
      <Text style={heading}>{destination.kind === 'letter' ? `${letter} folder` : 'Content library'}</Text>
      <Text style={dim}>{destination.kind === 'letter'
        ? 'Choose a character to browse their photos, videos and scheduled posts.'
        : 'Browse content by character, or search for a profile by name or username.'}</Text>
      {key === 'folders' ? control('All posts', () => navigate({ kind: 'posts', id: '' })) : null}
    </> : null}
    {destination.kind === 'posts' ? <>
      <Text style={heading}>{selected?.name ?? destination.name ?? (postId ? 'Character posts' : 'All posts')}</Text>
      {selected ? <Text style={dim}>@{selected.handle} · {postCount(selected.post_count)} · {selected.active ? 'Active' : 'Paused'}</Text> : null}
      {selected ? <View style={styles.row}>
        {selected.active ? control('Schedule a post', () => onCompose(selected.id, true)) : null}
        {rename === null ? control('Rename character', () => setRename(selected.name), false, action) : null}
        {control(selected.active ? 'Pause character' : 'Resume character', () => run(async () => {
          await aiCharacters.setActive(selected.id, !selected.active);
          mutation();
        }), false, action)}
      </View> : null}
      {selected && rename !== null ? <View style={styles.stack}>
        <TextInput accessibilityLabel="Character display name" style={inputStyle} value={rename} onChangeText={setRename} maxLength={60} editable={!action} />
        <View style={styles.row}>
          {control('Save name', () => run(async () => {
            await aiCharacters.rename(selected.id, rename.trim());
            setRename(null);
            mutation();
          }), false, action || !rename.trim())}
          {control('Cancel rename', () => setRename(null), false, action)}
        </View>
      </View> : null}
      <View style={styles.row}>{FILTERS.map((item) => control(item.label, () => setFilter(item.value), filter === item.value))}</View>
    </> : null}
    {opening ? <ActivityIndicator accessibilityLabel="Opening post" color={theme.ai} /> : null}
    {detailError && !detail ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>{detailError}</Text> : null}
  </View>;

  if (!visible) return null;
  return <View style={styles.grow}>
    <View style={[styles.row, styles.breadcrumb, { paddingHorizontal: gutter, maxWidth: contentMax }]}>
      {control('Posts', () => navigate({ kind: 'folders' }))}
      {currentLetter ? <><Text style={dim}>›</Text>{control(currentLetter, () => navigate({ kind: 'letter', letter: currentLetter }))}</> : null}
      {destination.kind === 'posts' ? <Text numberOfLines={1} style={[styles.crumb, { color: theme.text }]}>{selected?.name ?? destination.name ?? (postId ? 'Character' : 'All posts')}</Text> : null}
      {control('Back', back)}
      {control('Refresh', refresh)}
    </View>
    {destination.kind !== 'posts' ? <View style={[styles.search, { maxWidth: contentMax, paddingHorizontal: gutter }]}>
      <TextInput value={query} onChangeText={setQuery} maxLength={100} placeholder="Search character name or username"
        placeholderTextColor={theme.textMuted} accessibilityLabel="Search characters" style={inputStyle} />
    </View> : null}
    <FlatList
      key={key}
      ref={list}
      data={rows}
      numColumns={columns}
      keyExtractor={(row) => row.key}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={updateVisible}
      extraData={onScreen}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={columns === 3 ? 15 : 8}
      maxToRenderPerBatch={8}
      windowSize={3}
      contentContainerStyle={{ width: '100%', alignSelf: 'center', maxWidth: contentMax, padding: gutter, paddingBottom: safeBottom + gutter }}
      ListHeaderComponent={header}
      ItemSeparatorComponent={RowGap}
      onScroll={(event) => { if (!restore.current) offsets.current.set(key, event.nativeEvent.contentOffset.y); }}
      onLayout={(event) => { viewport.current = event.nativeEvent.layout.height; restorePosition(); }}
      onContentSizeChange={(_, height) => { contentHeight.current = height; restorePosition(); }}
      scrollEventThrottle={32}
      onEndReached={more}
      onEndReachedThreshold={0.6}
      ListEmptyComponent={loading ? <ActivityIndicator accessibilityLabel="Loading posts" color={theme.ai} />
        : error ? null : <Text style={dim}>{search ? 'No characters match your search.' : 'Nothing here yet.'}</Text>}
      ListFooterComponent={error ? <View style={styles.stack}>
        <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text>
        {control('Retry', refresh)}
      </View> : loadingMore ? <ActivityIndicator accessibilityLabel="Loading more posts" color={theme.ai} />
        : page && 'posts' in page && page.next ? control('Load more posts', more) : null}
      renderItem={({ item }) => {
        if (item.kind === 'folder') {
          const count = item.folder?.character_count ?? 0;
          return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !count }} disabled={!count}
            accessibilityLabel={`${item.key} folder, ${count} characters, ${postCount(item.folder?.post_count ?? 0)}`}
            onPress={() => navigate({ kind: 'letter', letter: item.key })} style={[rowStyle, styles.folder, !count && styles.dimmed]}>
            <Text style={[styles.letter, { color: count ? theme.ai : theme.textMuted }]}>{item.key}</Text>
            <Text style={dim}>{count} {count === 1 ? 'character' : 'characters'}</Text>
            <Text style={dim}>{postCount(item.folder?.post_count ?? 0)}</Text>
          </Pressable>;
        }
        if (item.kind === 'character') {
          const character = item.character;
          return <Pressable accessibilityRole="button" onPress={() => navigate({ kind: 'posts', id: character.id, name: character.name, letter: character.letter })} style={[rowStyle, styles.row]}>
            <View style={[styles.avatar, { backgroundColor: theme.aiSurface }]}>
              <PrivateImage path={onScreen.has(item.key) ? character.avatar_url ?? null : null} style={StyleSheet.absoluteFill}
                fallback={<Text style={{ color: theme.ai, fontWeight: '700' }}>{character.name.trim().charAt(0).toUpperCase()}</Text>} />
            </View>
            <View style={styles.grow}>
              <Text style={heading}>{character.name}</Text>
              <Text style={dim}>@{character.handle} · {postCount(character.post_count)}</Text>
              <Text style={dim}>{character.last_post_at ? `Last post: ${day(character.last_post_at)}` : 'No posts yet'}</Text>
            </View>
            <Text style={{ color: character.active ? theme.ai : theme.textMuted }}>{character.active ? 'Active' : 'Paused'}</Text>
          </Pressable>;
        }
        const { post } = item;
        const seconds = post.duration_ms ? Math.max(1, Math.round(post.duration_ms / 1000)) : null;
        return <Pressable accessibilityRole="button" onPress={() => inspect(post)} style={[rowStyle, styles.row]}>
          <View style={[styles.thumb, { backgroundColor: theme.aiSurface }]}>
            <PrivateImage path={onScreen.has(item.key) ? post.thumbnail_path : null} style={StyleSheet.absoluteFill}
              fallback={<Text style={dim}>{post.media_type === 'video' ? 'Video' : 'Post'}</Text>} />
            {seconds ? <Text style={[styles.duration, { color: theme.text, backgroundColor: theme.surface }]}>
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </Text> : null}
          </View>
          <View style={styles.grow}>
            <Text numberOfLines={1} style={heading}>{post.author_name}</Text>
            <Text numberOfLines={2} style={{ color: theme.text }}>{post.body || 'No caption'}</Text>
            <Text style={dim}>{post.scheduled_at ? `Scheduled · ${new Date(post.scheduled_at).toLocaleString()}` : day(post.created_at)}{post.character_active ? '' : ' · Paused'}</Text>
          </View>
          <Text style={{ color: theme.ai }}>View</Text>
        </Pressable>;
      }}
    />
    {detail ? <Modal visible animationType="slide" onRequestClose={() => !action && setDetail(null)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.stack, styles.modalContent, { backgroundColor: theme.background, padding: gutter, paddingTop: gutter + headerTop, paddingBottom: safeBottom + gutter }]}>
        {control('Close', () => setDetail(null), false, action)}
        <Text style={heading}>{detail.author_name}</Text>
        {detailError ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>{detailError}</Text> : null}
        {editing ? <>
          <TextInput style={[inputStyle, styles.caption]} multiline accessibilityLabel="Caption" value={caption} onChangeText={setCaption} editable={!action} />
          {detail.scheduled_at ? <>
            <TextInput style={inputStyle} accessibilityLabel="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} editable={!action} />
            <TextInput style={inputStyle} accessibilityLabel="Time (HH:MM)" value={time} onChangeText={setTime} editable={!action} />
          </> : null}
          {control('Save changes', () => run(async () => {
            const when = detail.scheduled_at ? localScheduleToIso(date, time) : null;
            if (detail.scheduled_at && !when) throw new Error('Enter a future date and time.');
            await aiCharacters.editManagedPost(detail.id, caption, when ?? undefined);
            setDetail({ ...detail, body: caption, scheduled_at: when });
            setEditing(false);
            mutation();
          }), false, action)}
          {control('Cancel edit', () => setEditing(false), false, action)}
        </> : <>
          <PostMedia key={detail.id} post={detail} />
          <Text style={{ color: theme.text }}>{detail.body || 'No caption'}</Text>
          {!postId ? control('View character posts', () => {
            setDetail(null);
            navigate({ kind: 'posts', id: detail.character_id, name: detail.author_name });
          }) : null}
          {control(detail.scheduled_at ? 'Edit caption or schedule' : 'Edit caption', () => startEdit(detail), false, action)}
          {detail.character_active && !detail.scheduled_at ? control('View replies or write a reply', () => { setDetail(null); onReplies(detail); }) : null}
          {control(detail.scheduled_at ? 'Cancel scheduled post' : 'Delete post', () => run(async () => {
            if (!await confirm({ title: detail.scheduled_at ? 'Cancel scheduled post?' : 'Delete this post and its replies?',
              message: 'This cannot be undone.', confirmLabel: detail.scheduled_at ? 'Cancel post' : 'Delete', destructive: true })) return;
            if (detail.scheduled_at) await aiCharacters.cancelScheduled(detail.id);
            else await aiCharacters.removePost(detail.id);
            setDetail(null);
            mutation();
          }), false, action)}
        </>}
      </ScrollView>
    </Modal> : null}
  </View>;
}

function RowGap() { return <View style={styles.gap} />; }

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  stack: { gap: 10, paddingBottom: 12 },
  modalContent: { flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  breadcrumb: { alignSelf: 'center', width: '100%' },
  search: { alignSelf: 'center', width: '100%', marginTop: 8 },
  crumb: { flexShrink: 1, fontWeight: '700' },
  heading: { fontWeight: '700', fontSize: 16 },
  card: { borderWidth: 1, borderRadius: 18, minHeight: 88, padding: 12 },
  control: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 9, minHeight: 48, paddingHorizontal: 10, justifyContent: 'center' },
  folder: { flex: 1, marginHorizontal: 3, minWidth: 0, minHeight: 104, alignItems: 'center', justifyContent: 'center', gap: 3 },
  dimmed: { opacity: 0.55 },
  letter: { fontSize: 27, fontWeight: '800' },
  input: { padding: 10, minHeight: 48, borderWidth: 1, borderRadius: 9 },
  caption: { minHeight: 96, textAlignVertical: 'top' },
  gap: { height: 8 },
  avatar: { width: 48, aspectRatio: 1, borderRadius: 24, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 64, aspectRatio: 1, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  duration: { position: 'absolute', right: 2, bottom: 2, paddingHorizontal: 3, fontSize: 11 },
  preview: { width: '100%', aspectRatio: 1 },
});

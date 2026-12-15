/**
 * A character profile — /character/:handle
 *
 * It uses the same layout as a normal profile: top bar, avatar with counters,
 * name, bio, action buttons and the Posts / Videos / Tagged tabs. Photos open
 * the AI comments sheet; videos play in a full-screen player.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { aiCharacters, type AiCharacter, type AiCharacterEntry } from '@/lib/aiCharactersApi';
import { AiCharacterComments, AiCharacterVideo } from '@/components/feed/AiCharacterPostCard';
import { ProfileTabs, type ProfileTabKey } from '@/components/ProfileTabs';
import { ProfileGrid, type GridItem } from '@/components/ProfileGrid';
import { goBack } from '@/utils/navigation';

function photosOf(post: AiCharacterEntry): string[] {
  if (post.media_urls?.length) return post.media_urls;
  return post.media_url ? [post.media_url] : [];
}

function isVideoPost(post: AiCharacterEntry): boolean {
  return post.media_type === 'video';
}

/** Full-screen player for one AI video post. */
function CharacterVideoViewer({
  post,
  uri,
  name,
  onClose,
  onComments,
}: {
  post: AiCharacterEntry;
  uri: string;
  name: string;
  onClose: () => void;
  onComments: () => void;
}) {
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={styles.videoBackdrop}>
        <AiCharacterVideo uri={uri} style={styles.videoPlayer} />
        <Pressable onPress={onClose} style={[styles.videoClose, { top: 44 }]} accessibilityRole="button" accessibilityLabel="Close video">
          <Ionicons name="close" size={26} color="#FFFFFF" />
        </Pressable>
        <View style={styles.videoFooter}>
          <Text style={styles.videoAuthor} numberOfLines={1}>{name}</Text>
          {post.body ? <Text style={styles.videoCaption} numberOfLines={2}>{post.body}</Text> : null}
          <Pressable onPress={onComments} style={styles.videoComments} accessibilityRole="button">
            <Ionicons name="chatbubble-outline" size={18} color="#FFFFFF" />
            <Text style={styles.videoCommentsText}>
              {post.reply_count ?? post.replies?.length ?? 0} comments
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export default function CharacterProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { gutter, contentMax, safeBottom } = useLayout();
  const params = useLocalSearchParams<{ handle?: string }>();
  const handle = typeof params.handle === 'string' ? params.handle : '';
  const [character, setCharacter] = useState<AiCharacter | null>(null);
  const [directory, setDirectory] = useState<AiCharacter[]>([]);
  const [posts, setPosts] = useState<AiCharacterEntry[]>([]);
  const [openComments, setOpenComments] = useState<AiCharacterEntry | null>(null);
  const [openVideo, setOpenVideo] = useState<AiCharacterEntry | null>(null);
  const [following, setFollowing] = useState(false);
  const [listOpen, setListOpen] = useState<'followers' | 'following' | null>(null);
  const [tab, setTab] = useState<ProfileTabKey>('posts');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [result, all] = await Promise.all([
        aiCharacters.profile(handle),
        aiCharacters.list().catch(() => ({ characters: [] as AiCharacter[] })),
      ]);
      setCharacter(result.character);
      setPosts(result.posts);
      setDirectory(all.characters ?? []);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not load this profile.');
    } finally {
      setBusy(false);
    }
  }, [handle]);

  useEffect(() => {
    void load();
  }, [load]);

  const name = character?.name ?? (handle ? `@${handle}` : 'Profile');
  const photoPosts = useMemo(() => posts.filter((post) => !isVideoPost(post)), [posts]);
  const videoPosts = useMemo(() => posts.filter((post) => isVideoPost(post)), [posts]);
  const others = useMemo(
    () => directory.filter((item) => item.id !== character?.id),
    [directory, character?.id]
  );

  const items: GridItem[] = useMemo(() => {
    if (tab === 'reels') {
      return videoPosts.flatMap((post) =>
        photosOf(post).slice(0, 1).map((uri) => ({
          key: `video-${post.id}`,
          id: post.id,
          type: 'reel' as const,
          image: uri,
          username: handle,
          createdAt: post.created_at,
        }))
      );
    }
    if (tab === 'tagged') return [];
    return photoPosts.flatMap((post) =>
      photosOf(post).map((uri, index) => ({
        key: `${post.id}-${index}`,
        id: post.id,
        type: 'post' as const,
        image: uri,
        carousel: photosOf(post).length > 1,
      }))
    );
  }, [handle, photoPosts, tab, videoPosts]);

  const openItem = (item: GridItem) => {
    const post = posts.find((entry) => entry.id === item.id);
    if (!post) return;
    if (isVideoPost(post)) setOpenVideo(post);
    else setOpenComments(post);
  };

  const emptyText =
    tab === 'reels'
      ? 'No videos yet.'
      : tab === 'tagged'
        ? 'No tagged posts yet.'
        : 'No posts yet.';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { width: '100%', maxWidth: contentMax, alignSelf: 'center', paddingBottom: safeBottom + 16 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Top bar, same as a normal profile. */}
        <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
          <Pressable onPress={() => goBack('/home')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={26} color={theme.text} />
          </Pressable>
          <Text numberOfLines={1} style={[styles.pageName, { color: theme.text }]}>
            {handle || 'Profile'}
          </Text>
          <View style={styles.iconButton} />
        </View>

        {/* Avatar and counters. */}
        <View style={[styles.identityRow, { paddingHorizontal: gutter }]}>
          {character?.avatar_url ? (
            <Image source={{ uri: character.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.letterAvatar, { backgroundColor: theme.skeleton }]}>
              <Text style={{ color: theme.text, fontSize: 34, fontWeight: '700' }}>
                {(character?.name ?? handle ?? 'E').slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.statsRow}>
            <Pressable onPress={() => setTab('posts')} style={styles.stat} accessibilityRole="button" accessibilityLabel={`${posts.length} posts`}>
              <Text style={[styles.statValue, { color: theme.text }]}>{posts.length}</Text>
              <Text style={[styles.statLabel, { color: theme.text }]}>Posts</Text>
            </Pressable>
            <Pressable onPress={() => setListOpen('followers')} style={styles.stat} accessibilityRole="button" accessibilityLabel={`${others.length} followers`}>
              <Text style={[styles.statValue, { color: theme.text }]}>{others.length}</Text>
              <Text style={[styles.statLabel, { color: theme.text }]}>Followers</Text>
            </Pressable>
            <Pressable onPress={() => setListOpen('following')} style={styles.stat} accessibilityRole="button" accessibilityLabel={`${others.length} following`}>
              <Text style={[styles.statValue, { color: theme.text }]}>{others.length}</Text>
              <Text style={[styles.statLabel, { color: theme.text }]}>Following</Text>
            </Pressable>
          </View>
        </View>

        <View style={{ paddingHorizontal: gutter }}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>{name}</Text>
          {handle ? <Text style={[styles.handle, { color: theme.textMuted }]}>@{handle.replace(/^@/, '')}</Text> : null}
          {character?.bio ? <Text style={[styles.bio, { color: theme.text }]}>{character.bio}</Text> : null}

          {/* Same action row as a normal profile. */}
          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => setFollowing((value) => !value)}
              style={[
                styles.actionButton,
                following
                  ? { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }
                  : { backgroundColor: theme.accent },
              ]}
              accessibilityRole="button"
              accessibilityLabel={following ? 'Following' : `Follow ${name}`}>
              <Text style={[styles.actionText, { color: following ? theme.text : theme.onAccent }]}>
                {following ? 'Following' : 'Follow'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push(`/direct/${encodeURIComponent(handle)}` as never)}
              style={[styles.actionButton, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }]}
              accessibilityRole="button"
              accessibilityLabel={`Message ${name}`}>
              <Text style={[styles.actionText, { color: theme.text }]}>Message</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.tabsWrap}>
          <ProfileTabs active={tab} onChange={setTab} />
        </View>

        {busy ? <ActivityIndicator style={{ marginVertical: 28 }} color={theme.textMuted} /> : null}
        {error ? (
          <View style={styles.errorWrap}>
            <Text style={{ color: theme.textMuted }}>{error}</Text>
            <Pressable onPress={() => void load()} style={[styles.retry, { borderColor: theme.border }]} accessibilityRole="button">
              <Text style={{ color: theme.text, fontWeight: '600' }}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {!busy && !error ? (
          <ProfileGrid
            items={items}
            emptyText={emptyText}
            emptyIcon={tab === 'reels' ? 'videocam-outline' : tab === 'tagged' ? 'pricetag-outline' : 'images-outline'}
            onPressPost={(id) => {
              const item = items.find((entry) => entry.id === id);
              if (item) openItem(item);
            }}
            onPressReel={(id) => {
              const post = posts.find((entry) => entry.id === id);
              if (post) setOpenVideo(post);
            }}
          />
        ) : null}
      </ScrollView>

      {openComments ? (
        <AiCharacterComments
          visible
          onClose={() => setOpenComments(null)}
          post={openComments}
          author={character ?? undefined}
        />
      ) : null}

      {openVideo ? (
        <CharacterVideoViewer
          post={openVideo}
          uri={photosOf(openVideo)[0] ?? ''}
          name={name}
          onClose={() => setOpenVideo(null)}
          onComments={() => {
            const post = openVideo;
            setOpenVideo(null);
            setOpenComments(post);
          }}
        />
      ) : null}

      {/* Followers / Following: the other character accounts. */}
      <Modal visible={listOpen !== null} transparent animationType="slide" onRequestClose={() => setListOpen(null)}>
        <View style={styles.listBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setListOpen(null)} accessibilityLabel="Close list" />
          <View style={[styles.listSheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={[styles.listHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.listTitle, { color: theme.text }]}>
                {listOpen === 'followers' ? 'Followers' : 'Following'}
              </Text>
              <Pressable onPress={() => setListOpen(null)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.listBody}>
              {others.length ? others.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    setListOpen(null);
                    router.push(`/character/${encodeURIComponent(item.handle)}` as never);
                  }}
                  style={styles.listRow}
                  accessibilityRole="button">
                  {item.avatar_url ? (
                    <Image source={{ uri: item.avatar_url }} style={styles.listAvatar} />
                  ) : (
                    <View style={[styles.listAvatar, styles.letterAvatar, { backgroundColor: theme.skeleton }]}>
                      <Text style={{ color: theme.text, fontWeight: '700' }}>{item.name.slice(0, 1).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.listName, { color: theme.text }]} numberOfLines={1}>{item.name}</Text>
                    <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>@{item.handle}</Text>
                  </View>
                </Pressable>
              )) : (
                <Text style={{ color: theme.textMuted }}>No accounts yet.</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1 },
  topBar: { minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pageName: { flex: 1, fontSize: 20, fontWeight: '700', marginLeft: 4 },
  identityRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 16 },
  avatar: { width: 88, height: 88, borderRadius: 44 },
  letterAvatar: { alignItems: 'center', justifyContent: 'center' },
  statsRow: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4 },
  statValue: { fontSize: 17, fontWeight: '700' },
  statLabel: { fontSize: 13, marginTop: 1 },
  name: { fontSize: 14, fontWeight: '700', marginTop: 12 },
  handle: { fontSize: 13, marginTop: 1 },
  bio: { fontSize: 14, lineHeight: 19, marginTop: 3 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  actionButton: { flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  actionText: { fontSize: 15, fontWeight: '600' },
  tabsWrap: { marginTop: 12 },
  errorWrap: { alignItems: 'center', gap: 10, paddingVertical: 18 },
  retry: { minHeight: 44, paddingHorizontal: 16, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  videoBackdrop: { flex: 1, backgroundColor: '#000000' },
  videoPlayer: { ...StyleSheet.absoluteFillObject },
  videoClose: { position: 'absolute', right: 12, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 22 },
  videoFooter: { position: 'absolute', left: 14, right: 14, bottom: 32, gap: 6 },
  videoAuthor: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  videoCaption: { color: '#FFFFFF', fontSize: 14, lineHeight: 19 },
  videoComments: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
  videoCommentsText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  listBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  listSheet: { maxHeight: '70%', borderTopLeftRadius: 18, borderTopRightRadius: 18, borderTopWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  listHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  listTitle: { fontSize: 16, fontWeight: '700' },
  listBody: { padding: 16, gap: 12, paddingBottom: 32 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  listAvatar: { width: 40, height: 40, borderRadius: 20 },
  listName: { fontSize: 14, fontWeight: '600' },
});

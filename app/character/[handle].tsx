/**
 * A character profile — /character/:handle
 *
 * It uses the same shape as a normal profile: back row, avatar, name, handle,
 * bio, post count and the photo grid. A photo tap opens its comments.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { aiCharacters, type AiCharacter, type AiCharacterEntry } from '@/lib/aiCharactersApi';
import { AiCharacterComments } from '@/components/feed/AiCharacterPostCard';
import { goBack } from '@/utils/navigation';

function photosOf(post: AiCharacterEntry): string[] {
  if (post.media_urls?.length) return post.media_urls;
  return post.media_url ? [post.media_url] : [];
}

export default function CharacterProfileScreen() {
  const theme = useTheme();
  const { gutter, contentMax, safeBottom } = useLayout();
  const params = useLocalSearchParams<{ handle?: string }>();
  const handle = typeof params.handle === 'string' ? params.handle : '';
  const [character, setCharacter] = useState<AiCharacter | null>(null);
  const [posts, setPosts] = useState<AiCharacterEntry[]>([]);
  const [open, setOpen] = useState<AiCharacterEntry | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await aiCharacters.profile(handle);
      setCharacter(result.character);
      setPosts(result.posts);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not load this profile.');
    } finally {
      setBusy(false);
    }
  }, [handle]);

  useEffect(() => {
    void load();
  }, [load]);

  const tiles = useMemo(
    () => posts.flatMap((post) => photosOf(post).map((uri, index) => ({ key: `${post.id}-${index}`, uri, post }))),
    [posts]
  );

  const name = character?.name ?? (handle ? `@${handle}` : 'Profile');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.nav, { borderBottomColor: theme.border, paddingHorizontal: gutter }]}>
        <Pressable onPress={() => goBack('/home')} style={styles.navButton} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text numberOfLines={1} style={[styles.navTitle, { color: theme.text }]}>
          {handle ? `@${handle}` : 'Profile'}
        </Text>
        <View style={styles.navButton} />
      </View>

      <FlatList
        data={tiles}
        keyExtractor={(item) => item.key}
        numColumns={3}
        columnWrapperStyle={styles.row}
        contentContainerStyle={[
          styles.content,
          { width: '100%', maxWidth: contentMax, alignSelf: 'center', paddingBottom: safeBottom + 16 },
        ]}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: gutter }}>
            <View style={styles.top}>
              {character?.avatar_url ? (
                <Image source={{ uri: character.avatar_url }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.letterAvatar, { backgroundColor: theme.skeleton }]}>
                  <Text style={{ color: theme.text, fontSize: 34, fontWeight: '700' }}>
                    {(character?.name ?? handle ?? 'E').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>
                {name}
              </Text>
              {handle ? <Text style={[styles.handle, { color: theme.textMuted }]}>@{handle}</Text> : null}
              {character?.bio ? (
                <Text style={[styles.bio, { color: theme.text }]}>{character.bio}</Text>
              ) : null}
              <Text style={[styles.count, { color: theme.textMuted }]}>
                {posts.length} {posts.length === 1 ? 'post' : 'posts'}
              </Text>
              <View style={[styles.tabs, { borderTopColor: theme.border }]}>
                <Ionicons name="grid-outline" size={20} color={theme.text} />
              </View>
            </View>
            {busy ? <ActivityIndicator style={{ marginVertical: 28 }} color={theme.textMuted} /> : null}
            {error ? (
              <View style={styles.errorWrap}>
                <Text style={{ color: theme.textMuted }}>{error}</Text>
                <Pressable
                  onPress={() => void load()}
                  style={[styles.retry, { borderColor: theme.border }]}
                  accessibilityRole="button">
                  <Text style={{ color: theme.text, fontWeight: '600' }}>Try again</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          busy ? null : <Text style={[styles.empty, { color: theme.textMuted }]}>No posts yet.</Text>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setOpen(item.post)}
            style={styles.tile}
            accessibilityRole="button"
            accessibilityLabel="Open the comments">
            <Image source={{ uri: item.uri }} style={{ width: '100%', height: '100%' }} />
          </Pressable>
        )}
      />

      {open ? (
        <AiCharacterComments
          visible
          onClose={() => setOpen(null)}
          post={open}
          author={character ?? undefined}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  nav: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  navTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  content: { flexGrow: 1 },
  top: { alignItems: 'center', paddingTop: 18, gap: 6 },
  avatar: { width: 88, height: 88, borderRadius: 44 },
  letterAvatar: { alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  handle: { fontSize: 13 },
  bio: { fontSize: 14, lineHeight: 19, textAlign: 'center', paddingHorizontal: 12 },
  count: { fontSize: 13, fontWeight: '600', marginTop: 6 },
  tabs: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, alignSelf: 'stretch', alignItems: 'center' },
  row: { gap: 2 },
  tile: { flex: 1, aspectRatio: 1, maxWidth: '33.33%' },
  empty: { textAlign: 'center', marginTop: 24, fontSize: 14 },
  errorWrap: { alignItems: 'center', gap: 10, paddingVertical: 18 },
  retry: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

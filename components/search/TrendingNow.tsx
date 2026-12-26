/**
 * "Trending now" — what to look at when the field is still empty.
 *
 * Three short shelves, all built from the data on this device:
 *   Tags      a chip per tag, with its post count
 *   Accounts  three accounts worth finding
 *   Audio     the sounds used by the most reels
 *
 * A tap fills the search field with that word (or opens the account/audio), so
 * the person never has to guess a spelling.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { SEED_TAGS, shortCount } from '@/lib/mockSearch';
import { trendingAudio } from '@/lib/exploreData';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { partialProfileFromAuthor, profileRoute, usePrefetchProfile } from '@/lib/profileQueries';

export function TrendingNow({ onPickQuery }: { onPickQuery: (query: string) => void }) {
  const theme = useTheme();
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const me = useProfileStore((state) => state.me);
  const prefetchProfile = usePrefetchProfile();

  const tags = useMemo(() => {
    return SEED_TAGS.map((tag) => {
      const count = posts.filter(
        (post) =>
          post.hashtags.some((item) => item.toLowerCase() === tag) ||
          post.caption.toLowerCase().includes(`#${tag}`)
      ).length;
      return { tag, count };
    })
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [posts]);

  const people = useMemo(() => {
    const myFollowing = following[me] ?? [];
    return Object.values(users)
      .filter((user) => user.username !== me)
      // One comparator: people you already follow first, then verified accounts.
      .sort(
        (a, b) =>
          Number(myFollowing.includes(b.username)) - Number(myFollowing.includes(a.username)) ||
          Number(b.isVerified) - Number(a.isVerified)
      )
      .slice(0, 5);
  }, [following, me, users]);

  const audios = useMemo(() => {
    return trendingAudio(reels)
      .map((audio) => ({
        ...audio,
        cover: reels.find((reel) => reel.audioId === audio.id)?.image,
      }))
      .slice(0, 6);
  }, [reels]);

  return (
    <View>
      <Text style={[styles.title, { color: theme.text }]}>Trending now</Text>

      <Text style={[styles.groupTitle, { color: theme.textMuted }]}>Tags</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}>
        {tags.map((tag) => (
          <Pressable
            key={tag.tag}
            onPress={() => onPickQuery(`#${tag.tag}`)}
            accessibilityRole="button"
            accessibilityLabel={`Search hashtag ${tag.tag}`}
            style={[styles.tagChip, { backgroundColor: theme.surface }]}>
            <Ionicons name="pricetag-outline" size={14} color={theme.text} />
            <Text style={[styles.tagText, { color: theme.text }]}>#{tag.tag}</Text>
            <Text style={[styles.tagCount, { color: theme.textMuted }]}>
              {shortCount(tag.count)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <Text style={[styles.groupTitle, { color: theme.textMuted }]}>Accounts</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cardRow}>
        {people.map((user) => {
          const profile = partialProfileFromAuthor({
            userId: user.id,
            username: user.username,
            displayName: user.displayName,
            avatar: user.avatar,
            isVerified: user.isVerified,
          });
          return (
          <Pressable
            key={user.username}
            onPress={() => go(profileRoute(profile))}
            onPressIn={() => prefetchProfile(profile)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${user.username}`}
            style={[styles.personCard, { borderColor: theme.border }]}>
            <Image source={{ uri: user.avatar }} style={styles.personAvatar} />
            <View style={styles.personNameLine}>
              <Text style={[styles.personName, { color: theme.text }]} numberOfLines={1}>
                {user.username}
              </Text>
              <VerifiedBadge
                username={user.username}
                isVerified={Boolean(user.isVerified)}
                showUsername={false}
                size={12}
              />
            </View>
            <Text style={[styles.personMeta, { color: theme.textMuted }]} numberOfLines={1}>
              {user.displayName}
            </Text>
          </Pressable>
          );
        })}
      </ScrollView>

      <Text style={[styles.groupTitle, { color: theme.textMuted }]}>Audio</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cardRow}>
        {audios.map((audio) => (
          <Pressable
            key={audio.id}
            onPress={() => go(`/reels/audio/${encodeURIComponent(audio.id)}`)}
            accessibilityRole="button"
            accessibilityLabel={`Audio ${audio.name}`}
            style={[styles.audioCard, { borderColor: theme.border }]}>
            {audio.cover ? (
              <Image source={{ uri: String(audio.cover) }} style={styles.audioImage} />
            ) : (
              <View style={[styles.audioImage, { backgroundColor: theme.surface }]} />
            )}
            <View style={styles.audioBadge}>
              <Ionicons name="musical-notes" size={12} color="#FFFFFF" />
            </View>
            <Text style={[styles.audioName, { color: theme.text }]} numberOfLines={1}>
              {audio.name}
            </Text>
            <Text style={[styles.audioArtist, { color: theme.textMuted }]} numberOfLines={1}>
              {audio.artist}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '700', paddingHorizontal: 14, paddingTop: 18 },
  groupTitle: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 8,
  },
  chipRow: { gap: 8, paddingHorizontal: 14 },
  tagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 36,
  },
  tagText: { fontSize: 13, fontWeight: '600' },
  tagCount: { fontSize: 11 },
  cardRow: { gap: 10, paddingHorizontal: 14 },
  personCard: {
    width: 116,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  personAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#EFEFEF' },
  personNameLine: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', minWidth: 0 },
  personName: { fontSize: 12, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  personMeta: { fontSize: 10, maxWidth: '100%' },
  audioCard: {
    width: 118,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
    gap: 4,
  },
  audioImage: { width: '100%', height: 86, borderRadius: 8, backgroundColor: '#EFEFEF' },
  audioBadge: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioName: { fontSize: 12, fontWeight: '600' },
  audioArtist: { fontSize: 10 },
});

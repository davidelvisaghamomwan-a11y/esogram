import { EMPTY_ARRAY } from '@/lib/stableEmpty';
/**
 * The result body shared by the live search and the fixed-query results page.
 *
 * Six tabs: Top, Accounts, Hashtags, Places, Audio, Posts. Top mixes three
 * accounts, three hashtags and a small photo grid, so a single glance answers
 * "is this here?". Every row opens a real screen: profile, hashtag, place,
 * audio or post.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import {
  formatCount,
  postCountLabel,
  type ExploreSearchResults,
  type ExploreTile,
} from '@/lib/exploreData';
import { useExplorePalette } from '@/lib/exploreTheme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { useExploreStore } from '@/store/exploreStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { go } from '@/utils/navigation';
import { ExploreTileCell } from './Tile';
import { FollowButton } from './ui';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { partialProfileFromAuthor, profileRoute, usePrefetchProfile } from '@/lib/profileQueries';

export type SearchTab = 'top' | 'accounts' | 'hashtags' | 'places' | 'audio' | 'posts';

const TABS: { id: SearchTab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'hashtags', label: 'Hashtags' },
  { id: 'places', label: 'Places' },
  { id: 'audio', label: 'Audio' },
  { id: 'posts', label: 'Posts' },
];

function TabBar({ active, onSelect }: { active: SearchTab; onSelect: (tab: SearchTab) => void }) {
  const palette = useExplorePalette();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
      <View style={[styles.tabs, { borderBottomColor: palette.border }]}>
        {TABS.map((tab) => {
          const selected = tab.id === active;
          return (
            <Pressable
              key={tab.id}
              onPress={() => onSelect(tab.id)}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={tab.label}>
              <Text
                style={[
                  styles.tabText,
                  { color: selected ? palette.text : palette.secondary },
                  selected ? styles.tabTextActive : null,
                ]}>
                {tab.label}
              </Text>
              <View
                style={[
                  styles.tabUnderline,
                  { backgroundColor: selected ? palette.text : 'transparent' },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function HashtagRow({ tag, posts }: { tag: string; posts: number }) {
  const palette = useExplorePalette();
  const following = useExploreStore((state) => state.followedTags.includes(tag.toLowerCase()));
  return (
    <Pressable
      onPress={() => go(`/explore/tags/${encodeURIComponent(tag)}`)}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`Hashtag ${tag}`}>
      <View style={[styles.hashtagIcon, { borderColor: palette.border }]}>
        <Text style={[styles.hashMark, { color: palette.text }]}>#</Text>
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
          #{tag}
        </Text>
        <Text style={[styles.rowSubtitle, { color: palette.secondary }]} numberOfLines={1}>
          {postCountLabel(posts)}
        </Text>
      </View>
      <FollowButton
        following={following}
        compact
        onPress={() => go(`/explore/tags/${encodeURIComponent(tag)}`)}
      />
    </Pressable>
  );
}

function PostsGrid({ posts }: { posts: ExploreTile[] }) {
  const palette = useExplorePalette();
  const { width, contentMax } = useLayout();
  const size = (Math.min(width, contentMax) - 2) / 3;
  const rows: ExploreTile[][] = [];
  for (let index = 0; index < posts.length; index += 3) rows.push(posts.slice(index, index + 3));
  const reelOrder = posts.filter((tile) => tile.reelId).map((tile) => tile.reelId!);
  const reelOrderQuery = reelOrder.length ? `&order=${reelOrder.join(',')}` : '';

  return (
    <View>
      {rows.map((row) => (
        <View key={row.map((tile) => tile.id).join('-')} style={styles.gridRow}>
          {row.map((tile) => (
            <ExploreTileCell
              key={tile.id}
              tile={tile}
              size={size}
              onPress={() =>
                tile.reelId
                  ? go(`/reel/${tile.reelId}?source=explore${reelOrderQuery}`)
                  : go(`/post/${tile.postId}?from=explore`)
              }
            />
          ))}
          {row.length < 3
            ? Array.from({ length: 3 - row.length }).map((_, index) => (
                <View key={`gap-${index}`} style={{ width: size, height: size, backgroundColor: palette.background }} />
              ))
            : null}
        </View>
      ))}
    </View>
  );
}

export function SearchResults({
  query,
  results: rawResults,
}: {
  query: string;
  results: ExploreSearchResults;
}) {
  const palette = useExplorePalette();
  const [tab, setTab] = useState<SearchTab>('top');
  const prefetchProfile = usePrefetchProfile();
  const profileUsers = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following[state.me] ?? EMPTY_ARRAY);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const results = useMemo(
    () => ({
      ...rawResults,
      users: rawResults.users.filter(
        (user) => publicStatuses[user.username]?.status !== 'suspended'
      ),
      posts: rawResults.posts.filter(
        (post) => publicStatuses[post.username]?.status !== 'suspended'
      ),
    }),
    [publicStatuses, rawResults]
  );

  const hasAnything =
    results.users.length ||
    results.hashtags.length ||
    results.locations.length ||
    results.audios.length ||
    results.posts.length;

  if (!hasAnything) {
    return (
      <View style={styles.empty}>
        <Text style={[styles.emptyTitle, { color: palette.text }]}>No results for “{query}”</Text>
        <Text style={[styles.emptyText, { color: palette.secondary }]}>
          Try a different keyword, a hashtag or a place.
        </Text>
        <Pressable
          onPress={() => go('/explore/search')}
          style={[styles.emptyButton, { backgroundColor: palette.chipActiveBg }]}
          accessibilityRole="button"
          accessibilityLabel="Try a different keyword">
          <Text style={[styles.emptyButtonText, { color: palette.chipActiveText }]}>
            Try a different keyword
          </Text>
        </Pressable>
      </View>
    );
  }

  const accounts = (limit?: number) =>
    results.users.slice(0, limit).map((user) => {
      const stored = profileUsers[user.username];
      const profile = partialProfileFromAuthor({
        userId: stored?.id,
        username: user.username,
        displayName: user.displayName,
        avatar: stored?.avatar || user.avatar,
        isVerified: Boolean(user.verified || stored?.isVerified),
      });
      return (
      <Pressable
        key={user.username}
        onPress={() => go(profileRoute(profile))}
        onPressIn={() => prefetchProfile(profile)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={user.username}>
        <EsogramAvatar imageUrl={user.avatar} username={user.username} size={46} />
        <View style={styles.rowText}>
          <View style={styles.nameLine}>
            <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
              {user.username}
            </Text>
            <VerifiedBadge
              username={user.username}
              isVerified={Boolean(user.verified)}
              showUsername={false}
              size={13}
            />
          </View>
          <Text style={[styles.rowSubtitle, { color: palette.secondary }]} numberOfLines={1}>
            {user.displayName}
          </Text>
        </View>
        <FollowButton
          following={following.includes(user.username)}
          compact
          onPress={() => toggleFollow(user.username)}
        />
      </Pressable>
      );
    });

  const hashtagRows = (limit?: number) =>
    results.hashtags.slice(0, limit).map((item) => (
      <HashtagRow key={item.tag} tag={item.tag} posts={item.posts} />
    ));

  const placeRows = results.locations.map((place) => (
    <Pressable
      key={place.id}
      onPress={() => go(`/explore/location/${place.id}`)}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={place.name}>
      <View style={[styles.hashtagIcon, { borderColor: palette.border }]}>
        <Ionicons name="location-outline" size={20} color={palette.text} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
          {place.name}
        </Text>
        <Text style={[styles.rowSubtitle, { color: palette.secondary }]} numberOfLines={1}>
          {place.city} · {postCountLabel(place.posts)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
    </Pressable>
  ));

  const audioRows = results.audios.map((audio) => (
    <View key={audio.id} style={styles.row}>
      <Pressable
        onPress={() => go(`/reels/audio/${audio.id}`)}
        style={styles.audioMain}
        accessibilityRole="button"
        accessibilityLabel={`${audio.name} audio`}>
        <View style={[styles.audioArt, { backgroundColor: palette.skeleton }]}>
          <Ionicons name="musical-notes" size={20} color={palette.text} />
        </View>
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
            {audio.name}
          </Text>
          <Text style={[styles.rowSubtitle, { color: palette.secondary }]} numberOfLines={1}>
            {audio.artist} · {formatCount(audio.reels)} reels
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={() =>
          go(`/create/reel?audioId=${encodeURIComponent(audio.id)}&audioName=${encodeURIComponent(audio.name)}`)
        }
        style={[styles.useAudio, { borderColor: palette.border }]}
        accessibilityRole="button"
        accessibilityLabel={`Use audio ${audio.name}`}>
        <Text style={[styles.useAudioText, { color: palette.text }]}>Use audio</Text>
      </Pressable>
    </View>
  ));

  return (
    <View>
      <TabBar active={tab} onSelect={setTab} />

      {tab === 'top' ? (
        <View>
          {results.users.length ? <Text style={[styles.section, { color: palette.text }]}>Accounts</Text> : null}
          {accounts(3)}
          {results.hashtags.length ? <Text style={[styles.section, { color: palette.text }]}>Hashtags</Text> : null}
          {hashtagRows(3)}
          {results.posts.length ? <Text style={[styles.section, { color: palette.text }]}>Posts</Text> : null}
          <PostsGrid posts={results.posts.slice(0, 9)} />
        </View>
      ) : null}

      {tab === 'accounts' ? (results.users.length ? accounts() : <EmptyTab text="No accounts for this search." />) : null}
      {tab === 'hashtags' ? (results.hashtags.length ? hashtagRows() : <EmptyTab text="No hashtags for this search." />) : null}
      {tab === 'places' ? (results.locations.length ? placeRows : <EmptyTab text="No places for this search." />) : null}
      {tab === 'audio' ? (results.audios.length ? audioRows : <EmptyTab text="No audio for this search." />) : null}
      {tab === 'posts' ? (results.posts.length ? <PostsGrid posts={results.posts} /> : <EmptyTab text="No posts for this search." />) : null}
    </View>
  );
}

function EmptyTab({ text }: { text: string }) {
  const palette = useExplorePalette();
  return <Text style={[styles.emptyTab, { color: palette.secondary }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { paddingHorizontal: 14, paddingTop: 10, alignItems: 'center' },
  tabText: { fontSize: 14, fontWeight: '600', paddingBottom: 8 },
  tabTextActive: { fontWeight: '700' },
  tabUnderline: { height: 1.5, width: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 11 },
  rowText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowTitle: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  rowSubtitle: { fontSize: 12, marginTop: 2 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  hashtagIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hashMark: { fontSize: 20, fontWeight: '700' },
  audioMain: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1, minWidth: 0 },
  audioArt: { width: 46, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  useAudio: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center' },
  useAudioText: { fontSize: 12, fontWeight: '700' },
  section: { fontSize: 16, fontWeight: '700', paddingHorizontal: 12, paddingTop: 16, paddingBottom: 6 },
  gridRow: { flexDirection: 'row', gap: 1 },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 56, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  emptyButton: { marginTop: 12, borderRadius: 8, paddingHorizontal: 18, minHeight: 40, justifyContent: 'center' },
  emptyButtonText: { fontSize: 14, fontWeight: '700' },
  emptyTab: { fontSize: 14, padding: 24, textAlign: 'center' },
});

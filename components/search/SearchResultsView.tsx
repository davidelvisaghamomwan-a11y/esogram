/**
 * The search answer, with its five tabs and two filters.
 *
 * Tabs:
 *   Top       three accounts, three tags and a six-tile grid — one glance
 *   Accounts  every matching account, with Follow
 *   Audio     every matching sound, with Use Audio
 *   Tags      every matching tag, with Follow
 *   Places    every matching place, tappable to the location screen
 *
 * Filters open sheets: Sort (Relevance / Recent / Most liked) and Type (All /
 * Posts / Reels / Users). They are applied by the pure matcher in
 * `lib/mockSearch.ts`, so the same query can be asked two ways without a reload.
 *
 * Every row is a real route: profile, /explore/tags/:tag, /explore/location/:id,
 * /reels/audio/:audioId, /post/:id or /reel/:id.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { searchWeb } from '@/lib/api';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import {
  SEARCH_SORTS,
  SEARCH_TABS,
  SEARCH_TYPES,
  buildSearchResults,
  hasResults,
  shortCount,
  type SearchAudio,
  type SearchPlace,
  type SearchPost,
  type SearchSort,
  type SearchTab,
  type SearchTag,
  type SearchType,
  type SearchUser,
} from '@/lib/mockSearch';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { useExploreStore } from '@/store/exploreStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { Sheet } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export function SearchResultsView({
  query,
  initialTab = 'top',
}: {
  query: string;
  initialTab?: SearchTab;
}) {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const following = useProfileStore((state) => state.following);
  const me = useProfileStore((state) => state.me);
  const blocked = useProfileStore((state) => state.blocked);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const myFollowing = following[me] ?? [];
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const sendFollowRequest = usePrivateStore((state) => state.sendFollowRequest);
  const requested = usePrivateStore((state) => state.requested);

  /** A private account needs a request; a public one follows at once. */
  const followUser = (user: SearchUser) => {
    if (requested.includes(user.username)) {
      void usePrivateStore.getState().cancelRequest(user.username);
      return;
    }
    if (users[user.username]?.isPrivate && !myFollowing.includes(user.username)) {
      void sendFollowRequest(user.username);
      return;
    }
    toggleFollow(user.username);
  };
  const followedTags = useExploreStore((state) => state.followedTags);
  const followTag = useExploreStore((state) => state.followTag);

  const [tab, setTab] = useState<SearchTab>(initialTab);
  const [sort, setSort] = useState<SearchSort>('relevance');
  const [type, setType] = useState<SearchType>('all');
  const [sortOpen, setSortOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [webResults, setWebResults] = useState<Array<{ title: string; link: string; snippet: string; source: string; date: string | null }>>([]);
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState('');

  useEffect(() => {
    let active = true;
    const value = query.trim();
    if (value.length < 2) {
      setWebResults([]);
      setWebError('');
      setWebLoading(false);
      return () => { active = false; };
    }
    setWebLoading(true);
    setWebError('');
    searchWeb(value, { country: 'it', language: 'it' })
      .then((response) => {
        if (active) setWebResults(response.results ?? []);
      })
      .catch(() => {
        if (!active) return;
        setWebResults([]);
        setWebError('Web results are temporarily unavailable.');
      })
      .finally(() => { if (active) setWebLoading(false); });
    return () => { active = false; };
  }, [query]);

  const results = useMemo(() => {
    const base = buildSearchResults({
      query,
      users,
      posts,
      reels,
      following,
      sort,
      type,
    });
    // Blocked accounts are invisible in search, on both sides of the block.
    // Deactivated and deleted accounts are invisible too, and their posts and
    // reels drop out with them.
    return {
      ...base,
      users: base.users.filter(
        (user) =>
          !blocked.includes(user.username) &&
          !goneAccounts[user.username] &&
          publicStatuses[user.username]?.status !== 'suspended'
      ),
      posts: base.posts.filter(
        (post) =>
          !goneAccounts[post.username] &&
          publicStatuses[post.username]?.status !== 'suspended'
      ),
    };
  }, [
    blocked,
    following,
    goneAccounts,
    posts,
    publicStatuses,
    query,
    reels,
    sort,
    type,
    users,
  ]);

  const sortLabel = SEARCH_SORTS.find((item) => item.id === sort)?.label ?? 'Relevance';
  const typeLabel = SEARCH_TYPES.find((item) => item.id === type)?.label ?? 'All';

  const tabs = (
    <View style={[styles.tabsBar, { borderBottomColor: theme.border }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
        <View style={styles.tabs}>
          {SEARCH_TABS.map((item) => {
            const selected = item.id === tab;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={styles.tab}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={item.label}>
                <Text
                  style={[
                    styles.tabText,
                    { color: selected ? theme.text : theme.textMuted },
                    selected ? styles.tabTextOn : null,
                  ]}>
                  {item.label}
                </Text>
                <View
                  style={[
                    styles.tabLine,
                    { backgroundColor: selected ? theme.text : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );

  const filters = (
    <View style={styles.filterRow}>
      <FilterChip label={`Sort: ${sortLabel}`} onPress={() => setSortOpen(true)} />
      <FilterChip label={`Type: ${typeLabel}`} onPress={() => setTypeOpen(true)} />
    </View>
  );

  if (!hasResults(results) && webResults.length === 0 && !webLoading) {
    return (
      <View style={styles.emptyWrap}>
        {tabs}
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.surface }]}>
            <Ionicons name="search" size={26} color={theme.textMuted} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            No results for &quot;{query}&quot;
          </Text>
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            Check the spelling, or try a tag, a place or a sound.
          </Text>
          <Pressable
            onPress={() => go('/explore')}
            accessibilityRole="button"
            accessibilityLabel="Try Explore"
            style={[styles.exploreButton, { borderColor: theme.border }]}>
            <Text style={[styles.exploreText, { color: theme.text }]}>Try Explore</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const accounts =
    type === 'all' || type === 'users'
      ? results.users
      : [];

  return (
    <View style={styles.fill}>
      {tabs}
      {filters}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}>
        {tab === 'top' ? (
          <>
            {accounts.length > 0 ? (
              <>
                <SectionTitle title="Accounts" />
                {accounts.slice(0, 3).map((user) => (
                  <AccountRow
                    key={user.username}
                    user={user}
                    following={myFollowing.includes(user.username)}
                    isMe={user.username === me}
                    privateAccount={Boolean(users[user.username]?.isPrivate)}
                    requested={requested.includes(user.username)}
                    onFollow={() => followUser(user)}
                  />
                ))}
              </>
            ) : null}

            {results.tags.length > 0 ? (
              <>
                <SectionTitle title="Tags" />
                {results.tags.slice(0, 3).map((tag) => (
                  <TagRow
                    key={tag.tag}
                    tag={tag}
                    following={followedTags.includes(tag.tag)}
                    onFollow={() => followTag(tag.tag)}
                  />
                ))}
              </>
            ) : null}

            {results.posts.length > 0 ? (
              <>
                <SectionTitle title="Posts" />
                <View style={styles.grid}>
                  {results.posts.slice(0, 6).map((post) => (
                    <PostTile key={`${post.kind}-${post.id}`} post={post} />
                  ))}
                </View>
              </>
            ) : null}

            {accounts.length === 0 && results.posts.length === 0 && results.tags.length === 0 ? (
              <Text style={[styles.hint, { color: theme.textMuted }]}>
                Nothing in this mix. Try another tab.
              </Text>
            ) : null}
          </>
        ) : null}

        {tab === 'accounts' ? (
          accounts.length > 0 ? (
            accounts.map((user) => (
              <AccountRow
                key={user.username}
                user={user}
                following={myFollowing.includes(user.username)}
                isMe={user.username === me}
                privateAccount={Boolean(users[user.username]?.isPrivate)}
                requested={requested.includes(user.username)}
                onFollow={() => followUser(user)}
              />
            ))
          ) : (
            <TabEmpty text="No accounts match this search." />
          )
        ) : null}

        {tab === 'audio' ? (
          results.audio.length > 0 ? (
            results.audio.map((item) => <AudioRow key={item.id} audio={item} />)
          ) : (
            <TabEmpty text="No sounds match this search." />
          )
        ) : null}

        {tab === 'tags' ? (
          results.tags.length > 0 ? (
            results.tags.map((tag) => (
              <TagRow
                key={tag.tag}
                tag={tag}
                following={followedTags.includes(tag.tag)}
                onFollow={() => followTag(tag.tag)}
              />
            ))
          ) : (
            <TabEmpty text="No tags match this search." />
          )
        ) : null}

        {tab === 'places' ? (
          results.places.length > 0 ? (
            results.places.map((place) => <PlaceRow key={place.id} place={place} />)
          ) : (
            <TabEmpty text="No places match this search." />
          )
        ) : null}
        {tab === 'top' ? (
          <View style={styles.webSection}>
            <View style={styles.webHeading}>
              <Text style={[styles.section, { color: theme.text }]}>Web results</Text>
              {webLoading ? <ActivityIndicator size="small" color={theme.textMuted} /> : null}
            </View>
            {webResults.map((item, index) => (
              <Pressable key={item.link || `web-${index}`}
                onPress={() => { if (item.link) void Linking.openURL(item.link); }}
                accessibilityRole="link"
                accessibilityLabel={`Open web result: ${item.title}`}
                style={[styles.webResult, { borderBottomColor: theme.border }]}>
                <Text style={[styles.webSource, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.source || item.link}{item.date ? ` · ${item.date}` : ''}
                </Text>
                <Text style={[styles.webTitle, { color: theme.accent }]} numberOfLines={2}>{item.title}</Text>
                {item.snippet ? <Text style={[styles.webSnippet, { color: theme.textMuted }]} numberOfLines={3}>{item.snippet}</Text> : null}
              </Pressable>
            ))}
            {!webLoading && webError ? <Text style={[styles.webHint, { color: theme.textMuted }]}>{webError}</Text> : null}
            {!webLoading && !webError && webResults.length === 0 ? <Text style={[styles.webHint, { color: theme.textMuted }]}>No public web results found.</Text> : null}
          </View>
        ) : null}
      </ScrollView>

      <Sheet visible={sortOpen} onClose={() => setSortOpen(false)} title="Sort results">
        {SEARCH_SORTS.map((option) => (
          <Pressable
            key={option.id}
            onPress={() => {
              setSort(option.id);
              setSortOpen(false);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: sort === option.id }}
            accessibilityLabel={option.label}
            style={[styles.sheetRow, { borderBottomColor: theme.border }]}>
            <View style={styles.sheetBody}>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>{option.label}</Text>
              <Text style={[styles.sheetText, { color: theme.textMuted }]}>{option.body}</Text>
            </View>
            {sort === option.id ? (
              <Ionicons name="checkmark" size={20} color={theme.accent} />
            ) : null}
          </Pressable>
        ))}
      </Sheet>

      <Sheet visible={typeOpen} onClose={() => setTypeOpen(false)} title="Show only">
        {SEARCH_TYPES.map((option) => (
          <Pressable
            key={option.id}
            onPress={() => {
              setType(option.id);
              setTypeOpen(false);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: type === option.id }}
            accessibilityLabel={option.label}
            style={[styles.sheetRow, { borderBottomColor: theme.border }]}>
            <Text style={[styles.sheetTitle, { color: theme.text }]}>{option.label}</Text>
            {type === option.id ? (
              <Ionicons name="checkmark" size={20} color={theme.accent} />
            ) : null}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Rows                                                                       */
/* -------------------------------------------------------------------------- */

function SectionTitle({ title }: { title: string }) {
  const theme = useTheme();
  return (
    <Text style={[styles.section, { color: theme.text }]}>{title}</Text>
  );
}

function FilterChip({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.chip, { borderColor: theme.border }]}>
      <Text style={[styles.chipText, { color: theme.text }]}>{label}</Text>
      <Ionicons name="chevron-down" size={13} color={theme.text} />
    </Pressable>
  );
}

function FollowPill({
  following,
  onPress,
  label,
}: {
  following: boolean;
  onPress: () => void;
  label: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.follow,
        following
          ? { borderColor: theme.border, backgroundColor: 'transparent' }
          : { borderColor: theme.accent, backgroundColor: theme.accent },
      ]}>
      <Text style={[styles.followText, { color: following ? theme.text : '#FFFFFF' }]}>
        {following ? 'Following' : 'Follow'}
      </Text>
    </Pressable>
  );
}

function AccountRow({
  user,
  following,
  isMe,
  privateAccount,
  requested,
  onFollow,
}: {
  user: SearchUser;
  following: boolean;
  isMe: boolean;
  privateAccount: boolean;
  requested: boolean;
  onFollow: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => go(`/profile/${user.username}`)}
      accessibilityRole="button"
      accessibilityLabel={`${user.username} profile`}
      style={styles.row}>
      <Image source={{ uri: String(user.avatar) }} style={styles.avatar} />
      <View style={styles.rowBody}>
        <View style={styles.nameLine}>
          <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
            {user.username}
          </Text>
          <VerifiedBadge
            username={user.username}
            isVerified={Boolean(user.verified)}
            showUsername={false}
            size={13}
          />
          {/* Private accounts stay in search; the lock says the grid is hidden. */}
          {privateAccount ? (
            <Ionicons name="lock-closed" size={12} color={theme.textMuted} />
          ) : null}
        </View>
        <Text style={[styles.rowText, { color: theme.textMuted }]} numberOfLines={1}>
          {user.displayName} · {shortCount(user.followers)}{' '}
          {user.followers === 1 ? 'follower' : 'followers'}
        </Text>
      </View>
      {isMe ? (
        <Text style={[styles.you, { color: theme.textMuted }]}>You</Text>
      ) : (
        <FollowPill
          following={following || requested}
          onPress={onFollow}
          label={
            requested
              ? `Requested ${user.username}`
              : following
                ? `Unfollow ${user.username}`
                : `Follow ${user.username}`
          }
        />
      )}
    </Pressable>
  );
}

function TagRow({
  tag,
  following,
  onFollow,
}: {
  tag: SearchTag;
  following: boolean;
  onFollow: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => go(`/explore/tags/${encodeURIComponent(tag.tag)}`)}
      accessibilityRole="button"
      accessibilityLabel={`Hashtag ${tag.tag}`}
      style={styles.row}>
      <View style={[styles.roundIcon, { borderColor: theme.border }]}>
        <Text style={[styles.hash, { color: theme.text }]}>#</Text>
      </View>
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
          #{tag.tag}
        </Text>
        <Text style={[styles.rowText, { color: theme.textMuted }]} numberOfLines={1}>
          {shortCount(tag.posts)} {tag.posts === 1 ? 'post' : 'posts'}
        </Text>
      </View>
      <FollowPill
        following={following}
        onPress={onFollow}
        label={following ? `Unfollow #${tag.tag}` : `Follow #${tag.tag}`}
      />
    </Pressable>
  );
}

function PlaceRow({ place }: { place: SearchPlace }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => go(`/explore/location/${encodeURIComponent(place.id)}`)}
      accessibilityRole="button"
      accessibilityLabel={`${place.name} place`}
      style={styles.row}>
      <View style={[styles.roundIcon, { borderColor: theme.border }]}>
        <Ionicons name="location-outline" size={19} color={theme.text} />
      </View>
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
          {place.name}
        </Text>
        <Text style={[styles.rowText, { color: theme.textMuted }]} numberOfLines={1}>
          {place.city} · {shortCount(place.posts)} posts
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
    </Pressable>
  );
}

function AudioRow({ audio }: { audio: SearchAudio }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => go(`/reels/audio/${encodeURIComponent(audio.id)}`)}
      accessibilityRole="button"
      accessibilityLabel={`Audio ${audio.name}`}
      style={styles.row}>
      {audio.cover ? (
        <View style={styles.audioCoverWrap}>
          <Image source={{ uri: String(audio.cover) }} style={styles.audioCover} />
          <View style={styles.audioIcon}>
            <Ionicons name="musical-notes" size={12} color="#FFFFFF" />
          </View>
        </View>
      ) : (
        <View style={[styles.roundIcon, { borderColor: theme.border }]}>
          <Ionicons name="musical-notes-outline" size={18} color={theme.text} />
        </View>
      )}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
          {audio.name}
        </Text>
        <Text style={[styles.rowText, { color: theme.textMuted }]} numberOfLines={1}>
          {audio.artist} · {shortCount(audio.reels)} {audio.reels === 1 ? 'reel' : 'reels'}
        </Text>
      </View>
      <Pressable
        onPress={() => go(`/create/reel?audio=${encodeURIComponent(audio.id)}`)}
        accessibilityRole="button"
        accessibilityLabel={`Use audio ${audio.name}`}
        style={[styles.useAudio, { borderColor: theme.border }]}>
        <Text style={[styles.useAudioText, { color: theme.text }]}>Use audio</Text>
      </Pressable>
    </Pressable>
  );
}

function PostTile({ post }: { post: SearchPost }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() =>
        post.kind === 'reel'
          ? go(`/reel/${post.id}?from=search`)
          : go(`/post/${post.id}?from=search`)
      }
      accessibilityRole="button"
      accessibilityLabel={`Open ${post.kind} by ${post.username}`}
      style={[styles.tile, { backgroundColor: theme.skeleton }]}>
      <Image source={{ uri: String(post.image) }} style={styles.tileImage} />
      {post.kind === 'reel' ? (
        <View style={styles.reelBadge}>
          <Ionicons name="play" size={11} color="#FFFFFF" />
        </View>
      ) : null}
    </Pressable>
  );
}

function TabEmpty({ text }: { text: string }) {
  const theme = useTheme();
  return <Text style={[styles.hint, { color: theme.textMuted }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  webSection: { paddingHorizontal: 14, paddingTop: 16, paddingBottom: 12 },
  webHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  webResult: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, gap: 4 },
  webSource: { fontSize: 11 },
  webTitle: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  webSnippet: { fontSize: 13, lineHeight: 18 },
  webHint: { fontSize: 12, paddingVertical: 10 },
  fill: { flex: 1 },
  tabsBar: { borderBottomWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: 'row', paddingHorizontal: 4 },
  tab: { paddingHorizontal: 14, alignItems: 'center', minHeight: 46, justifyContent: 'flex-end' },
  tabText: { fontSize: 14, paddingBottom: 8 },
  tabTextOn: { fontWeight: '700' },
  tabLine: { height: 2, width: '100%', borderRadius: 1 },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 32,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  scroll: { paddingBottom: 40 },
  section: { fontSize: 14, fontWeight: '700', paddingHorizontal: 14, paddingTop: 18, paddingBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    minHeight: 58,
    paddingVertical: 8,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  rowBody: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowText: { fontSize: 12, marginTop: 2 },
  you: { fontSize: 12, fontWeight: '600' },
  roundIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hash: { fontSize: 20, fontWeight: '600' },
  follow: {
    minHeight: 32,
    minWidth: 82,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followText: { fontSize: 12, fontWeight: '700' },
  useAudio: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useAudioText: { fontSize: 12, fontWeight: '700' },
  audioCoverWrap: { position: 'relative' },
  audioCover: { width: 46, height: 46, borderRadius: 8, backgroundColor: '#EFEFEF' },
  audioIcon: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, paddingTop: 2 },
  tile: { width: '32.5%', aspectRatio: 1 },
  tileImage: { width: '100%', height: '100%' },
  reelBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { paddingHorizontal: 24, paddingVertical: 32, textAlign: 'center', fontSize: 13 },
  emptyWrap: { flex: 1 },
  empty: { alignItems: 'center', paddingTop: 56, paddingHorizontal: 24, gap: 8 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  exploreButton: {
    marginTop: 12,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exploreText: { fontSize: 14, fontWeight: '700' },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetBody: { flex: 1 },
  sheetTitle: { fontSize: 16 },
  sheetText: { fontSize: 12, marginTop: 2 },
});

/**
 * Search — /explore/search and its four tab deep links.
 *
 *   esogram://explore/search            the field, keyboard up
 *   esogram://explore/search?tab=tags   the field with Tags open
 *   /explore/search/people?q=alex          Accounts only
 *   /explore/search/tags?q=napoli          Tags only
 *   /explore/search/places?q=naples        Places only
 *   /explore/search/audio?q=night          Audio only
 *
 * Two states, because a search screen is only ever doing one of two things:
 *
 *   empty   Recent (horizontal avatars with a small X, Clear all), or, when
 *           there is no history, "No recent searches" and four suggested
 *           accounts
 *   typing  the five tabs and the answer, 300 ms behind the last keystroke
 *
 * A row tap is the only thing that writes a recent row: a deep link opens the
 * same page without touching the history. That is the brief's rule.
 */
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useBackgroundAudio } from '@/lib/useBackgroundAudio';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import {
  buildAudio,
  buildPeople,
  buildPlaces,
  buildReels,
  buildSearchResults,
  buildTags,
  hasSearchResults,
  recentFromAudio,
  recentFromPerson,
  recentFromPlace,
  recentFromTag,
  routeForRecent,
  suggestedPeople,
  tagSubtitleFor as tagSubtitleLine,
  type SearchAudio,
  type SearchPerson,
  type SearchPlace,
  type SearchReel,
  type SearchTag,
} from '@/lib/searchData';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useExploreStore } from '@/store/exploreStore';
import { useLocationStore } from '@/store/locationStore';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';
import { useSearchStore } from '@/store/searchStore';
import { confirm } from '@/utils/confirm';
import { go, goBack } from '@/utils/navigation';
import { partialProfileFromAuthor } from '@/lib/profileQueries';
import { AccountRow, RecentChip } from './SearchRows';
import { SearchResultsList, type SearchGroup } from './SearchResultsList';
import { SearchTabs, isDiscoverTab, type DiscoverTab } from './SearchTabs';
import {
  EmptyResults,
  RecentHeader,
  SectionHeader,
  openAudio,
  openPerson,
  openPlace,
  openPlaceMap,
  openTag,
  useFollowAction,
} from './ui';

const GROUP_ROUTE: Record<SearchGroup, string> = {
  accounts: 'people',
  tags: 'tags',
  places: 'places',
  audio: 'audio',
};

/** A deterministic reshuffle for pull-to-refresh. Same seed, same order. */
function shuffleWithSeed<T>(rows: T[], seed: number): T[] {
  if (!seed) return rows;
  const next = [...rows];
  let state = seed * 9301 + 49297;
  for (let index = next.length - 1; index > 0; index -= 1) {
    state = (state * 9301 + 49297) % 233280;
    const swap = Math.floor((state / 233280) * (index + 1));
    [next[index], next[swap]] = [next[swap], next[index]];
  }
  return next;
}

type ActionRow =
  | { kind: 'person'; person: SearchPerson }
  | { kind: 'tag'; tag: SearchTag }
  | { kind: 'place'; place: SearchPlace }
  | null;

export function DiscoverSearchScreen({
  initialQuery = '',
  initialTab = 'top',
}: {
  initialQuery?: string;
  initialTab?: DiscoverTab;
}) {
  const palette = useExplorePalette();
  const keyboardPad = useKeyboardPadding();
  const params = useLocalSearchParams<{ tab?: string; q?: string }>();
  const inputRef = useRef<TextInput>(null);
  const { notice, show } = useNotice();

  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const blocked = useProfileStore((state) => state.blocked);
  const reels = useProfileStore((state) => state.reels);
  const requested = usePrivateStore((state) => state.requested);
  const pool = useExploreStore((state) => state.pool);
  const hydrateExplore = useExploreStore((state) => state.hydrate);
  const followedTags = useExploreStore((state) => state.followedTags);
  const followTag = useExploreStore((state) => state.followTag);
  const hydrateLocations = useLocationStore((state) => state.hydrate);

  const recentSearches = useSearchStore((state) => state.recentSearches);
  const addRecent = useSearchStore((state) => state.addRecent);
  const removeRecent = useSearchStore((state) => state.removeRecent);
  const clearRecent = useSearchStore((state) => state.clearRecent);
  const hydrateSearch = useSearchStore((state) => state.hydrate);
  const setStoreQuery = useSearchStore((state) => state.setQuery);
  const follow = useFollowAction();

  // A group page (`?q=`) starts with its query. Otherwise the field starts
  // empty, so opening Search shows Recents, as the brief asks. The store keeps
  // the live words for anything else that needs them (`setQuery`).
  const [query, setQueryLocal] = useState(initialQuery);
  const setQuery = (text: string) => {
    setQueryLocal(text);
    setStoreQuery(text);
  };
  const [debounced, setDebounced] = useState(initialQuery);
  const [tab, setTab] = useState<DiscoverTab>(
    isDiscoverTab(params.tab) ? params.tab : initialTab
  );
  const [page, setPage] = useState(1);
  const [seed, setSeed] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [actionRow, setActionRow] = useState<ActionRow>(null);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [recentOpacity] = useState(() => new Animated.Value(1));

  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const playingAudioId = status.playing ? activeAudioId : null;
  useBackgroundAudio(player, status.playing, { title: 'Sound preview', artist: 'Esogram' });

  useEffect(() => {
    void hydrateSearch();
    hydrateExplore();
    void hydrateLocations();
  }, [hydrateExplore, hydrateLocations, hydrateSearch]);

  // 300 ms is short enough to feel live and long enough to skip half words.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setDebounced('');
      setPage(1);
      return;
    }
    const timer = setTimeout(() => {
      setDebounced(text);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Stop the preview when the screen goes away.
  useEffect(() => () => player.pause(), [player]);

  const peopleAll = useMemo(
    () => buildPeople({ users, following, me, requested, blocked }),
    [blocked, following, me, requested, users]
  );
  const tagsAll = useMemo(
    () => buildTags(pool, followedTags),
    [followedTags, pool]
  );
  const placesAll = useMemo(() => buildPlaces(pool), [pool]);
  const audioAll = useMemo(() => buildAudio(reels), [reels]);
  const reelsAll = useMemo(() => buildReels(reels), [reels]);

  const results = useMemo(
    () =>
      buildSearchResults({
        query: debounced,
        people: shuffleWithSeed(peopleAll, seed),
        tags: tagsAll,
        places: placesAll,
        audio: audioAll,
        reels: reelsAll,
      }),
    [audioAll, debounced, peopleAll, placesAll, reelsAll, seed, tagsAll]
  );

  const suggested = useMemo(() => suggestedPeople(peopleAll, 4), [peopleAll]);
  const typing = Boolean(query.trim());
  const waiting = typing && query.trim() !== debounced;
  const empty = typing && !waiting && !hasSearchResults(results);

  const changeTab = (next: DiscoverTab) => {
    Haptics.selectionAsync().catch(() => {});
    setTab(next);
    setPage(1);
    // The tab is part of the link, so a copy of the URL opens the same answer.
    router.setParams({ tab: next });
  };

  const refresh = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setRefreshing(true);
    setSeed((value) => value + 1);
    setTimeout(() => setRefreshing(false), 450);
  };

  const open = (path: string) => go(path);

  const openPersonResult = (person: SearchPerson) => {
    addRecent(recentFromPerson(person));
    openPerson(person.username, partialProfileFromAuthor({
      userId: person.id,
      username: person.username,
      displayName: person.name,
      avatar: person.avatar,
      isVerified: person.isVerified,
    }));
  };
  const openTagResult = (tag: SearchTag) => {
    addRecent(recentFromTag(tag));
    openTag(tag.tag);
  };
  const openPlaceResult = (place: SearchPlace) => {
    addRecent(recentFromPlace(place));
    openPlace(place.id);
  };
  const openAudioResult = (audio: SearchAudio) => {
    addRecent(recentFromAudio(audio));
    openAudio(audio.id);
  };
  const openReelResult = (reel: SearchReel) => {
    go(`/reel/${encodeURIComponent(reel.id)}`);
  };

  const play = (audio: SearchAudio) => {
    if (!audio.previewUrl) {
      show('No preview for this sound');
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    if (activeAudioId === audio.id && status.playing) {
      player.pause();
      setActiveAudioId(null);
      return;
    }
    setActiveAudioId(audio.id);
    player.replace(audio.previewUrl);
    player.play();
  };

  const clearAll = async () => {
    const ok = await confirm({
      title: 'Clear all recent searches?',
      message: 'Every recent row is removed from this device. There is no undo.',
      confirmLabel: 'Clear',
      destructive: true,
    });
    if (!ok) return;
    // The brief asks for the rows to fade out, not to vanish.
    Animated.timing(recentOpacity, { toValue: 0, duration: 160, useNativeDriver: true }).start(
      () => {
        clearRecent();
        recentOpacity.setValue(1);
      }
    );
  };

  const blockPerson = async (person: SearchPerson) => {
    const ok = await confirm({
      title: `Block @${person.username}?`,
      message: 'They cannot find your profile, posts or stories, and Search hides them.',
      confirmLabel: 'Block',
      destructive: true,
    });
    if (!ok) return;
    useBlockMuteStore.getState().blockUser(person.username, {
      reason: 'Other',
      alsoUnfollow: true,
    });
    setActionRow(null);
    show(`Blocked @${person.username}`);
  };

  const shareLink = async (path: string) => {
    await Clipboard.setStringAsync(`https://esogram.com${path}`);
    setActionRow(null);
    show('Link copied');
  };

  const onScroll = (event: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height < contentSize.height - 180) return;
    const shown =
      tab === 'accounts'
        ? results.people.length
        : tab === 'tags'
          ? results.tags.length
          : tab === 'places'
            ? results.places.length
            : tab === 'audio'
              ? results.audio.length
              : tab === 'reels'
                ? results.reels.length
                : 0;
    if (shown === 0 || page * 10 >= shown) return;
    setPage((value) => value + 1);
  };

  const onSeeAll = (group: SearchGroup) => {
    const value = debounced || query.trim();
    if (!value) return;
    go(`/explore/search/${GROUP_ROUTE[group]}?q=${encodeURIComponent(value)}`);
  };

  const header = (
    <View style={styles.searchRow}>
      <Pressable
        onPress={() => goBack('/explore')}
        style={styles.backButton}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={6}>
        <Ionicons name="chevron-back" size={24} color={palette.text} />
      </Pressable>

      <View style={[styles.inputWrap, { backgroundColor: palette.searchBg }]}>
        {waiting ? (
          <ActivityIndicator size="small" color={palette.secondary} />
        ) : (
          <Ionicons name="search" size={17} color={palette.secondary} />
        )}
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={palette.secondary}
          style={[styles.input, { color: palette.text }]}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          keyboardAppearance={palette.isDark ? 'dark' : 'light'}
          onSubmitEditing={() => {
            const value = query.trim();
            if (!value) return;
            setDebounced(value);
          }}
          accessibilityLabel="Search"
        />
        {query ? (
          <Pressable
            onPress={() => {
              setQuery('');
              setDebounced('');
              inputRef.current?.focus();
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}>
            <Ionicons name="close-circle" size={17} color={palette.secondary} />
          </Pressable>
        ) : null}
      </View>

      <Pressable
        onPress={() => goBack('/explore')}
        accessibilityRole="button"
        accessibilityLabel="Cancel search"
        hitSlop={8}>
        <Text style={[styles.cancel, { color: palette.text }]}>Cancel</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      {header}

      {typing ? <SearchTabs active={tab} onSelect={changeTab} /> : null}

      {!typing ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingBottom: 24 + keyboardPad }]}>
          {recentSearches.length ? (
            <>
              <RecentHeader onClear={() => void clearAll()} />
              <Animated.View style={{ opacity: recentOpacity }}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.recentRow}>
                  {recentSearches.map((item) => (
                    <RecentChip
                      key={item.id}
                      item={item}
                      onOpen={() => open(routeForRecent(item))}
                      onRemove={() => removeRecent(item.id)}
                    />
                  ))}
                </ScrollView>
              </Animated.View>
            </>
          ) : (
            <View style={styles.noRecent}>
              <Ionicons name="time-outline" size={20} color={palette.secondary} />
              <Text style={[styles.noRecentText, { color: palette.secondary }]}>
                No recent searches
              </Text>
            </View>
          )}

          <SectionHeader title="Suggested" />
          {suggested.map((person) => (
            <AccountRow
              key={person.username}
              person={person}
              isMe={person.username === me}
              onOpen={() => openPersonResult(person)}
              onLongPress={() => setActionRow({ kind: 'person', person })}
              onFollow={() => follow(person)}
            />
          ))}

          <Pressable
            onPress={() => go('/explore/people')}
            accessibilityRole="button"
            accessibilityLabel="Discover more people"
            style={styles.discoverLink}>
            <Text style={[styles.discoverLinkText, { color: palette.text }]}>
              Discover more people
            </Text>
            <Ionicons name="chevron-forward" size={16} color={palette.secondary} />
          </Pressable>
        </ScrollView>
      ) : empty ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 + keyboardPad }}>
          <EmptyResults
            query={debounced || query.trim()}
            onReset={() => {
              setQuery('');
              setDebounced('');
              inputRef.current?.focus();
            }}
            onExplore={() => go('/explore')}
          />
        </ScrollView>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={80}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={palette.secondary}
            />
          }
          contentContainerStyle={[styles.scroll, { paddingBottom: 24 + keyboardPad }]}>
          <SearchResultsList
            query={debounced || query.trim()}
            tab={tab}
            page={page}
            results={results}
            isMe={me}
            onSeeAll={onSeeAll}
            onOpenPerson={openPersonResult}
            onLongPressPerson={(person) => setActionRow({ kind: 'person', person })}
            onFollowPerson={follow}
            onOpenTag={openTagResult}
            onLongPressTag={(tag) => setActionRow({ kind: 'tag', tag })}
            onFollowTag={(tag) => followTag(tag.tag)}
            onOpenPlace={openPlaceResult}
            onLongPressPlace={(place) => setActionRow({ kind: 'place', place })}
            onOpenPlaceMap={(place) => openPlaceMap(place.id)}
            onOpenAudio={openAudioResult}
            onPlayAudio={play}
            onUseAudio={(audio) => {
              addRecent(recentFromAudio(audio));
              go(`/create/reel?audioId=${encodeURIComponent(audio.id)}`);
            }}
            onOpenReel={openReelResult}
            playingAudioId={playingAudioId}
            tagSubtitleFor={(tag) => tagSubtitleLine(tag.tag, pool, following, me)}
          />
          {page * 10 <
          (tab === 'accounts'
            ? results.people.length
            : tab === 'tags'
              ? results.tags.length
              : tab === 'places'
                ? results.places.length
                : tab === 'audio'
                  ? results.audio.length
                  : tab === 'reels'
                    ? results.reels.length
                    : 0) ? (
            <View style={styles.moreLoading}>
              <ActivityIndicator size="small" color={palette.secondary} />
            </View>
          ) : null}
        </ScrollView>
      )}

      {/* Long press on an account: four actions that all work. */}
      <Sheet
        visible={actionRow?.kind === 'person'}
        onClose={() => setActionRow(null)}
        title={actionRow?.kind === 'person' ? `@${actionRow.person.username}` : undefined}>
        {actionRow?.kind === 'person' ? (
          <>
            <ListRow
              title="View Profile"
              icon="person-outline"
              onPress={() => {
                const person = actionRow.person;
                setActionRow(null);
                openPersonResult(person);
              }}
            />
            <ListRow
              title="Send Message"
              icon="paper-plane-outline"
              onPress={() => {
                const username = actionRow.person.username;
                setActionRow(null);
                go(`/direct/${encodeURIComponent(username)}`);
              }}
            />
            <ListRow
              title="Mute"
              subtitle="Hide their stories and posts without unfollowing"
              icon="notifications-off-outline"
              onPress={() => {
                const username = actionRow.person.username;
                useBlockMuteStore.getState().muteUser(username);
                setActionRow(null);
                show(`Muted @${username}`);
              }}
            />
            <ListRow
              title="Block"
              subtitle="They never appear in your searches again"
              icon="ban-outline"
              destructive
              onPress={() => void blockPerson(actionRow.person)}
            />
            <ListRow title="Cancel" onPress={() => setActionRow(null)} />
          </>
        ) : null}
      </Sheet>

      {/* Long press on a tag: follow, share, report. */}
      <Sheet
        visible={actionRow?.kind === 'tag'}
        onClose={() => setActionRow(null)}
        title={actionRow?.kind === 'tag' ? `#${actionRow.tag.tag}` : undefined}>
        {actionRow?.kind === 'tag' ? (
          <>
            <ListRow
              title={actionRow.tag.isFollowing ? 'Unfollow Hashtag' : 'Follow Hashtag'}
              subtitle="Followed tags appear in your feed"
              icon={actionRow.tag.isFollowing ? 'checkmark-circle-outline' : 'add-circle-outline'}
              onPress={() => {
                followTag(actionRow.tag.tag);
                setActionRow(null);
              }}
            />
            <ListRow
              title="Share"
              icon="paper-plane-outline"
              onPress={() => void shareLink(`/explore/tag/${encodeURIComponent(actionRow.tag.tag)}`)}
            />
            <ListRow
              title="Report"
              subtitle="This hashtag"
              icon="flag-outline"
              destructive
              onPress={() => {
                const tag = actionRow.tag.tag;
                setActionRow(null);
                go(`/report/hashtag/${encodeURIComponent(tag)}`);
              }}
            />
            <ListRow title="Cancel" onPress={() => setActionRow(null)} />
          </>
        ) : null}
      </Sheet>

      {/* Long press on a place: open, maps, share. */}
      <Sheet
        visible={actionRow?.kind === 'place'}
        onClose={() => setActionRow(null)}
        title={actionRow?.kind === 'place' ? actionRow.place.name : undefined}>
        {actionRow?.kind === 'place' ? (
          <>
            <ListRow
              title="View Place"
              icon="location-outline"
              onPress={() => {
                const place = actionRow.place;
                setActionRow(null);
                openPlaceResult(place);
              }}
            />
            <ListRow
              title="Open in Maps"
              icon="map-outline"
              onPress={() => {
                const placeId = actionRow.place.id;
                setActionRow(null);
                openPlaceMap(placeId);
              }}
            />
            <ListRow
              title="Share"
              icon="paper-plane-outline"
              onPress={() => void shareLink(`/explore/place/${encodeURIComponent(actionRow.place.id)}`)}
            />
            <ListRow title="Cancel" onPress={() => setActionRow(null)} />
          </>
        ) : null}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  backButton: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 8 },
  cancel: { fontSize: 16, paddingHorizontal: 4, paddingVertical: 8 },
  scroll: { paddingBottom: 40 },
  recentRow: { gap: 10, paddingHorizontal: 12, paddingBottom: 4 },
  noRecent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 18,
    paddingBottom: 6,
  },
  noRecentText: { fontSize: 13 },
  discoverLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 16,
  },
  discoverLinkText: { fontSize: 14, fontWeight: '600' },
  moreLoading: { paddingVertical: 18, alignItems: 'center' },
});


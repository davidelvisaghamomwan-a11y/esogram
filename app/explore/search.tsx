/**
 * Explore search (/explore/search, instaclone://explore/search).
 *
 * Opens with the keyboard up. An empty field shows the two things a search
 * screen is for: what you looked for before, and what is worth finding now.
 * Typing searches after 300 ms and splits the answer into six tabs, so a place,
 * a tag, an account or a sound never hides behind another kind of result.
 */
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SearchResults } from '@/components/explore/SearchResults';
import { PersonRow, SectionTitle } from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import {
  searchExplore,
  trendingHashtags,
  EMPTY_SEARCH,
  type ExploreSearchResults,
} from '@/lib/exploreData';
import { useExploreStore } from '@/store/exploreStore';
import { useProfileStore } from '@/store/profileStore';
import { go, goBack } from '@/utils/navigation';

export default function ExploreSearchScreen() {
  const palette = useExplorePalette();
  const inputRef = useRef<TextInput>(null);
  const hydrate = useExploreStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const history = useExploreStore((state) => state.searchHistory);
  const addToHistory = useExploreStore((state) => state.addToHistory);
  const removeFromHistory = useExploreStore((state) => state.removeFromHistory);
  const clearHistory = useExploreStore((state) => state.clearHistory);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following[state.me] ?? []);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const reels = useProfileStore((state) => state.reels);

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!query.trim()) {
      setDebounced('');
      return;
    }
    const timer = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const results: ExploreSearchResults = useMemo(() => {
    if (!debounced) return EMPTY_SEARCH;
    return searchExplore({ query: debounced, tiles: pool, users, reels });
  }, [debounced, pool, users, reels]);

  const suggestedTags = useMemo(() => trendingHashtags(pool).slice(0, 6), [pool]);
  const suggestedPeople = useMemo(
    () =>
      Object.values(users)
        .filter((user) => user.username !== me && !following.includes(user.username))
        .slice(0, 4),
    [users, me, following]
  );

  const submit = (text: string) => {
    const value = text.trim();
    if (!value) return;
    addToHistory(value);
    setQuery(value);
    setDebounced(value);
    go(`/explore/search/${encodeURIComponent(value)}`);
  };

  const typing = Boolean(query.trim());

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={styles.searchRow}>
        <View
          style={[
            styles.inputWrap,
            {
              backgroundColor: palette.searchBg,
              borderColor: focused ? palette.text : 'transparent',
            },
          ]}>
          <Ionicons name="search" size={17} color={palette.secondary} />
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
            onSubmitEditing={() => submit(query)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityLabel="Search explore"
          />
          {query ? (
            <Pressable
              onPress={() => {
                setQuery('');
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
          accessibilityLabel="Cancel"
          hitSlop={6}>
          <Text style={[styles.cancel, { color: palette.text }]}>Cancel</Text>
        </Pressable>
      </View>

      {typing ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 40 }}>
          <SearchResults query={debounced || query} results={results} />
        </ScrollView>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {history.length ? (
            <View>
              <SectionTitle action="Clear all" onAction={clearHistory}>
                Recent searches
              </SectionTitle>
              {history.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    submit(item);
                  }}
                  style={styles.historyRow}
                  accessibilityRole="button"
                  accessibilityLabel={`Search ${item} again`}>
                  <Ionicons name="time-outline" size={20} color={palette.secondary} />
                  <Text style={[styles.historyText, { color: palette.text }]} numberOfLines={1}>
                    {item}
                  </Text>
                  <Pressable
                    onPress={() => removeFromHistory(item)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item} from history`}>
                    <Ionicons name="close" size={18} color={palette.secondary} />
                  </Pressable>
                </Pressable>
              ))}
            </View>
          ) : null}

          <SectionTitle>Suggested</SectionTitle>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tagRow}>
            {suggestedTags.map((item) => (
              <Pressable
                key={item.tag}
                onPress={() => submit(`#${item.tag}`)}
                style={[styles.tagChip, { backgroundColor: palette.searchBg }]}
                accessibilityRole="button"
                accessibilityLabel={`Hashtag ${item.tag}`}>
                <Text style={[styles.tagChipText, { color: palette.text }]}>#{item.tag}</Text>
                <Text style={[styles.tagChipCount, { color: palette.secondary }]}>
                  {item.posts > 999 ? `${Math.round(item.posts / 1000)}K` : item.posts}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {suggestedPeople.map((user) => (
            <PersonRow
              key={user.username}
              username={user.username}
              name={user.displayName}
              avatar={user.avatar}
              verified={user.isVerified}
              following={following.includes(user.username)}
              onPress={() => go(`/profile/${user.username}`)}
              onFollow={() => toggleFollow(user.username)}
            />
          ))}
          {!suggestedPeople.length && !history.length ? (
            <Text style={[styles.emptyHint, { color: palette.secondary }]}>
              Search for a person, a tag or a place.
            </Text>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 8 },
  cancel: { fontSize: 16 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  historyText: { flex: 1, fontSize: 14 },
  tagRow: { gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  tagChip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, gap: 1 },
  tagChipText: { fontSize: 14, fontWeight: '600' },
  tagChipCount: { fontSize: 11 },
  emptyHint: { padding: 24, textAlign: 'center', fontSize: 14 },
});

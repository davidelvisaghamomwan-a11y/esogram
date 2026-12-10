/**
 * Search results (/explore/search/:query, instaclone://explore/search/travel).
 *
 * The fixed-query version of the search screen: no field, so the result page is
 * linkable and shareable. The paper plane copies
 * https://instaclone.app/explore/search/:query.
 */
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { SearchResults } from '@/components/explore/SearchResults';
import { ExploreHeader, ExploreToast, ShareLinkButton } from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import { searchExplore, EMPTY_SEARCH } from '@/lib/exploreData';
import { generateSearchLink } from '@/utils/deepLink';
import { useExploreStore } from '@/store/exploreStore';
import { useProfileStore } from '@/store/profileStore';

export default function SearchResultsScreen() {
  const { query: raw } = useLocalSearchParams<{ query?: string }>();
  const query = typeof raw === 'string' ? decodeURIComponent(raw) : '';
  const palette = useExplorePalette();
  const hydrate = useExploreStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const addToHistory = useExploreStore((state) => state.addToHistory);
  const users = useProfileStore((state) => state.users);
  const reels = useProfileStore((state) => state.reels);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (query) addToHistory(query);
  }, [query, addToHistory]);

  const results = useMemo(
    () => (query ? searchExplore({ query, tiles: pool, users, reels }) : EMPTY_SEARCH),
    [query, pool, users, reels]
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader
        title={query}
        subtitle="Search results"
        right={
          <ShareLinkButton
            onPress={async () => {
              await Clipboard.setStringAsync(generateSearchLink(query));
              setNotice('Link copied');
            }}
          />
        }
      />
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
        <SearchResults query={query} results={results} />
      </ScrollView>
      {notice ? <ExploreToast text={notice} onDismiss={() => setNotice('')} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});

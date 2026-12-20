/**
 * The fixed-query results screen body.
 *
 * Used by `/search/:query` and by the four tab deep links
 * (`/search/users/:query`, `/search/tags/:query`, `/search/places/:query`,
 * `/search/audio/:query`), so every one of those links opens a real page with
 * the right tab already selected.
 *
 * Header: Back + the query + Share. Share copies the https link
 * `https://esogram.app/search/:query`, which is the same page on the web.
 */
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { searchLink, type SearchTab } from '@/lib/mockSearch';
import { SearchResultsView } from '@/components/search/SearchResultsView';
import { Notice, useNotice } from '@/components/profile/ui';
import { useSearchStore } from '@/store/searchStore';
import { goBack } from '@/utils/navigation';

export function SearchResultsScreen({
  query,
  initialTab = 'top',
}: {
  query: string;
  initialTab?: SearchTab;
}) {
  const theme = useTheme();
  const addHistory = useSearchStore((state) => state.addHistory);
  const { notice, show } = useNotice();

  // Opening a shared link counts as a search, unless history is paused.
  useEffect(() => {
    if (query.trim()) addHistory(query.trim());
  }, [addHistory, query]);

  const share = async () => {
    await Clipboard.setStringAsync(searchLink(query));
    show('Link copied');
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/search')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.query, { color: theme.text }]} numberOfLines={1}>
          {query}
        </Text>
        <Pressable
          onPress={() => void share()}
          style={styles.shareButton}
          accessibilityRole="button"
          accessibilityLabel="Share search link">
          <Text style={[styles.shareText, { color: theme.accent }]}>Share</Text>
        </Pressable>
      </View>

      <SearchResultsView query={query} initialTab={initialTab} />
      <Notice message={notice} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  query: { flex: 1, fontSize: 17, fontWeight: '700', paddingHorizontal: 4 },
  shareButton: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  shareText: { fontSize: 15, fontWeight: '600' },
});

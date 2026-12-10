/**
 * Search results — /search/:query
 *
 * Deep links: instaclone://search/travel
 *             https://instaclone.app/search/travel
 *
 * A fixed query with the same five tabs as the live search, plus Share, which
 * copies `https://instaclone.app/search/travel`. Share is the point of this
 * screen: one link that opens the same answer on the web or in the app.
 *
 * `data/mockSearch.ts` is not used here directly; the body is
 * `components/search/SearchResultsScreen.tsx`.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { SearchResultsScreen } from '@/components/search/SearchResultsScreen';

export default function SearchResultsRoute() {
  const { query } = useLocalSearchParams<{ query?: string }>();
  const theme = useTheme();
  const value = typeof query === 'string' ? query : '';

  if (!value.trim()) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <Text style={[styles.empty, { color: theme.textMuted }]}>Type something to search.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <SearchResultsScreen query={value} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: { padding: 24, textAlign: 'center', fontSize: 14 },
});

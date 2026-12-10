/**
 * Search → Accounts — /search/users/:query
 *
 * Deep link: instaclone://search/users/maya
 *
 * The same results page as `/search/:query`, with the Accounts tab open. It is
 * a real route so the link works on a cold start, not a tab that only exists
 * inside another screen.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { SearchResultsScreen } from '@/components/search/SearchResultsScreen';

export default function SearchUsersRoute() {
  const { query } = useLocalSearchParams<{ query?: string }>();
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <SearchResultsScreen
        query={typeof query === 'string' ? query : ''}
        initialTab="accounts"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });

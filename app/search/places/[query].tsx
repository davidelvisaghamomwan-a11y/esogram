/**
 * Search → Places — /search/places/:query
 *
 * Deep link: instaclone://search/places/lisbon
 *
 * `/search/places/lisbon` opens the results page with the Places tab selected.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { SearchResultsScreen } from '@/components/search/SearchResultsScreen';

export default function SearchPlacesRoute() {
  const { query } = useLocalSearchParams<{ query?: string }>();
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <SearchResultsScreen query={typeof query === 'string' ? query : ''} initialTab="places" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });

/**
 * Search → Audio — /search/audio/:query
 *
 * Deep link: instaclone://search/audio/night
 *
 * `/search/audio/night` opens the results page with the Audio tab selected.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { SearchResultsScreen } from '@/components/search/SearchResultsScreen';

export default function SearchAudioRoute() {
  const { query } = useLocalSearchParams<{ query?: string }>();
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <SearchResultsScreen query={typeof query === 'string' ? query : ''} initialTab="audio" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });

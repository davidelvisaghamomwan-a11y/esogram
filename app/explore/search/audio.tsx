/**
 * Search → Audio — /explore/search/audio?q=night
 *
 * Deep links: esogram://explore/search/audio
 *             https://esogram.app/explore/search/audio?q=night
 */
import { useLocalSearchParams } from 'expo-router';
import { DiscoverSearchScreen } from '@/components/discover/DiscoverSearchScreen';

export default function SearchAudioRoute() {
  const params = useLocalSearchParams<{ q?: string }>();
  return (
    <DiscoverSearchScreen
      initialQuery={typeof params.q === 'string' ? params.q : ''}
      initialTab="audio"
    />
  );
}

/**
 * Search → Places — /explore/search/places?q=naples
 *
 * Deep links: esogram://explore/search/places
 *             https://esogram.app/explore/search/places?q=naples
 */
import { useLocalSearchParams } from 'expo-router';
import { DiscoverSearchScreen } from '@/components/discover/DiscoverSearchScreen';

export default function SearchPlacesRoute() {
  const params = useLocalSearchParams<{ q?: string }>();
  return (
    <DiscoverSearchScreen
      initialQuery={typeof params.q === 'string' ? params.q : ''}
      initialTab="places"
    />
  );
}

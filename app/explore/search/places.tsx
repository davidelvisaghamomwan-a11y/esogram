/**
 * Search → Places — /explore/search/places?q=naples
 *
 * Deep links: instaclone://explore/search/places
 *             https://instaclone.app/explore/search/places?q=naples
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

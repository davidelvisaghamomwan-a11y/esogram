/**
 * Search → Places — /explore/search/places?q=naples
 *
 * Deep links: esogram://explore/search/places
 *             https://esogram.app/explore/search/places?q=naples
 */
import { useLocalSearchParams } from 'expo-router';
import { ExploreScreen } from '@/screens/ExploreScreen';

export default function SearchPlacesRoute() {
  const params = useLocalSearchParams<{ q?: string }>();
  return (
    <ExploreScreen
      initialQuery={typeof params.q === 'string' ? params.q : ''}
      initialFilter="Places"
    />
  );
}

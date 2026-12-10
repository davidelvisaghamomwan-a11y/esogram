/**
 * Search → Accounts — /explore/search/people?q=alex
 *
 * Deep links: instaclone://explore/search/people
 *             https://instaclone.app/explore/search/people?q=alex
 *
 * The full account list, with Follow, instead of the three-row shelf in Top.
 * A real route, so the link works from a cold start.
 */
import { useLocalSearchParams } from 'expo-router';
import { DiscoverSearchScreen } from '@/components/discover/DiscoverSearchScreen';

export default function SearchPeopleRoute() {
  const params = useLocalSearchParams<{ q?: string }>();
  return (
    <DiscoverSearchScreen
      initialQuery={typeof params.q === 'string' ? params.q : ''}
      initialTab="accounts"
    />
  );
}

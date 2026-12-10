/**
 * Search → Tags — /explore/search/tags?q=napoli
 *
 * Deep links: instaclone://explore/search/tags
 *             https://instaclone.app/explore/search/tags?q=napoli
 */
import { useLocalSearchParams } from 'expo-router';
import { DiscoverSearchScreen } from '@/components/discover/DiscoverSearchScreen';

export default function SearchTagsRoute() {
  const params = useLocalSearchParams<{ q?: string }>();
  return (
    <DiscoverSearchScreen
      initialQuery={typeof params.q === 'string' ? params.q : ''}
      initialTab="tags"
    />
  );
}

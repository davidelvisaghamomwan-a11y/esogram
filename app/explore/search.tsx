import { useLocalSearchParams } from 'expo-router';
import { ExploreScreen } from '@/screens/ExploreScreen';
import { DiscoverSearchScreen } from '@/components/discover/DiscoverSearchScreen';
import { isDiscoverTab } from '@/components/discover/SearchTabs';
import { ExploreRoute } from '@/screens/ExploreRoute';

export default function ExploreSearchRoute() {
  const params = useLocalSearchParams<{ tab?: string; q?: string }>();
  const query = typeof params.q === 'string' ? params.q : '';
  if (isDiscoverTab(params.tab)) return <DiscoverSearchScreen initialQuery={query} initialTab={params.tab} />;
  return query ? <ExploreRoute initialQuery={query} /> : <ExploreScreen />;
}

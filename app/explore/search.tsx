/**
 * Search — /explore/search
 *
 * Deep links: esogram://explore/search
 *             esogram://explore/search?tab=tags
 *             https://esogram.app/explore/search
 *
 * The keyboard opens with the screen. The field is 300 ms ahead of the answer,
 * and the answer is split into five tabs (Top, Accounts, Audio, Tags, Places).
 * The selected tab is part of the URL, so `?tab=tags` opens Tags directly.
 *
 * Sub-links, each a real file route under `app/explore/search/`:
 *   /explore/search/people?q=alex    Accounts only
 *   /explore/search/tags?q=napoli    Tags only
 *   /explore/search/places?q=naples  Places only
 *   /explore/search/audio?q=night    Audio only
 *
 * The body lives in `components/discover/DiscoverSearchScreen.tsx`, shared with
 * those four pages, so a tab never has two behaviours.
 */
import { useLocalSearchParams } from 'expo-router';
import { ExploreScreen } from '@/screens/ExploreScreen';
import { DiscoverSearchScreen } from '@/components/discover/DiscoverSearchScreen';
import { isDiscoverTab } from '@/components/discover/SearchTabs';

export default function ExploreSearchRoute() {
  const params = useLocalSearchParams<{ tab?: string; q?: string }>();
  if (!params.tab && !params.q) return <ExploreScreen />;
  return (
    <DiscoverSearchScreen
      initialQuery={typeof params.q === 'string' ? params.q : ''}
      initialTab={isDiscoverTab(params.tab) ? params.tab : 'top'}
    />
  );
}

/**
 * /explore/people — Discover People.
 *
 * Deep links:
 *   esogram://explore/people
 *   https://esogram.app/explore/people
 *
 * Every interaction lives in components/suggested/SuggestedBrowseScreen.tsx:
 * search and recent searches, All/Mutual/New/Popular/Near You/Creators/Artists,
 * follow/request, dismiss + 3 s Undo, long-press actions, pull-to-refresh and
 * infinite scroll.
 */
import { SuggestedBrowseScreen } from '@/components/suggested/SuggestedBrowseScreen';

export default function DiscoverPeopleScreen() {
  return <SuggestedBrowseScreen mode="explore" />;
}

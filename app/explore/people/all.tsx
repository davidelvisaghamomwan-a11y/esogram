/**
 * /explore/people/all — the full Discover People list.
 *
 * Deep links:
 *   instaclone://explore/people/all
 *   https://instaclone.app/explore/people/all
 *
 * It uses the same browse screen as /explore/people, so the filters and the
 * follow/dismiss behaviour stay identical.
 */
import { SuggestedBrowseScreen } from '@/components/suggested/SuggestedBrowseScreen';

export default function AllSuggestedPeopleScreen() {
  return <SuggestedBrowseScreen mode="all" />;
}

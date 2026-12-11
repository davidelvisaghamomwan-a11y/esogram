/**
 * /profile/:username/suggested — Suggested, filtered to similar accounts.
 *
 * Deep links:
 *   esogram://profile/alex_travels/suggested
 *   https://esogram.app/profile/alex_travels/suggested
 *
 * The profile section shows the same filtered cards under the bio and links
 * here through See All.
 */
import { SuggestedBrowseScreen } from '@/components/suggested/SuggestedBrowseScreen';

export default function ProfileSuggestedScreen() {
  return <SuggestedBrowseScreen mode="profile" />;
}

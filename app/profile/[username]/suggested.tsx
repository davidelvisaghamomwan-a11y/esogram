/**
 * /profile/:username/suggested — Suggested, filtered to similar accounts.
 *
 * Deep links:
 *   instaclone://profile/alex_travels/suggested
 *   https://instaclone.app/profile/alex_travels/suggested
 *
 * The profile section shows the same filtered cards under the bio and links
 * here through See All.
 */
import { SuggestedBrowseScreen } from '@/components/suggested/SuggestedBrowseScreen';

export default function ProfileSuggestedScreen() {
  return <SuggestedBrowseScreen mode="profile" />;
}

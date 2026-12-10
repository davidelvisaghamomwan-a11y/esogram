/**
 * /feed/suggested — Suggested for you.
 *
 * Deep links:
 *   instaclone://feed/suggested
 *   https://instaclone.app/feed/suggested
 *
 * The Feed shows the first eight as horizontal 160 px cards after the third
 * post (components/suggested/SuggestedSection.tsx). This route is the full
 * vertical page for a push or a shared link, with the same follow and dismiss
 * behaviour.
 */
import { SuggestedBrowseScreen } from '@/components/suggested/SuggestedBrowseScreen';

export default function FeedSuggestedScreen() {
  return <SuggestedBrowseScreen mode="feed" />;
}

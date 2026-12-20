/**
 * Hand-off from a feed video card to the full-screen Reel player.
 *
 * The Reel opens with the mute choice the feed card shows. Home keeps its
 * posts and exact scroll offset while the player is on top, so Back lands on
 * the same feed card. When the player closes, ReelFeed copies its mute choice
 * back into the feed store.
 */
import { preserveHomeFeedOnReturn } from '@/lib/suggestedReels';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useReelsStore } from '@/store/reelsStore';

export function prepareFeedReelOpen(): void {
  preserveHomeFeedOnReturn();
  useReelsStore.getState().setMuted(useFeedVideoStore.getState().isMutedGlobal);
}

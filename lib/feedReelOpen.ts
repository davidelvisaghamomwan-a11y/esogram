/**
 * Hand-off from a feed video card to the full-screen Reel player.
 *
 * Home keeps its posts and exact scroll offset while the player is on top, so
 * Back lands on the same feed card. Reels keep their own session mute choice
 * and start with sound on; the feed's mute setting never mutes a Reel.
 */
import { preserveHomeFeedOnReturn } from '@/lib/suggestedReels';

export function prepareFeedReelOpen(): void {
  preserveHomeFeedOnReturn();
}

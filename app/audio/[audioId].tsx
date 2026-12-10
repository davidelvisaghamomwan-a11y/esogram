/**
 * /audio/:audioId — the older audio path.
 *
 * The screen lives at `/reels/audio/:audioId`; this file re-exports it so both
 * deep links open the same page instead of keeping two copies.
 */
export { default } from '../reels/audio/[audioId]';

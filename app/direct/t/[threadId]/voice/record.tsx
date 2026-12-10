/**
 * Start a recording from a link.
 *
 * Route: /direct/t/:threadId/voice/record
 * Deep links:
 *   instaclone://direct/t/123/voice/record
 *   https://instaclone.app/direct/t/123/voice/record
 *
 * It opens the chat with `?record=true`, and the composer starts the recorder
 * on mount. The recording bar then owns the screen: slide to cancel, slide up
 * to lock, release to send.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function RecordVoiceRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <Redirect href={`/direct/t/${String(threadId)}?record=true`} />;
}

/**
 * Create a poll.
 *
 * Route: /direct/t/:threadId/poll/create
 * Deep links:
 *   instaclone://direct/t/123/poll/create
 *   https://instaclone.app/direct/t/123/poll/create
 */
import { useLocalSearchParams } from 'expo-router';
import { PollCreateScreen } from '@/components/dm/polls/CreateScreens';

export default function PollCreateRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <PollCreateScreen threadId={String(threadId)} />;
}

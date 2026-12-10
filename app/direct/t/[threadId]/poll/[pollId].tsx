/**
 * Poll detail.
 *
 * Route: /direct/t/:threadId/poll/:pollId
 * Deep links:
 *   instaclone://direct/t/123/poll/456
 *   https://instaclone.app/direct/t/123/poll/456
 */
import { useLocalSearchParams } from 'expo-router';
import { PollDetailScreen } from '@/components/dm/polls/DetailScreens';

export default function PollDetailRoute() {
  const { pollId } = useLocalSearchParams<{ pollId: string }>();
  return <PollDetailScreen pollId={String(pollId)} />;
}

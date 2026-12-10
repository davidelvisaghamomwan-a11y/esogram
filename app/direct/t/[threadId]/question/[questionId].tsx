/**
 * Question detail.
 *
 * Route: /direct/t/:threadId/question/:questionId
 * Deep links:
 *   instaclone://direct/t/123/question/456
 *   https://instaclone.app/direct/t/123/question/456
 */
import { useLocalSearchParams } from 'expo-router';
import { QuestionDetailScreen } from '@/components/dm/polls/DetailScreens';

export default function QuestionDetailRoute() {
  const { questionId } = useLocalSearchParams<{ questionId: string }>();
  return <QuestionDetailScreen questionId={String(questionId)} />;
}

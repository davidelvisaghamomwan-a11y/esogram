/**
 * Create a quiz.
 *
 * Route: /direct/t/:threadId/quiz/create
 * Deep links:
 *   instaclone://direct/t/123/quiz/create
 *   https://instaclone.app/direct/t/123/quiz/create
 */
import { useLocalSearchParams } from 'expo-router';
import { QuizCreateScreen } from '@/components/dm/polls/CreateScreens';

export default function QuizCreateRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <QuizCreateScreen threadId={String(threadId)} />;
}

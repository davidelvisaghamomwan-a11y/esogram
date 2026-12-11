/**
 * Quiz detail and leaderboard.
 *
 * Route: /direct/t/:threadId/quiz/:quizId
 * Deep links:
 *   esogram://direct/t/123/quiz/456
 *   https://esogram.app/direct/t/123/quiz/456
 */
import { useLocalSearchParams } from 'expo-router';
import { QuizDetailScreen } from '@/components/dm/polls/DetailScreens';

export default function QuizDetailRoute() {
  const { quizId } = useLocalSearchParams<{ quizId: string }>();
  return <QuizDetailScreen quizId={String(quizId)} />;
}

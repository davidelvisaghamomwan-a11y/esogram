/**
 * Ask a question.
 *
 * Route: /direct/t/:threadId/question/create
 * Deep links:
 *   esogram://direct/t/123/question/create
 *   https://esogram.app/direct/t/123/question/create
 */
import { useLocalSearchParams } from 'expo-router';
import { QuestionCreateScreen } from '@/components/dm/polls/CreateScreens';

export default function QuestionCreateRoute() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <QuestionCreateScreen threadId={String(threadId)} />;
}

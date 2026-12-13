import { useLocalSearchParams } from 'expo-router';
import { AddLocationStoryScreen } from '@/screens/AddLocationStoryScreen';
export default function AddLocationStoryRoute() {
  const { session } = useLocalSearchParams<{ session?: string }>();
  return <AddLocationStoryScreen sessionId={typeof session === 'string' ? session : ''} />;
}

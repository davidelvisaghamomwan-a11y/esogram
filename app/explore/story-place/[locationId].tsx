import { useLocalSearchParams } from 'expo-router';
import { PlaceFeedScreen } from '@/screens/DiscoveryPlaceFeedScreen';
export default function StoryPlaceRoute() {
  const { locationId } = useLocalSearchParams<{ locationId?: string }>();
  return <PlaceFeedScreen locationId={typeof locationId === 'string' ? locationId : ''} />;
}

import { Redirect, useLocalSearchParams } from 'expo-router';

export default function LiveRoomScreen() {
  const { liveId } = useLocalSearchParams<{ liveId?: string }>();
  return <Redirect href={{ pathname: '/live', params: typeof liveId === 'string' ? { watch: liveId } : {} }} />;
}

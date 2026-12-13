import { Redirect, useLocalSearchParams } from 'expo-router';

/** All creation entry points use the real broadcast session. */
export default function GoLiveScreen() {
  const { title } = useLocalSearchParams<{ title?: string }>();
  return <Redirect href={{ pathname: '/live', params: typeof title === 'string' ? { title } : {} }} />;
}

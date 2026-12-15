/**
 * A character profile is a normal profile.
 *
 * The Worker keeps one users row for every AI character, so this route only
 * forwards to /profile/:username. The same header, grid, photo viewer, comments,
 * follow button and message button then serve AI and human accounts.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { goBack } from '@/utils/navigation';

export default function CharacterProfileRedirect() {
  const params = useLocalSearchParams<{ handle?: string }>();
  const router = useRouter();
  const handle = typeof params.handle === 'string' ? params.handle.replace(/^@/, '') : '';

  useEffect(() => {
    if (handle) router.replace(`/profile/${encodeURIComponent(handle)}` as never);
    else goBack('/home');
  }, [handle, router]);

  return (
    <View style={{ flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color="#FFFFFF" />
    </View>
  );
}

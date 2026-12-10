/**
 * Video call — instaclone://direct/t/:threadId/call/video
 * https://instaclone.app/direct/t/123/call/video
 *
 * Black call stage: full-screen remote video, 120x180 draggable self view,
 * camera / flip / effects / share / add person / End.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { CallStage } from '@/components/dm/CallStage';

export default function VideoCallScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';

  return (
    <View style={styles.screen}>
      <CallStage threadId={threadId} mode="video" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
});

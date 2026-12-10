/**
 * Audio call — instaclone://direct/t/:threadId/call/audio
 * https://instaclone.app/direct/t/123/call/audio
 *
 * White call stage: avatar, name, timer, mute / speaker / keypad / add person /
 * switch to video / End. The call store writes the chat bubble and history.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { CallStage } from '@/components/dm/CallStage';

export default function AudioCallScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';

  return (
    <View style={styles.screen}>
      <CallStage threadId={threadId} mode="audio" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
});

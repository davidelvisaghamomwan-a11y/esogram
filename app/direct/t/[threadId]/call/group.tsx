/**
 * Group video call — instaclone://direct/t/:threadId/call/group
 *
 * Up to four tiles in a 2x2 grid. Add person fills an empty tile; Mute All is
 * in the control row. The same call store carries participants across screens.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { CallStage } from '@/components/dm/CallStage';

export default function GroupCallScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';

  return (
    <View style={styles.screen}>
      <CallStage threadId={threadId} mode="group" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
});

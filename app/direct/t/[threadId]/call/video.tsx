/**
 * Video call — instaclone://direct/t/:threadId/call/video
 *
 * Same stage as the audio screen with the camera toggles on. Hanging up writes
 * a video call message into the thread.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { CallStage } from '@/components/dm/CallStage';
import { EmptyDm } from '@/components/dm/ui';
import { go } from '@/utils/navigation';

export default function VideoCallScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const thread = useDmStore((state) => state.threads.find((item) => item.id === threadId));
  const send = useDmStore((state) => state.send);

  if (!thread) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <EmptyDm title="Call not available" actionLabel="Open inbox" onAction={() => go('/direct/inbox')} />
      </SafeAreaView>
    );
  }

  const other = thread.members.find((member) => member !== me) ?? me;
  const name = thread.nickname || thread.title || other;

  return (
    <View style={styles.screen}>
      <CallStage
        thread={thread}
        name={name}
        mode="video"
        onHangUp={(ms) => {
          if (!thread) return;
          send(thread.id, {
            kind: 'call',
            call: { type: 'video', status: ms > 0 ? 'ended' : 'missed', durationMs: ms || undefined },
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0B12' },
});

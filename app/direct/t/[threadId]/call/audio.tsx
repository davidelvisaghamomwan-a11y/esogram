/**
 * Audio call — instaclone://direct/t/:threadId/call/audio
 *
 * The call stage is shared with the video screen. Hanging up writes a call
 * message into the thread, so the chat shows "Audio call · 2:14" or "Missed
 * audio call" when you go back.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { CallStage } from '@/components/dm/CallStage';
import { EmptyDm } from '@/components/dm/ui';
import { go } from '@/utils/navigation';

export default function AudioCallScreen() {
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
        mode="audio"
        onHangUp={(ms) => {
          if (!thread) return;
          send(thread.id, {
            kind: 'call',
            call: { type: 'audio', status: ms > 0 ? 'ended' : 'missed', durationMs: ms || undefined },
          });
        }}
      />
      <Text style={styles.hidden} accessibilityElementsHidden>
        Audio call
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0B12' },
  hidden: { height: 0, opacity: 0 },
});

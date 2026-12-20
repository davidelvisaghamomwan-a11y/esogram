/**
 * Floating mini call bar.
 *
 * When a call is connected and the user goes back to a chat or the inbox, this
 * bar keeps the call one tap away. It reads the same store as the call stage.
 * The real app would use CallKit / a foreground service for the OS-level
 * background card; Expo Go cannot keep a socket call alive in the background.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { callDuration } from '@/lib/mockCalls';
import { callSeconds, useCallStore } from '@/store/callStore';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';

export function ActiveCallBar({ threadId }: { threadId?: string }) {
  const call = useCallStore((state) => state.currentCall);
  const endCall = useCallStore((state) => state.endCall);
  const users = useProfileStore((state) => state.users);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (call?.status !== 'connected') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [call?.status]);

  if (!call || call.status !== 'connected') return null;
  if (threadId && call.threadId !== threadId) return null;

  const avatar = users[call.username]?.avatar ?? call.avatarUrl;
  const path =
    call.type === 'audio'
      ? `/direct/t/${call.threadId}/call/audio`
      : call.type === 'group'
        ? `/direct/t/${call.threadId}/call/group`
        : `/direct/t/${call.threadId}/call/video`;

  return (
    <Pressable
      onPress={() => go(path)}
      style={styles.bar}
      accessibilityRole="button"
      accessibilityLabel={`Return to ${call.type} call with ${call.username}`}>
      <Image source={{ uri: avatar }} style={styles.avatar} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>
          {call.type === 'audio' ? 'Audio call' : 'Video call'}
        </Text>
        <Text style={styles.timer}>{callDuration(callSeconds(call, now))} · Connected</Text>
      </View>
      <Pressable
        onPress={() => endCall('ended')}
        style={styles.end}
        accessibilityRole="button"
        accessibilityLabel="End call">
        <Ionicons name="call" size={17} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#1C1C1E',
  },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#333333' },
  title: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  timer: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 2 },
  end: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FF3040', alignItems: 'center', justifyContent: 'center' },
});

/**
 * Incoming call — instaclone://direct/call/incoming/:callId
 * https://instaclone.app/direct/call/incoming/456
 *
 * Full-screen ring with Accept (green) and Decline (red), Remind me later and
 * Message. An active call makes this call "Busy" and auto-declines it.
 *
 * Ringtone uses the same expo-audio module as the rest of the app; the
 * notification tap arrives from `lib/calls/notifications.ts`.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CALL_RINGTONE_URL,
  demoIncomingCall,
  type Call,
} from '@/lib/mockCalls';
import { scheduleCallReminder } from '@/lib/calls/notifications';
import { hasActiveCall, useCallStore } from '@/store/callStore';
import { useProfileStore } from '@/store/profileStore';
import { Sheet } from '@/components/profile/ui';

export default function IncomingCallScreen() {
  const params = useLocalSearchParams<{ callId?: string }>();
  const callId = typeof params.callId === 'string' ? params.callId : '456';
  const router = useRouter();
  const current = useCallStore((state) => state.currentCall);
  const receiveIncoming = useCallStore((state) => state.receiveIncoming);
  const acceptCall = useCallStore((state) => state.acceptCall);
  const declineCall = useCallStore((state) => state.declineCall);
  const snoozeIncoming = useCallStore((state) => state.snoozeIncoming);
  const vibrationOn = useCallStore((state) => state.settings.vibration);
  const users = useProfileStore((state) => state.users);

  const demo = demoIncomingCall(callId);
  const call: Call = current?.id === callId ? current : demo;
  const displayName =
    users[call.username]?.displayName ?? call.username;
  const avatar = users[call.username]?.avatar ?? call.avatarUrl;

  const [mode, setMode] = useState<'ringing' | 'busy' | 'blocked'>('ringing');
  const [quickReplies, setQuickReplies] = useState(false);
  const [snoozed, setSnoozed] = useState(false);
  const pulse = useRef(new Animated.Value(1)).current;
  const entrance = useRef(new Animated.Value(0)).current;
  const player = useAudioPlayer(CALL_RINGTONE_URL);
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const busy = hasActiveCall({ currentCall: current }) && current?.id !== callId;
    if (busy) {
      const result = receiveIncoming(call);
      setMode(result === 'blocked' ? 'blocked' : 'busy');
      return;
    }
    if (current?.id === callId) return;
    const result = receiveIncoming(call);
    setMode(result);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId]);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    player.loop = true;
    player.play();
    if (vibrationOn && Platform.OS !== 'web') {
      Vibration.vibrate([0, 800, 500, 800], true);
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.08, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    Animated.spring(entrance, {
      toValue: 1,
      useNativeDriver: true,
      friction: 9,
      tension: 65,
    }).start();
    return () => {
      loop.stop();
      player.pause();
      Vibration.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode === 'ringing') return;
    player.pause();
    Vibration.cancel();
  }, [mode, player]);

  useEffect(() => {
    if (mode !== 'busy' && mode !== 'blocked') return;
    const timer = setTimeout(() => {
      if (mode === 'busy') declineCall(call.id);
      router.replace(`/direct/t/${call.threadId}` as never);
    }, 1800);
    return () => clearTimeout(timer);
  }, [call.id, call.threadId, declineCall, mode, router]);

  const stopAndGo = (after: () => void) => {
    player.pause();
    Vibration.cancel();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    after();
  };

  const accept = () => {
    stopAndGo(() => {
      acceptCall(call.id);
      const path =
        call.type === 'audio'
          ? `/direct/t/${call.threadId}/call/audio`
          : call.type === 'group'
            ? `/direct/t/${call.threadId}/call/group`
            : `/direct/t/${call.threadId}/call/video`;
      router.replace(path as never);
    });
  };

  const decline = () => {
    stopAndGo(() => {
      declineCall(call.id);
      router.replace(`/direct/t/${call.threadId}` as never);
    });
  };

  const remind = async () => {
    await scheduleCallReminder(call);
    snoozeIncoming(call);
    setSnoozed(true);
    player.pause();
    Vibration.cancel();
    setTimeout(() => router.replace(`/direct/t/${call.threadId}` as never), 700);
  };

  const reply = (text: string) => {
    setQuickReplies(false);
    stopAndGo(() => {
      declineCall(call.id);
      router.replace(
        `/direct/t/${call.threadId}?callReply=${encodeURIComponent(text)}` as never
      );
    });
  };

  const dark = call.type !== 'audio';
  const videoWidth = 120;

  if (mode === 'busy' || mode === 'blocked') {
    return (
      <SafeAreaView style={[styles.screen, dark ? styles.dark : styles.light]}>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <View style={styles.busyWrap}>
          <Ionicons
            name={mode === 'blocked' ? 'ban-outline' : 'call-outline'}
            size={48}
            color={dark ? '#FFFFFF' : '#000000'}
          />
          <Text style={[styles.busyTitle, { color: dark ? '#FFFFFF' : '#000000' }]}>
            {mode === 'blocked' ? 'User unavailable' : 'Busy'}
          </Text>
          <Text style={[styles.busyText, { color: dark ? 'rgba(255,255,255,0.65)' : '#737373' }]}>
            {mode === 'blocked'
              ? 'This account cannot call you.'
              : 'You are already on another call. This call was declined.'}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, dark ? styles.dark : styles.light]} edges={['top', 'bottom']}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {dark ? (
        <View style={StyleSheet.absoluteFill}>
          <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <View style={styles.backdrop} />
        </View>
      ) : null}

      <View style={styles.top}>
        <Text style={[styles.topLabel, { color: dark ? 'rgba(255,255,255,0.7)' : '#737373' }]}>
          {call.type === 'audio' ? 'AUDIO CALL' : call.type === 'group' ? 'GROUP VIDEO CALL' : 'VIDEO CALL'}
        </Text>
        <Text style={[styles.encrypted, { color: dark ? 'rgba(255,255,255,0.55)' : '#8E8E8E' }]}>
          End-to-end encrypted
        </Text>
      </View>

      <Animated.View
        style={[
          styles.center,
          {
            opacity: entrance,
            transform: [
              { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) },
            ],
          },
        ]}>
        <Animated.View style={{ transform: [{ scale: pulse }] }}>
          <View style={[styles.ring, { borderColor: dark ? 'rgba(255,255,255,0.45)' : '#DBDBDB' }]}>
            <Image source={{ uri: avatar }} style={[styles.avatar, { width: videoWidth, height: videoWidth }]} />
          </View>
        </Animated.View>
        <Text style={[styles.name, { color: dark ? '#FFFFFF' : '#000000' }]}>{displayName}</Text>
        <Text style={[styles.sub, { color: dark ? 'rgba(255,255,255,0.72)' : '#737373' }]}>
          Incoming {call.type === 'audio' ? 'Audio' : 'Video'} Call
        </Text>
        <Text style={[styles.handle, { color: dark ? 'rgba(255,255,255,0.5)' : '#8E8E8E' }]}>
          @{call.username}
        </Text>
      </Animated.View>

      <Animated.View
        style={[
          styles.actions,
          {
            opacity: entrance,
            transform: [
              { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) },
            ],
          },
        ]}>
        <View style={styles.actionRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setQuickReplies(true);
            }}
            style={styles.smallAction}
            accessibilityRole="button"
            accessibilityLabel="Reply with a message">
            <View style={[styles.smallCircle, { backgroundColor: dark ? 'rgba(255,255,255,0.18)' : '#EFEFEF' }]}>
              <Ionicons name="chatbubble-outline" size={21} color={dark ? '#FFFFFF' : '#000000'} />
            </View>
            <Text style={[styles.smallLabel, { color: dark ? '#FFFFFF' : '#000000' }]}>Message</Text>
          </Pressable>

          <View style={styles.mainPair}>
            <Pressable
              onPress={decline}
              style={[styles.mainButton, { backgroundColor: '#FF3040' }]}
              accessibilityRole="button"
              accessibilityLabel="Decline call">
              <Ionicons name="call" size={30} color="#FFFFFF" style={styles.hangup} />
            </Pressable>
            <Pressable
              onPress={accept}
              style={[styles.mainButton, { backgroundColor: '#00D400' }]}
              accessibilityRole="button"
              accessibilityLabel="Accept call">
              <Ionicons name={call.type === 'audio' ? 'call' : 'videocam'} size={29} color="#FFFFFF" />
            </Pressable>
          </View>

          <Pressable
            onPress={() => void remind()}
            style={styles.smallAction}
            accessibilityRole="button"
            accessibilityLabel="Remind me later">
            <View style={[styles.smallCircle, { backgroundColor: dark ? 'rgba(255,255,255,0.18)' : '#EFEFEF' }]}>
              <Ionicons name="alarm-outline" size={21} color={dark ? '#FFFFFF' : '#000000'} />
            </View>
            <Text style={[styles.smallLabel, { color: dark ? '#FFFFFF' : '#000000' }]}>
              {snoozed ? 'Snoozed' : 'Remind me'}
            </Text>
          </Pressable>
        </View>
        <Text style={[styles.hint, { color: dark ? 'rgba(255,255,255,0.55)' : '#8E8E8E' }]}>
          {snoozed ? 'We will remind you in 10 minutes' : 'Accept or decline to continue'}
        </Text>
      </Animated.View>

      <Sheet visible={quickReplies} onClose={() => setQuickReplies(false)} title="Quick replies">
        {["Can't talk now", 'Call you later', 'Call me back in 10'].map((text) => (
          <Pressable
            key={text}
            onPress={() => reply(text)}
            style={styles.replyRow}
            accessibilityRole="button"
            accessibilityLabel={text}>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color="#0095F6" />
            <Text style={styles.replyText}>{text}</Text>
            <Ionicons name="chevron-forward" size={18} color="#737373" />
          </Pressable>
        ))}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  dark: { backgroundColor: '#000000' },
  light: { backgroundColor: '#FFFFFF' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  top: { alignItems: 'center', paddingTop: 10, gap: 4 },
  topLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  encrypted: { fontSize: 11 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24 },
  ring: { width: 140, height: 140, borderRadius: 70, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  avatar: { borderRadius: 120, backgroundColor: '#262626' },
  name: { fontSize: 20, fontWeight: '700', marginTop: 12, textAlign: 'center' },
  sub: { fontSize: 14, marginTop: 2 },
  handle: { fontSize: 12 },
  actions: { paddingHorizontal: 20, paddingBottom: 18 },
  actionRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  mainPair: { flexDirection: 'row', gap: 34 },
  mainButton: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  smallAction: { width: 78, alignItems: 'center', gap: 6 },
  smallCircle: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  smallLabel: { fontSize: 11, textAlign: 'center' },
  hangup: { transform: [{ rotate: '135deg' }] },
  hint: { fontSize: 11, textAlign: 'center', marginTop: 18 },
  busyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 30 },
  busyTitle: { fontSize: 22, fontWeight: '700' },
  busyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DBDBDB' },
  replyText: { flex: 1, color: '#000000', fontSize: 15 },
});

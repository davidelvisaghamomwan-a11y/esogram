/**
 * Audio and video call screens.
 *
 * There is no WebRTC backend yet, so this stage simulates the connection:
 * "Ringing" for a moment, then a live timer. Hanging up writes a call message
 * into the thread, which is the part the rest of the app depends on. The
 * buttons are real toggles (mute, speaker, camera, flip) and every one has a
 * visible on/off state, so the screen never has a dead control.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import type { DmThread } from '@/lib/dmData';
import { duration } from '@/lib/dm/format';
import { useProfileStore } from '@/store/profileStore';
import { GroupAvatar, PersonAvatar } from '@/components/dm/ui';
import { go, goBack } from '@/utils/navigation';

export function CallStage({
  thread,
  name,
  mode,
  onHangUp,
}: {
  thread: DmThread;
  name: string;
  mode: 'audio' | 'video';
  /** Called when the call ends, with how long it lasted. */
  onHangUp: (durationMs: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const [connected, setConnected] = useState(false);
  const [ended, setEnded] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(mode === 'video');
  const [cameraOn, setCameraOn] = useState(true);
  const [front, setFront] = useState(true);
  const pulse = useRef(new Animated.Value(1)).current;
  const avatarSize = Math.round(Math.min(132, height * 0.18));

  const other = thread.members.find((member) => member !== me) ?? me;
  const photo = users[other]?.avatar;

  useEffect(() => {
    const ring = setTimeout(() => setConnected(true), 1900);
    return () => clearTimeout(ring);
  }, []);

  useEffect(() => {
    if (!connected || ended) return undefined;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [connected, ended]);

  useEffect(() => {
    if (!connected) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 1100, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [connected, pulse]);

  const hangUp = () => {
    if (ended) return;
    setEnded(true);
    onHangUp(seconds * 1000);
    // The call message is written first, so the chat shows it when Back lands.
    setTimeout(() => goBack('/direct/inbox'), 650);
  };

  return (
    <View style={[styles.screen, { backgroundColor: '#0B0B12', paddingTop: insets.top }]}>
      {mode === 'video' ? (
        <View style={StyleSheet.absoluteFill}>
          {photo ? (
            <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : null}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6, 8, 16, 0.72)' }]} />
        </View>
      ) : null}

      <View style={[styles.topBar, { paddingTop: 8 }]}>
        <Pressable
          onPress={hangUp}
          style={styles.topButton}
          accessibilityRole="button"
          accessibilityLabel="Minimise call">
          <Ionicons name="chevron-down" size={28} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.encryption}>End-to-end encrypted</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.center}>
        <Animated.View style={{ transform: [{ scale: connected && !ended ? pulse : 1 }] }}>
          {thread.kind === 'group' ? (
            <GroupAvatar thread={thread} size={avatarSize} />
          ) : (
            <PersonAvatar username={other} size={avatarSize} />
          )}
        </Animated.View>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.status}>
          {ended
            ? 'Call ended'
            : connected
              ? duration(seconds * 1000)
              : mode === 'video'
                ? 'Video calling…'
                : 'Ringing…'}
        </Text>
        {thread.kind === 'group' ? (
          <Text style={styles.members}>{thread.members.length} people</Text>
        ) : null}
      </View>

      {mode === 'video' && cameraOn ? (
        <View style={[styles.selfTile, { bottom: insets.bottom + 210 }]}>
          <PersonAvatar username={me} size={76} />
          <Text style={styles.selfLabel}>You</Text>
        </View>
      ) : null}

      <View style={[styles.controls, { paddingBottom: insets.bottom + 26 }]}>
        <View style={styles.controlRow}>
          <CallControl
            icon={muted ? 'mic-off' : 'mic'}
            label={muted ? 'Unmute' : 'Mute'}
            active={muted}
            onPress={() => setMuted((value) => !value)}
          />
          <CallControl
            icon={speaker ? 'volume-high' : 'volume-medium'}
            label={speaker ? 'Speaker' : 'Phone'}
            active={speaker}
            onPress={() => setSpeaker((value) => !value)}
          />
          {mode === 'video' ? (
            <>
              <CallControl
                icon={cameraOn ? 'videocam' : 'videocam-off'}
                label={cameraOn ? 'Camera on' : 'Camera off'}
                active={!cameraOn}
                onPress={() => setCameraOn((value) => !value)}
              />
              <CallControl
                icon="camera-reverse"
                label={front ? 'Front camera' : 'Back camera'}
                onPress={() => setFront((value) => !value)}
              />
            </>
          ) : (
            <CallControl
              icon="person-add-outline"
              label="Add person"
              onPress={() =>
                go(`/direct/t/${thread.id}/info`)
              }
            />
          )}
        </View>

        <Pressable
          onPress={hangUp}
          style={[styles.hangUp, { backgroundColor: '#ED4956' }]}
          accessibilityRole="button"
          accessibilityLabel="End call">
          <Ionicons name="call" size={28} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
        </Pressable>
      </View>
    </View>
  );
}

function CallControl({
  icon,
  label,
  active,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.control}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active) }}>
      <View style={[styles.controlCircle, active ? { backgroundColor: '#FFFFFF' } : null]}>
        <Ionicons name={icon} size={24} color={active ? '#0B0B12' : '#FFFFFF'} />
      </View>
      <Text style={styles.controlLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  encryption: { color: 'rgba(255,255,255,0.62)', fontSize: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 24 },
  name: { color: '#FFFFFF', fontSize: 24, fontWeight: '700', marginTop: 14, textAlign: 'center' },
  status: { color: 'rgba(255,255,255,0.7)', fontSize: 14 },
  members: { color: 'rgba(255,255,255,0.5)', fontSize: 12 },
  selfTile: {
    position: 'absolute',
    right: 16,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.12)',
    padding: 8,
    alignItems: 'center',
  },
  selfLabel: { color: '#FFFFFF', fontSize: 11, marginTop: 4 },
  controls: { paddingHorizontal: 24, gap: 28 },
  controlRow: { flexDirection: 'row', justifyContent: 'space-around' },
  control: { alignItems: 'center', gap: 8, width: 74 },
  controlCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 11, textAlign: 'center' },
  hangUp: {
    alignSelf: 'center',
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

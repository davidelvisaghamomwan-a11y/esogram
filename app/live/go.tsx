/**
 * Go live — /live/go
 *
 * Deep link: instaclone://live/go
 *
 * Full-screen camera, black, white controls:
 *   top    X close · "Live" · audience chip (Everyone / Followers)
 *   right  flip camera · flash · beauty filter
 *   bottom title, topic chips, schedule link, viewer count, red Go Live
 *
 * Security and flow:
 *   1. Camera and microphone permissions are asked before the red button
 *      works. A missing permission explains itself and offers Allow.
 *   2. Go Live writes POST /live/start (`liveStore.startLive`), then replaces
 *      this screen with `/live/:liveId?host=1`, so Back cannot return here.
 *   3. The camera is the stream: there is no RTMP server in this build, so the
 *      host sees the device preview and the session keeps a null stream URL.
 *
 * Schedule is the sub-link: /live/schedule, with the title and topic carried
 * over so the date picker starts from what was already typed.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  LIVE,
  LIVE_AUDIENCES,
  LIVE_TOPICS,
  type LiveAudience,
  type LiveTopic,
} from '@/lib/mockLive';
import { useLiveStore } from '@/store/liveStore';
import { useProfileStore } from '@/store/profileStore';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack, goReplace } from '@/utils/navigation';

type Flash = 'off' | 'auto' | 'on';

const FLASH_ORDER: Flash[] = ['off', 'auto', 'on'];
const FLASH_ICON = {
  off: 'flash-off-outline',
  auto: 'flash-outline',
  on: 'flash',
} as const;

export default function GoLiveScreen() {
  const params = useLocalSearchParams<{ title?: string; topic?: string }>();
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const [micPermission, requestMic] = useMicrophonePermissions();
  const me = useProfileStore((state) => state.users[state.me]);
  const startLive = useLiveStore((state) => state.startLive);
  const viewers = useLiveStore((state) => state.viewers);
  const { notice, show } = useNotice();

  const [facing, setFacing] = useState<'back' | 'front'>('front');
  const [flash, setFlash] = useState<Flash>('off');
  const [beauty, setBeauty] = useState(true);
  const [title, setTitle] = useState(typeof params.title === 'string' ? params.title : '');
  const [topic, setTopic] = useState<LiveTopic | null>(
    typeof params.topic === 'string' && (LIVE_TOPICS.some((item) => item.value === params.topic))
      ? (params.topic as LiveTopic)
      : null
  );
  const [audience, setAudience] = useState<LiveAudience>('everyone');
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    // First visit: ask once for both permissions, like Instagram does when the
    // camera opens. A refusal leaves the preview and a short explanation.
    if (cameraPermission && !cameraPermission.granted && cameraPermission.canAskAgain) {
      void requestCamera();
    }
  }, [cameraPermission, requestCamera]);

  const cameraReady = Boolean(cameraPermission?.granted);
  const micReady = Boolean(micPermission?.granted);

  const begin = async () => {
    if (starting) return;
    if (!cameraReady) {
      await requestCamera();
      show('The camera is needed to go live.');
      return;
    }
    if (!micReady) {
      await requestMic();
      show('The microphone is needed so viewers can hear you.');
      return;
    }
    setStarting(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const session = startLive({ title, topic, audience });
    // Replace, so Back does not reopen the preview of a live that is already on.
    goReplace(`/live/${session.id}?host=1`);
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />

      {cameraReady ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing={facing}
          flash={flash}
          mode="video"
          mirror={facing === 'front'}
        />
      ) : (
        <Image source={{ uri: me?.avatar }} style={StyleSheet.absoluteFill} blurRadius={16} />
      )}

      {/* Beauty filter: a soft light veil, because the sensor has no beauty API. */}
      {beauty ? <View pointerEvents="none" style={styles.beauty} /> : null}
      <View pointerEvents="none" style={styles.topScrim} />
      <View pointerEvents="none" style={styles.bottomScrim} />

      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => goBack('/home')}
            style={styles.roundButton}
            accessibilityRole="button"
            accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={LIVE.text} />
          </Pressable>
          <Text style={styles.topTitle}>Live</Text>
          <Pressable
            onPress={() => setAudienceOpen(true)}
            style={styles.audienceChip}
            accessibilityRole="button"
            accessibilityLabel={`Audience: ${audience}`}>
            <Ionicons
              name={audience === 'everyone' ? 'earth-outline' : 'people-outline'}
              size={14}
              color={LIVE.text}
            />
            <Text style={styles.audienceText}>
              {audience === 'everyone' ? 'Everyone' : 'Followers'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={LIVE.text} />
          </Pressable>
        </View>

        <View style={styles.sideControls}>
          <SideButton
            icon="camera-reverse-outline"
            label="Flip camera"
            onPress={() => setFacing((value) => (value === 'back' ? 'front' : 'back'))}
          />
          <SideButton
            icon={FLASH_ICON[flash]}
            label={`Flash ${flash}`}
            active={flash !== 'off'}
            onPress={() => setFlash(FLASH_ORDER[(FLASH_ORDER.indexOf(flash) + 1) % FLASH_ORDER.length])}
          />
          <SideButton
            icon="sparkles-outline"
            label="Beauty filter"
            active={beauty}
            onPress={() => setBeauty((value) => !value)}
          />
        </View>

        <View style={styles.spacer} />

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.bottomPanel}
            showsVerticalScrollIndicator={false}>
            <View style={styles.viewerRow}>
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveBadgeText}>LIVE</Text>
              </View>
              <Text style={styles.viewerText}>
                0 watching · @{me?.username ?? 'you'}
              </Text>
            </View>

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Live title..."
              placeholderTextColor="rgba(255,255,255,0.55)"
              maxLength={80}
              accessibilityLabel="Live title"
              style={styles.titleInput}
            />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topics}>
              {LIVE_TOPICS.map((item) => {
                const active = topic === item.value;
                return (
                  <Pressable
                    key={item.value}
                    onPress={() => setTopic(active ? null : item.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Topic ${item.value}`}
                    style={[styles.topicChip, active ? styles.topicChipActive : null]}>
                    <Ionicons name={item.icon} size={14} color={LIVE.text} />
                    <Text style={styles.topicText}>{item.value}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.bottomRow}>
              <Pressable
                onPress={() =>
                  go(
                    `/live/schedule?title=${encodeURIComponent(title)}${topic ? `&topic=${encodeURIComponent(topic)}` : ''}`
                  )
                }
                style={styles.scheduleButton}
                accessibilityRole="button"
                accessibilityLabel="Schedule this live">
                <Ionicons name="calendar-outline" size={16} color={LIVE.text} />
                <Text style={styles.scheduleText}>Schedule</Text>
              </Pressable>

              <Pressable
                onPress={() => void begin()}
                accessibilityRole="button"
                accessibilityLabel="Go live"
                style={({ pressed }) => [
                  styles.goButton,
                  { opacity: starting ? 0.65 : pressed ? 0.85 : 1 },
                ]}>
                <Text style={styles.goText}>{starting ? 'Starting…' : 'Go Live'}</Text>
              </Pressable>
            </View>

            {!micReady ? (
              <Pressable
                onPress={() => void requestMic()}
                style={styles.permissionRow}
                accessibilityRole="button"
                accessibilityLabel="Allow microphone">
                <Ionicons name="mic-off-outline" size={15} color={LIVE.red} />
                <Text style={styles.permissionText}>
                  Microphone is off. Viewers will not hear you. Tap to allow.
                </Text>
              </Pressable>
            ) : null}
            {!cameraReady ? (
              <Pressable
                onPress={() => void requestCamera()}
                style={styles.permissionRow}
                accessibilityRole="button"
                accessibilityLabel="Allow camera">
                <Ionicons name="videocam-off-outline" size={15} color={LIVE.red} />
                <Text style={styles.permissionText}>Camera is off. Tap to allow the camera.</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <Sheet visible={audienceOpen} onClose={() => setAudienceOpen(false)} title="Who can watch?">
        {LIVE_AUDIENCES.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => {
              setAudience(option.value);
              setAudienceOpen(false);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: audience === option.value }}
            accessibilityLabel={option.label}
            style={styles.sheetRow}>
            <Ionicons name={option.icon} size={22} color="#000000" />
            <View style={styles.sheetBody}>
              <Text style={styles.sheetTitle}>{option.label}</Text>
              <Text style={styles.sheetSubtitle}>{option.body}</Text>
            </View>
            {audience === option.value ? (
              <Ionicons name="checkmark" size={20} color="#000000" />
            ) : null}
          </Pressable>
        ))}
        <Text style={styles.viewerNote}>
          {viewers === 0 ? 'No viewers yet. They join when the live starts.' : `${viewers} watching`}
        </Text>
      </Sheet>

      <Notice message={notice} />
    </View>
  );
}

function SideButton({
  icon,
  label,
  onPress,
  active = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.roundButton, active ? styles.roundButtonActive : null]}>
      <Ionicons name={icon} size={20} color={active ? '#000000' : LIVE.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LIVE.background },
  safe: { flex: 1 },
  beauty: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,236,220,0.14)' },
  topScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 150,
    backgroundColor: 'rgba(0,0,0,0.34)',
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 320,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 6,
  },
  topTitle: { color: LIVE.text, fontSize: 17, fontWeight: '700' },
  roundButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundButtonActive: { backgroundColor: LIVE.text },
  audienceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  audienceText: { color: LIVE.text, fontSize: 13, fontWeight: '600' },
  sideControls: { position: 'absolute', right: 12, top: 90, gap: 10 },
  spacer: { flex: 1 },
  bottomPanel: { paddingHorizontal: 14, paddingBottom: 10, gap: 12 },
  viewerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: LIVE.red,
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: LIVE.text },
  liveBadgeText: { color: LIVE.text, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  viewerText: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  titleInput: {
    color: LIVE.text,
    fontSize: 18,
    fontWeight: '600',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.35)',
    paddingVertical: 8,
  },
  topics: { gap: 8, paddingVertical: 2 },
  topicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.4)',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  topicChipActive: { backgroundColor: LIVE.text, borderColor: LIVE.text },
  topicText: { color: LIVE.text, fontSize: 13, fontWeight: '600' },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4 },
  scheduleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  scheduleText: { color: LIVE.text, fontSize: 14, fontWeight: '600' },
  goButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 8,
    backgroundColor: LIVE.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: { color: LIVE.text, fontSize: 16, fontWeight: '800' },
  permissionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  permissionText: { flex: 1, color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#DBDBDB',
    minHeight: 48,
  },
  sheetBody: { flex: 1 },
  sheetTitle: { fontSize: 16, color: '#000000' },
  sheetSubtitle: { fontSize: 12, color: '#737373', marginTop: 2 },
  viewerNote: { fontSize: 12, color: '#737373', paddingTop: 12 },
});

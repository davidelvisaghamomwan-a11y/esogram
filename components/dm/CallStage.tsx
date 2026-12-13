/**
 * Audio, video and group call stage.
 *
 * Design:
 * - audio: white page, 120 avatar, 20 bold name, grey timer, grey controls;
 * - video: black page, full-screen remote placeholder, 120x180 self tile that
 *   snaps to a corner, controls over the video;
 * - red is only the End button (64) and a muted mic (56 circle).
 *
 * The stage starts or resumes one call in `store/callStore.ts`. Ending writes a
 * call bubble and a history row. There is no WebRTC media server yet, so the
 * remote video is the profile picture, and the local camera is real.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AudioModule, setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Image,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Vibration,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MOCK_EFFECTS } from '@/lib/mockAll';
import { CALL_RINGTONE_URL } from '@/lib/mockCalls';
import { notifyOngoingCall } from '@/lib/calls/notifications';
import { callDuration, type Call } from '@/lib/mockCalls';
import { callSeconds, useCallStore } from '@/store/callStore';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { Sheet } from '@/components/profile/ui';
import { WebRTCMedia } from '@/components/dm/WebRTCMedia';
import { postCallSignal } from '@/lib/callApi';
import { go } from '@/utils/navigation';

const RED = '#FF3040';
const DARK = '#262626';
const LIGHT = '#EFEFEF';

const EFFECT_COLORS: Record<string, string> = {
  glitter: '#F7C8E0',
  'film-grain': '#C7B198',
  'big-eyes': '#F6D6A8',
  'golden-hour': '#F2B36D',
  'tokyo-neon': '#7A5CFF',
  'soft-focus': '#BFD7EA',
};

export function CallStage({
  threadId,
  mode,
}: {
  threadId: string;
  mode: 'audio' | 'video' | 'group';
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const thread = useDmStore((state) => state.threads.find((item) => item.id === threadId));
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const call = useCallStore((state) => state.currentCall);
  const startCall = useCallStore((state) => state.startCall);
  const endCall = useCallStore((state) => state.endCall);
  const markMediaConnected = useCallStore((state) => state.markMediaConnected);
  const toggleMute = useCallStore((state) => state.toggleMute);
  const toggleCamera = useCallStore((state) => state.toggleCamera);
  const toggleSpeaker = useCallStore((state) => state.toggleSpeaker);
  const flipCamera = useCallStore((state) => state.flipCamera);
  const switchToVideo = useCallStore((state) => state.switchToVideo);
  const switchToGroup = useCallStore((state) => state.switchToGroup);
  const addParticipant = useCallStore((state) => state.addParticipant);
  const setEffect = useCallStore((state) => state.setEffect);
  const toggleBeauty = useCallStore((state) => state.toggleBeauty);
  const toggleScreenShare = useCallStore((state) => state.toggleScreenShare);
  const isMuted = useCallStore((state) => state.isMuted);
  const isCameraOff = useCallStore((state) => state.isCameraOff);
  const isSpeakerOn = useCallStore((state) => state.isSpeakerOn);
  const isFrontCamera = useCallStore((state) => state.isFrontCamera);
  const effectId = useCallStore((state) => state.effectId);
  const beauty = useCallStore((state) => state.beauty);
  const screenSharing = useCallStore((state) => state.screenSharing);
  const vibrationOn = useCallStore((state) => state.settings.vibration);

  const [now, setNow] = useState(Date.now());
  const ringPlayer = useAudioPlayer(CALL_RINGTONE_URL);
  const [micDenied, setMicDenied] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [dial, setDial] = useState('');
  const [chromeVisible, setChromeVisible] = useState(true);
  const chrome = useRef(new Animated.Value(1)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hearts = useRef(new Animated.Value(0)).current;
  const initialised = useRef(false);
  const lastTap = useRef(0);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [videoMicPermission, requestVideoMicPermission] = useMicrophonePermissions();

  const isVideo = mode !== 'audio';
  const activeStatus =
    call?.status === 'calling' || call?.status === 'ringing' || call?.status === 'connected';
  const seconds = callSeconds(call, now);
  const showSummary = Boolean(
    call && ['ended', 'missed', 'declined'].includes(call.status)
  );

  const other = thread?.kind === 'direct' ? thread.members.find((member) => member !== me) : undefined;
  const name = thread?.nickname || thread?.title || call?.username || other || 'Call';
  const avatar =
    (other ? users[other]?.avatar : undefined) ??
    call?.avatarUrl ??
    (thread?.avatar ? thread.avatar : undefined) ??
    `https://i.pravatar.cc/240?u=${encodeURIComponent(other ?? 'instagram')}`;

  /* Start or resume the one current call. */
  useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;
    if (!thread) return;
    const existing = useCallStore.getState().currentCall;
    if (!existing || existing.threadId !== threadId || !['calling', 'ringing', 'connected'].includes(existing.status)) {
      const started = startCall({ threadId, type: mode });
      if (!started) setStartFailed(true);
      return;
    }
    if (mode === 'video' && existing.type === 'audio') switchToVideo();
    if (mode === 'group' && existing.type !== 'group') switchToGroup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, mode]);

  /*
   * Do not auto-answer outgoing calls. A call may become connected only after
   * the remote participant accepts and WebRTC media negotiation succeeds.
   * The previous timer falsely marked every outgoing call connected after
   * 2.3 seconds, even when nobody answered.
   */

  useEffect(() => {
    if (call?.status !== 'connected') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [call?.status]);

  /* Outgoing ring: sound and vibration until the call is answered. */
  useEffect(() => {
    if (call?.status !== 'calling') {
      ringPlayer.pause();
      Vibration.cancel();
      return;
    }
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    ringPlayer.loop = true;
    ringPlayer.play();
    if (vibrationOn && Platform.OS !== 'web') Vibration.vibrate([0, 600, 500, 600], true);
    return () => {
      ringPlayer.pause();
      Vibration.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.status, vibrationOn]);

  /* Backgrounding an active call leaves a notification that returns to it. */
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const active = useCallStore.getState().currentCall;
      if (state === 'background' && active?.status === 'connected') {
        void notifyOngoingCall(active);
      }
    });
    return () => subscription.remove();
  }, []);

  /* Microphone permission for audio, camera and mic for video. */
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (isVideo) {
      if (!cameraPermission?.granted) void requestCameraPermission();
      if (!videoMicPermission?.granted) void requestVideoMicPermission();
    } else {
      void AudioModule.requestRecordingPermissionsAsync()
        .then((result) => setMicDenied(!result.granted))
        .catch(() => setMicDenied(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Controls fade after three idle seconds; a tap brings them back. */
  const revealChrome = () => {
    setChromeVisible(true);
    Animated.timing(chrome, { toValue: 1, duration: 140, useNativeDriver: true }).start();
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (!call || !activeStatus) return;
    hideTimer.current = setTimeout(() => {
      Animated.timing(chrome, { toValue: 0, duration: 260, useNativeDriver: true }).start(
        () => setChromeVisible(false)
      );
    }, 3000);
  };

  useEffect(() => {
    revealChrome();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call]);

  const popHeart = () => {
    hearts.setValue(0);
    Animated.sequence([
      Animated.timing(hearts, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.delay(500),
      Animated.timing(hearts, { toValue: 0, duration: 350, useNativeDriver: true }),
    ]).start();
  };

  const tapRemote = () => {
    const stamp = Date.now();
    if (stamp - lastTap.current < 300) {
      lastTap.current = 0;
      popHeart();
      Haptics.selectionAsync().catch(() => {});
      return;
    }
    lastTap.current = stamp;
    revealChrome();
  };

  const hangUp = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    const finish = async () => {
      if (call) await postCallSignal(call.id, 'hangup');
      endCall('ended');
      revealChrome();
    };
    void finish();
  };

  const backToChat = () => {
    if (thread) router.replace(`/direct/t/${thread.id}` as never);
    else router.replace('/direct/inbox' as never);
  };

  if (!thread) {
    return (
      <SafeAreaView style={styles.unavailable}>
        <Ionicons name="call-outline" size={42} color="#737373" />
        <Text style={styles.unavailableTitle}>Call not available</Text>
        <Pressable onPress={() => go('/direct/inbox')} style={styles.unavailableButton}>
          <Text style={styles.unavailableButtonText}>Open inbox</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!call && !startFailed) {
    return <View style={{ flex: 1, backgroundColor: isVideo ? '#000000' : '#FFFFFF' }} />;
  }

  if (startFailed && !activeStatus && !showSummary) {
    return (
      <SafeAreaView style={styles.unavailable}>
        <Ionicons name="call-outline" size={42} color="#737373" />
        <Text style={styles.unavailableTitle}>Calls are turned off</Text>
        <Pressable onPress={() => go('/settings/calls')} style={styles.unavailableButton}>
          <Text style={styles.unavailableButtonText}>Call settings</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const statusText = call?.status === 'calling'
    ? 'Calling...'
    : call?.status === 'ringing'
      ? 'Ringing...'
      : call?.status === 'connected'
        ? 'Connected'
        : call?.status === 'missed'
          ? 'No answer'
          : call?.status === 'declined'
            ? 'Call declined'
            : 'Call ended';

  return (
    <Pressable style={{ flex: 1 }} onPress={revealChrome}>
      {isVideo ? (
        <StatusBar style="light" />
      ) : (
        <StatusBar style="dark" />
      )}

      {!isVideo ? (
        <SafeAreaView style={styles.audioScreen} edges={['top', 'bottom']}>
          {call ? <WebRTCMedia call={call} muted={isMuted} cameraOff={true} hidden onConnected={() => markMediaConnected(call.id)} onError={(message) => console.warn('WebRTC audio call:', message)} onRemoteHangup={() => endCall('ended')} /> : null}
          <AudioChrome
            name={name}
            avatar={avatar}
            status={call?.status === 'connected' ? `Connected · ${callDuration(seconds)}` : statusText}
            connected={call?.status === 'connected'}
            onMinimise={() => {
              const active = useCallStore.getState().currentCall;
              if (active?.status === 'connected') void notifyOngoingCall(active);
              router.replace(`/direct/t/${thread.id}` as never);
            }}
            insetTop={insets.top}
          />

          {micDenied ? (
            <Pressable onPress={() => Linking.openSettings()} style={styles.permissionBanner}>
              <Ionicons name="mic-off" size={18} color="#000000" />
              <Text style={styles.permissionText}>Allow the microphone to speak</Text>
              <Text style={styles.permissionAction}>Open Settings</Text>
            </Pressable>
          ) : null}

          <Animated.View
            pointerEvents={chromeVisible ? 'auto' : 'none'}
            style={[styles.audioControls, { paddingBottom: insets.bottom + 22, opacity: chrome }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.controlScroll}>
              <CallControl
                icon={isMuted ? 'mic-off' : 'mic'}
                label={isMuted ? 'Unmute' : 'Mute'}
                light={false}
                active={isMuted}
                onPress={() => {
                  toggleMute();
                  revealChrome();
                }}
              />
              <CallControl
                icon={isSpeakerOn ? 'volume-high' : 'volume-medium'}
                label={isSpeakerOn ? 'Speaker' : 'Phone'}
                light={false}
                active={isSpeakerOn}
                onPress={() => {
                  toggleSpeaker();
                  revealChrome();
                }}
              />
              <CallControl
                icon="keypad"
                label="Keypad"
                light={false}
                onPress={() => setKeypadOpen(true)}
              />
              <CallControl
                icon="person-add-outline"
                label="Add person"
                light={false}
                onPress={() => setAddOpen(true)}
              />
              <CallControl
                icon="videocam-outline"
                label="Video"
                light={false}
                onPress={() => {
                  switchToVideo();
                  router.replace(`/direct/t/${thread.id}/call/video` as never);
                }}
              />
            </ScrollView>
            <Pressable
              onPress={hangUp}
              style={styles.endAudio}
              accessibilityRole="button"
              accessibilityLabel="End call">
              <Ionicons name="call" size={29} color="#FFFFFF" style={styles.hangupIcon} />
            </Pressable>
            <Text style={styles.endLabel}>End</Text>
          </Animated.View>
        </SafeAreaView>
      ) : (
        <View style={styles.videoScreen}>
          {call?.type === 'group' || mode === 'group' ? (
            <GroupGrid
              call={call}
              name={name}
              avatar={avatar}
              users={users}
              me={me}
              cameraOn={!isCameraOff}
              front={isFrontCamera}
              effectId={effectId}
              beauty={beauty}
              screenSharing={screenSharing}
            />
          ) : (
            <Pressable style={StyleSheet.absoluteFill} onPress={tapRemote}>
              {call?.status === 'connected' ? (
                <WebRTCMedia call={call} muted={isMuted} cameraOff={isCameraOff} onConnected={() => markMediaConnected(call.id)} onError={(message) => { console.warn('WebRTC call:', message); setStartFailed(true); }} onRemoteHangup={() => endCall('ended')} />
              ) : (
                <WebRTCMedia call={call} muted={isMuted} cameraOff={isCameraOff} onConnected={() => markMediaConnected(call.id)} onError={(message) => { console.warn('WebRTC call:', message); setStartFailed(true); }} />
              )}
              <Animated.Text
                pointerEvents="none"
                style={[
                  styles.heartFloat,
                  {
                    opacity: hearts,
                    transform: [
                      {
                        translateY: hearts.interpolate({ inputRange: [0, 1], outputRange: [20, -150] }),
                      },
                      { scale: hearts.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.4] }) },
                    ],
                  },
                ]}>
                ❤️
              </Animated.Text>
            </Pressable>
          )}

          {screenSharing ? (
            <View style={[styles.shareBanner, { top: insets.top + 58 }]}>
              <Ionicons name="phone-portrait-outline" size={14} color="#FFFFFF" />
              <Text style={styles.shareBannerText}>You are sharing your screen</Text>
            </View>
          ) : null}

          <Animated.View
            style={[styles.videoTop, { paddingTop: insets.top + 6, opacity: chrome }]}
            pointerEvents={chromeVisible ? 'auto' : 'none'}>
            <Pressable
              onPress={() => {
                const active = useCallStore.getState().currentCall;
                if (active?.status === 'connected') void notifyOngoingCall(active);
                router.replace(`/direct/t/${thread.id}` as never);
              }}
              style={styles.topButton}
              accessibilityRole="button"
              accessibilityLabel="Minimise call">
              <Ionicons name="chevron-down" size={28} color="#FFFFFF" />
            </Pressable>
            <View style={styles.videoTitleWrap}>
              <Text style={styles.videoName} numberOfLines={1}>{name}</Text>
              <Text style={styles.videoTimer}>
                {call?.status === 'connected' ? `${statusText} · ${callDuration(seconds)}` : statusText}
              </Text>
            </View>
            <Pressable
              onPress={() => go(`/direct/t/${thread.id}/info`)}
              style={styles.topButton}
              accessibilityRole="button"
              accessibilityLabel="Call information">
              <Ionicons name="information-circle-outline" size={25} color="#FFFFFF" />
            </Pressable>
          </Animated.View>

          {call?.status === 'connected' && mode !== 'group' ? (
            <DraggableSelf
              avatar={users[me]?.avatar}
              cameraOn={!isCameraOff && !screenSharing}
              front={isFrontCamera}
              effectId={effectId}
              beauty={beauty}
              sharing={screenSharing}
            />
          ) : null}

          <Animated.View
            pointerEvents={chromeVisible ? 'auto' : 'none'}
            style={[styles.videoControls, { paddingBottom: insets.bottom + 18, opacity: chrome }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.controlScroll}>
              <CallControl
                icon={isMuted ? 'mic-off' : 'mic'}
                label={isMuted ? 'Unmute' : 'Mute'}
                light
                active={isMuted}
                onPress={() => {
                  toggleMute();
                  revealChrome();
                }}
              />
              <CallControl
                icon={isCameraOff ? 'videocam-off' : 'videocam'}
                label={isCameraOff ? 'Camera on' : 'Camera off'}
                light
                active={isCameraOff}
                onPress={() => {
                  toggleCamera();
                  revealChrome();
                }}
              />
              <CallControl
                icon="camera-reverse-outline"
                label={isFrontCamera ? 'Back camera' : 'Front camera'}
                light
                onPress={() => {
                  flipCamera();
                  revealChrome();
                }}
              />
              <CallControl
                icon={isSpeakerOn ? 'volume-high' : 'volume-medium'}
                label={isSpeakerOn ? 'Speaker' : 'Phone'}
                light
                active={isSpeakerOn}
                onPress={() => {
                  toggleSpeaker();
                  revealChrome();
                }}
              />
              <CallControl
                icon="sparkles-outline"
                label="Effects"
                light
                active={Boolean(effectId) || beauty}
                onPress={() => setEffectsOpen(true)}
              />
              <CallControl
                icon="scan-outline"
                label={screenSharing ? 'Stop share' : 'Share'}
                light
                active={screenSharing}
                onPress={() => {
                  toggleScreenShare();
                  revealChrome();
                }}
              />
              <CallControl
                icon="person-add-outline"
                label="Add person"
                light
                onPress={() => setAddOpen(true)}
              />
              {mode === 'group' ? (
                <CallControl
                  icon="mic-off-outline"
                  label="Mute all"
                  light
                  onPress={() => {
                    toggleMute();
                    revealChrome();
                  }}
                />
              ) : null}
            </ScrollView>
            <Pressable
              onPress={hangUp}
              style={styles.endVideo}
              accessibilityRole="button"
              accessibilityLabel="End call">
              <Ionicons name="call" size={30} color="#FFFFFF" style={styles.hangupIcon} />
            </Pressable>
          </Animated.View>
        </View>
      )}

      <CallSummary
        visible={showSummary}
        call={call}
        name={name}
        avatar={avatar}
        onAgain={() => {
          startCall({ threadId, type: mode });
          setNow(Date.now());
        }}
        onChat={backToChat}
      />

      <Sheet visible={keypadOpen} onClose={() => setKeypadOpen(false)} title="Keypad">
        <Text style={styles.dialNumber}>{dial || 'Enter a number'}</Text>
        <View style={styles.dialGrid}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((key) => (
            <Pressable
              key={key}
              onPress={() => {
                setDial((value) => `${value}${key}`);
                Haptics.selectionAsync().catch(() => {});
              }}
              style={styles.dialKey}
              accessibilityRole="button"
              accessibilityLabel={`Dial ${key}`}>
              <Text style={styles.dialKeyText}>{key}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => setDial('')} style={styles.dialClear} accessibilityRole="button">
          <Text style={styles.dialClearText}>Clear</Text>
        </Pressable>
      </Sheet>

      <Sheet visible={addOpen} onClose={() => setAddOpen(false)} title="Add to call">
        {Object.keys(users)
          .filter((username) => username !== me && !(call?.participants ?? []).includes(username))
          .slice(0, 8)
          .map((username) => (
            <Pressable
              key={username}
              onPress={() => {
                addParticipant(username);
                setAddOpen(false);
                if (mode === 'audio') {
                  router.replace(`/direct/t/${thread.id}/call/group` as never);
                }
              }}
              style={styles.addRow}
              accessibilityRole="button"
              accessibilityLabel={`Add ${username}`}>
              <Image
                source={{ uri: users[username]?.avatar }}
                style={styles.addAvatar}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.addName}>{users[username]?.displayName ?? username}</Text>
                <Text style={styles.addHandle}>@{username}</Text>
              </View>
              <Ionicons name="add-circle" size={26} color="#0095F6" />
            </Pressable>
          ))}
      </Sheet>

      <Sheet visible={effectsOpen} onClose={() => setEffectsOpen(false)} title="Effects">
        <Pressable
          onPress={() => {
            setEffect(null);
            setEffectsOpen(false);
          }}
          style={[styles.effectRow, !effectId ? styles.effectSelected : null]}
          accessibilityRole="button">
          <View style={[styles.effectSwatch, { backgroundColor: '#DBDBDB' }]} />
          <Text style={styles.effectName}>None</Text>
          {!effectId ? <Ionicons name="checkmark" size={20} color="#0095F6" /> : null}
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.effectScroll}>
          {MOCK_EFFECTS.map((effect) => (
            <Pressable
              key={effect.id}
              onPress={() => {
                setEffect(effect.id);
                setEffectsOpen(false);
              }}
              style={[styles.effectCard, effectId === effect.id && styles.effectSelected]}
              accessibilityRole="button">
              <View
                style={[
                  styles.effectSwatch,
                  { backgroundColor: EFFECT_COLORS[effect.id] ?? '#DBDBDB' },
                ]}
              />
              <Text style={styles.effectName}>{effect.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable
          onPress={() => {
            toggleBeauty();
            setEffectsOpen(false);
          }}
          style={[styles.effectRow, styles.effectLast, beauty && styles.effectSelected]}
          accessibilityRole="button">
          <Ionicons name="sparkles" size={20} color="#000000" />
          <Text style={styles.effectName}>Beauty</Text>
          <Text style={styles.effectState}>{beauty ? 'On' : 'Off'}</Text>
        </Pressable>
      </Sheet>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* Audio                                                                      */
/* -------------------------------------------------------------------------- */

function AudioChrome({
  name,
  avatar,
  status,
  connected,
  onMinimise,
  insetTop,
}: {
  name: string;
  avatar: string;
  status: string;
  connected: boolean;
  onMinimise: () => void;
  insetTop: number;
}) {
  return (
    <>
      <View style={[styles.audioTop, { paddingTop: insetTop ? 0 : 8 }]}>
        <Pressable onPress={onMinimise} style={styles.audioTopButton} accessibilityRole="button" accessibilityLabel="Minimise call">
          <Ionicons name="chevron-down" size={27} color="#000000" />
        </Pressable>
        <Text style={styles.audioTopTitle}>Audio call</Text>
        <View style={styles.lock}>
          <Ionicons name="lock-closed" size={14} color="#737373" />
        </View>
      </View>
      <View style={styles.audioCenter}>
        <View style={styles.audioAvatarRing}>
          <Image source={{ uri: avatar }} style={styles.audioAvatar} />
        </View>
        <Text style={styles.audioName}>{name}</Text>
        <Text style={styles.audioStatus}>{status}</Text>
        <Text style={styles.audioCaption}>{connected ? 'End-to-end encrypted' : 'Ringing on Instagram'}</Text>
      </View>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Video                                                                      */
/* -------------------------------------------------------------------------- */

function RemoteVideo({ avatar, name, muted }: { avatar: string; name: string; muted: boolean }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <View style={styles.remoteShade} />
      <View style={styles.remoteLabel}>
        <Ionicons name="videocam" size={14} color="#FFFFFF" />
        <Text style={styles.remoteLabelText}>{name}</Text>
        {muted ? <Ionicons name="mic-off" size={13} color="#FFFFFF" /> : null}
      </View>
    </View>
  );
}

function SelfCamera({
  avatar,
  name,
  cameraOn,
  front,
  overlay = false,
  effectId,
  beauty,
}: {
  avatar?: string;
  name: string;
  cameraOn: boolean;
  front: boolean;
  overlay?: boolean;
  effectId?: string | null;
  beauty?: boolean;
}) {
  const [permission, requestPermission] = useCameraPermissions();

  useEffect(() => {
    if (Platform.OS !== 'web' && !permission?.granted) void requestPermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!cameraOn || !permission?.granted) {
    return (
      <View style={StyleSheet.absoluteFill}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#111111' }]} />
        )}
        <View style={styles.remoteShade} />
        {overlay ? (
          <View style={styles.callingOverlay}>
            <Image source={{ uri: avatar }} style={styles.callingAvatar} />
            <Text style={styles.callingName}>{name}</Text>
            <Text style={styles.callingLabel}>Calling...</Text>
          </View>
        ) : (
          <View style={styles.cameraOff}>
            <Ionicons name="videocam-off" size={22} color="#FFFFFF" />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <CameraView style={StyleSheet.absoluteFill} facing={front ? 'front' : 'back'} />
      {effectId ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: `${EFFECT_COLORS[effectId] ?? '#FFFFFF'}33` },
          ]}
        />
      ) : null}
      {beauty ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,220,220,0.12)' }]} />
      ) : null}
      {overlay ? (
        <View style={styles.callingOverlay}>
          <Text style={styles.callingName}>{name}</Text>
          <Text style={styles.callingLabel}>Calling...</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Self view: 120x180, draggable, snaps to the nearest corner. */
function DraggableSelf({
  avatar,
  cameraOn,
  front,
  effectId,
  beauty,
  sharing,
}: {
  avatar?: string;
  cameraOn: boolean;
  front: boolean;
  effectId: string | null;
  beauty: boolean;
  sharing: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const position = useRef(new Animated.ValueXY()).current;
  const start = useRef({ x: 0, y: 0 });
  const dimensions = useRef({ width, height, insets });
  dimensions.current = { width, height, insets };

  const home = (w = width, h = height, bottom = insets.bottom) => ({
    x: Math.max(16, w - 136),
    y: Math.max(90, h - bottom - 330),
  });

  useEffect(() => {
    position.setValue(home());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) + Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          position.stopAnimation((value) => {
            start.current = { x: value.x, y: value.y };
          });
        },
        onPanResponderMove: (_, gesture) => {
          position.setValue({
            x: Math.max(8, Math.min(dimensions.current.width - 128, start.current.x + gesture.dx)),
            y: Math.max(70, Math.min(dimensions.current.height - 210, start.current.y + gesture.dy)),
          });
        },
        onPanResponderRelease: (_, gesture) => {
          const { width: w, height: h, insets: safe } = dimensions.current;
          const next = { x: start.current.x + gesture.dx, y: start.current.y + gesture.dy };
          const target = {
            x: next.x + 60 < w / 2 ? 16 : Math.max(16, w - 136),
            y: next.y + 90 < h / 2 ? Math.max(80, safe.top + 70) : Math.max(90, h - safe.bottom - 330),
          };
          Animated.spring(position, {
            toValue: target,
            useNativeDriver: false,
            friction: 7,
            tension: 70,
          }).start();
        },
      }),
    [position]
  );

  return (
    <Animated.View
      style={[
        styles.selfTile,
        { transform: position.getTranslateTransform() },
      ]}
      {...pan.panHandlers}>
      {sharing ? (
        <View style={styles.screenShareTile}>
          <Ionicons name="phone-portrait-outline" size={28} color="#FFFFFF" />
          <Text style={styles.screenShareText}>Screen</Text>
        </View>
      ) : (
        <SelfCamera
          avatar={avatar}
          name="You"
          cameraOn={cameraOn}
          front={front}
          effectId={effectId}
          beauty={beauty}
        />
      )}
      <View style={styles.selfBadge}>
        <Text style={styles.selfBadgeText}>You</Text>
      </View>
    </Animated.View>
  );
}

function GroupGrid({
  call,
  name,
  avatar,
  users,
  me,
  cameraOn,
  front,
  effectId,
  beauty,
  screenSharing,
}: {
  call: Call | null;
  name: string;
  avatar: string;
  users: ReturnType<typeof useProfileStore.getState>['users'];
  me: string;
  cameraOn: boolean;
  front: boolean;
  effectId: string | null;
  beauty: boolean;
  screenSharing: boolean;
}) {
  const participants = (call?.participants?.length ? call.participants : [me, 'jordan_hikes', 'maya.films']).slice(0, 4);
  return (
    <View style={styles.groupWrap}>
      <View style={styles.groupGrid}>
        {participants.map((username) => {
          const isMe = username === me;
          return (
            <View key={username} style={styles.groupTile}>
              {isMe ? (
                <SelfCamera
                  avatar={users[me]?.avatar}
                  name="You"
                  cameraOn={cameraOn && !screenSharing}
                  front={front}
                  effectId={effectId}
                  beauty={beauty}
                />
              ) : (
                <Image
                  source={{ uri: users[username]?.avatar ?? avatar }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              )}
              <View style={styles.groupShade} />
              <View style={styles.groupNameRow}>
                <Text style={styles.groupName} numberOfLines={1}>
                  {isMe ? 'You' : users[username]?.displayName ?? username}
                </Text>
                {isMe && screenSharing ? (
                  <Ionicons name="phone-portrait-outline" size={12} color="#FFFFFF" />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
      <View style={styles.groupHeader}>
        <Text style={styles.groupTitle}>{name}</Text>
        <Text style={styles.groupCount}>{participants.length} on the call</Text>
      </View>
    </View>
  );
}

function CallControl({
  icon,
  label,
  active,
  light,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active?: boolean;
  light: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.control}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active) }}>
      <View
        style={[
          styles.controlCircle,
          {
            backgroundColor: active ? RED : light ? DARK : LIGHT,
          },
        ]}>
        <Ionicons name={icon} size={24} color={active || light ? '#FFFFFF' : '#000000'} />
      </View>
      <Text style={[styles.controlLabel, { color: light ? '#FFFFFF' : '#000000' }]}>{label}</Text>
    </Pressable>
  );
}

function CallSummary({
  visible,
  call,
  name,
  avatar,
  onAgain,
  onChat,
}: {
  visible: boolean;
  call: Call | null;
  name: string;
  avatar: string;
  onAgain: () => void;
  onChat: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onChat}>
      <View style={styles.summaryBackdrop}>
        <View style={styles.summaryCard}>
          <View style={styles.summaryHandle} />
          <Image source={{ uri: avatar }} style={styles.summaryAvatar} />
          <Text style={styles.summaryTitle}>
            {call?.status === 'missed'
              ? 'No answer'
              : call?.status === 'declined'
                ? 'Call declined'
                : 'Call ended'}
          </Text>
          <Text style={styles.summaryName}>{name}</Text>
          <Text style={styles.summaryDuration}>
            {call?.duration ? callDuration(call.duration) : call?.type === 'video' ? 'Video call' : 'Audio call'}
          </Text>
          <Pressable onPress={onAgain} style={styles.summaryPrimary} accessibilityRole="button">
            <Ionicons name="call" size={18} color="#FFFFFF" />
            <Text style={styles.summaryPrimaryText}>Call again</Text>
          </Pressable>
          <Pressable onPress={onChat} style={styles.summarySecondary} accessibilityRole="button">
            <Text style={styles.summarySecondaryText}>Back to chat</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  audioScreen: { flex: 1, backgroundColor: '#FFFFFF' },
  audioTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    minHeight: 48,
  },
  audioTopButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  audioTopTitle: { color: '#000000', fontSize: 14, fontWeight: '600' },
  lock: { width: 48, alignItems: 'center' },
  audioCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingBottom: 70 },
  audioAvatarRing: {
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 2,
    borderColor: '#DBDBDB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioAvatar: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#EFEFEF' },
  audioName: { color: '#000000', fontSize: 20, fontWeight: '700', marginTop: 18, textAlign: 'center' },
  audioStatus: { color: '#737373', fontSize: 14, marginTop: 7 },
  audioCaption: { color: '#8E8E8E', fontSize: 12, marginTop: 14, textAlign: 'center' },
  permissionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#FFF3CD',
  },
  permissionText: { flex: 1, color: '#000000', fontSize: 12 },
  permissionAction: { color: '#0095F6', fontSize: 12, fontWeight: '700' },
  audioControls: { alignItems: 'center', gap: 12, paddingTop: 10 },
  controlScroll: { gap: 20, paddingHorizontal: 16, paddingBottom: 4 },
  control: { width: 62, alignItems: 'center', gap: 6 },
  controlCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  controlLabel: { fontSize: 11, textAlign: 'center' },
  endAudio: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endVideo: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  endLabel: { color: '#737373', fontSize: 11 },
  hangupIcon: { transform: [{ rotate: '135deg' }] },
  videoScreen: { flex: 1, backgroundColor: '#000000' },
  remoteShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.38)' },
  remoteLabel: {
    position: 'absolute',
    left: 16,
    bottom: 284,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  remoteLabelText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  videoTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.22)' },
  videoTitleWrap: { flex: 1, alignItems: 'center' },
  videoName: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  videoTimer: { color: 'rgba(255,255,255,0.7)', fontSize: 14, marginTop: 3 },
  callingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingTop: 40 },
  callingAvatar: { width: 96, height: 96, borderRadius: 48, marginBottom: 14 },
  callingName: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  callingLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 14, marginTop: 6 },
  selfTile: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 120,
    height: 180,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#262626',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  selfBadge: { position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  selfBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  cameraOff: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A1A1A' },
  screenShareTile: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111111', gap: 6 },
  screenShareText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  shareBanner: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,149,246,0.9)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  shareBannerText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  videoControls: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingTop: 10 },
  heartFloat: { position: 'absolute', alignSelf: 'center', top: '44%', fontSize: 44 },
  groupWrap: { ...StyleSheet.absoluteFillObject, paddingTop: 86 },
  groupGrid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  groupTile: { width: '50%', height: '50%', padding: 2, position: 'relative', overflow: 'hidden' },
  groupShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.22)' },
  groupNameRow: { position: 'absolute', left: 10, bottom: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
  groupName: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  groupHeader: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', paddingTop: 8 },
  groupTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  groupCount: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 },
  dialNumber: { color: '#000000', fontSize: 22, fontWeight: '600', textAlign: 'center', paddingVertical: 10 },
  dialGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, paddingVertical: 8 },
  dialKey: { width: 66, height: 52, borderRadius: 12, backgroundColor: '#EFEFEF', alignItems: 'center', justifyContent: 'center' },
  dialKeyText: { color: '#000000', fontSize: 22, fontWeight: '600' },
  dialClear: { alignSelf: 'center', paddingVertical: 12 },
  dialClearText: { color: '#0095F6', fontSize: 14, fontWeight: '700' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DBDBDB' },
  addAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#EFEFEF' },
  addName: { color: '#000000', fontSize: 14, fontWeight: '600' },
  addHandle: { color: '#737373', fontSize: 12, marginTop: 1 },
  effectScroll: { gap: 10, paddingVertical: 10 },
  effectRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DBDBDB' },
  effectLast: { borderBottomWidth: 0 },
  effectCard: { width: 82, borderRadius: 10, borderWidth: 1, borderColor: '#DBDBDB', padding: 6, gap: 5 },
  effectSelected: { borderColor: '#0095F6', backgroundColor: '#F0F8FF' },
  effectSwatch: { width: 68, height: 56, borderRadius: 7 },
  effectName: { color: '#000000', fontSize: 12, flex: 1 },
  effectState: { color: '#737373', fontSize: 12 },
  summaryBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  summaryCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, alignItems: 'center', padding: 22, paddingBottom: 30 },
  summaryHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#DBDBDB', marginBottom: 18 },
  summaryAvatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#EFEFEF' },
  summaryTitle: { color: '#000000', fontSize: 18, fontWeight: '700', marginTop: 10 },
  summaryName: { color: '#000000', fontSize: 14, marginTop: 3 },
  summaryDuration: { color: '#737373', fontSize: 14, marginTop: 6, marginBottom: 18 },
  summaryPrimary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 48, width: '100%', borderRadius: 10, backgroundColor: '#0095F6' },
  summaryPrimaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  summarySecondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  summarySecondaryText: { color: '#000000', fontSize: 14, fontWeight: '600' },
  unavailable: { flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  unavailableTitle: { color: '#000000', fontSize: 18, fontWeight: '700' },
  unavailableButton: { minHeight: 44, paddingHorizontal: 18, borderRadius: 10, backgroundColor: '#0095F6', alignItems: 'center', justifyContent: 'center' },
  unavailableButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});

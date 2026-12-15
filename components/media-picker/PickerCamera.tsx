/**
 * Camera inside the picker — the Camera tab and /create/camera.
 *
 * BACK CAMERA (default)
 *   Full-bleed sensor. Flash cycles off -> auto -> on. Tap the shutter = photo,
 *   hold = video (up to the mode's limit, with a progress ring). Modes:
 *   Photo / Video / Boomerang. Grid overlay and timer 3s/10s in Settings.
 *
 * FRONT CAMERA
 *   Flip button switches to the selfie camera, mirrored. Screen flash is used
 *   instead of the LED. Beauty adds a soft light veil and Portrait adds a
 *   vignette (the sensor has no beauty API, so these are real overlays).
 *
 * DUAL
 *   Shows the front camera as a small picture-in-picture inside the back
 *   camera. expo-camera records one stream, so a dual capture keeps the back
 *   stream and the PiP is a live preview.
 *
 * After capture: Retake / Use. Use sends the asset to the picker, which selects
 * it and updates the large preview.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getCameraPreferences, setCameraPreferences, type CameraDefaultMode } from '@/lib/cameraPrefs';
import { formatDuration, type PickerAsset } from '@/lib/mediaPickerData';
import { PICKER_BLUE, type PickerTokens } from '@/lib/mediaPickerTheme';

type Mode = 'photo' | 'video' | 'boomerang';
type Flash = 'off' | 'auto' | 'on';

type Props = {
  tokens: PickerTokens;
  /** Hard recording limit for the current flow, in seconds. */
  maxSeconds: number;
  onCaptured: (asset: PickerAsset) => void;
  /** Leaves the camera tab for the gallery. */
  onClose: () => void;
  /** Newest library photo, for the gallery thumbnail. */
  galleryUri: string | null;
  onOpenGallery: () => void;
};

export function PickerCamera({
  tokens,
  maxSeconds,
  onCaptured,
  onClose,
  galleryUri,
  onOpenGallery,
}: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [flash, setFlash] = useState<Flash>('off');
  const [mode, setMode] = useState<Mode>('photo');
  // The mode the camera starts in, set in Camera settings and kept on the phone.
  const [defaultMode, setDefaultModeState] = useState<CameraDefaultMode>('photo');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [timer, setTimer] = useState<0 | 3 | 10>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [grid, setGrid] = useState(false);
  const [beauty, setBeauty] = useState(true);
  const [portrait, setPortrait] = useState(false);
  const [dual, setDual] = useState(false);
  const [mirrorFrontCamera, setMirrorFrontCamera] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [screenFlash, setScreenFlash] = useState(false);
  const [captured, setCaptured] = useState<PickerAsset | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const cameraRef = useRef<CameraView>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingRef = useRef(false);
  const shortPress = useRef(true);
  const busyRef = useRef(false);
  const startedAt = useRef(0);

  useEffect(() => {
    setCameraReady(false);
    setCameraError('');
  }, [facing]);

  // Restore saved camera choices when the picker camera opens.
  useEffect(() => {
    let alive = true;
    void getCameraPreferences().then((saved) => {
      if (!alive) return;
      setDefaultModeState(saved.defaultMode);
      setMode(saved.defaultMode);
      setGrid(saved.grid);
      setTimer(saved.timer);
      setBeauty(saved.beauty);
      setPortrait(saved.portrait);
      setDual(saved.dual);
      setMirrorFrontCamera(saved.mirrorFrontCamera);
    });
    return () => { alive = false; };
  }, []);

  const chooseDefaultMode = (next: CameraDefaultMode) => {
    setDefaultModeState(next);
    setMode(next);
    void setCameraPreferences({ defaultMode: next });
  };
  const toggleGrid = () => {
    const next = !grid;
    setGrid(next);
    void setCameraPreferences({ grid: next });
  };
  const cycleTimer = () => {
    const next = timer === 0 ? 3 : timer === 3 ? 10 : 0;
    setTimer(next);
    void setCameraPreferences({ timer: next });
  };
  const toggleBeauty = () => {
    const next = !beauty;
    setBeauty(next);
    void setCameraPreferences({ beauty: next });
  };
  const togglePortrait = () => {
    const next = !portrait;
    setPortrait(next);
    void setCameraPreferences({ portrait: next });
  };
  const toggleDual = () => {
    const next = !dual;
    setDual(next);
    void setCameraPreferences({ dual: next });
  };

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (recordTimer.current) clearInterval(recordTimer.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
    },
    []
  );

  const haptic = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const finish = (asset: PickerAsset) => {
    haptic();
    setCaptured(asset);
  };

  /** Photo, after the optional 3s/10s countdown. */
  const takePhoto = async () => {
    if (!cameraRef.current || !cameraReady || busyRef.current) return;
    busyRef.current = true;
    try {
      if (facing === 'front') {
        // Screen flash: a white overlay in front of the face.
        setScreenFlash(true);
        await new Promise((resolve) => setTimeout(resolve, 160));
      }
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      setScreenFlash(false);
      if (photo?.uri) {
        finish({
          id: `camera-${Date.now()}`,
          uri: photo.uri,
          type: 'image',
          width: photo.width ?? 1080,
          height: photo.height ?? 1920,
          duration: 0,
          creationTime: Date.now(),
        });
      }
    } catch {
      setScreenFlash(false);
    } finally {
      busyRef.current = false;
    }
  };

  const startRecording = async () => {
    if (!cameraRef.current || !cameraReady || recordingRef.current || busyRef.current) return;
    recordingRef.current = true;
    setRecording(true);
    setSeconds(0);
    startedAt.current = Date.now();
    recordTimer.current = setInterval(() => {
      setSeconds(Math.min(maxSeconds, (Date.now() - startedAt.current) / 1000));
    }, 100);

    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: maxSeconds });
      if (video?.uri) {
        const length = Math.max(1, Math.min(maxSeconds, (Date.now() - startedAt.current) / 1000));
        finish({
          id: `camera-${Date.now()}`,
          uri: video.uri,
          type: 'video',
          width: 1080,
          height: 1920,
          duration: Math.round(length),
          creationTime: Date.now(),
        });
      }
    } catch {
      // The recording was cancelled or the camera was busy.
    } finally {
      recordingRef.current = false;
      setRecording(false);
      if (recordTimer.current) {
        clearInterval(recordTimer.current);
        recordTimer.current = null;
      }
    }
  };

  const stopRecording = () => {
    cameraRef.current?.stopRecording();
  };

  /** Runs the shutter: tap -> photo, hold -> video. */
  const capture = () => {
    if (busyRef.current || !cameraReady || countdown !== null || captured) return;
    if (timer > 0) {
      // Countdown then the action; the shutter ignores a second tap meanwhile.
      let left = timer;
      setCountdown(left);
      countdownTimer.current = setInterval(() => {
        left -= 1;
        if (left <= 0) {
          if (countdownTimer.current) clearInterval(countdownTimer.current);
          setCountdown(null);
          if (mode === 'photo') void takePhoto();
          else void startRecording();
          return;
        }
        setCountdown(left);
      }, 1000);
      return;
    }
    if (mode === 'photo') void takePhoto();
    else void startRecording();
  };

  const onShutterPressIn = () => {
    shortPress.current = true;
    if (mode === 'photo' || timer > 0) return;
    // A hold of 400ms starts a recording; a shorter press is a photo.
    holdTimer.current = setTimeout(() => {
      shortPress.current = false;
      void startRecording();
    }, 400);
  };

  const onShutterPressOut = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (recordingRef.current) {
      stopRecording();
      return;
    }
    // Photo mode, or a tap in video mode, takes a still.
    if (shortPress.current) void capture();
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#FFFFFF" />
        <Text style={styles.hint}>Starting the camera…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Ionicons name="camera-outline" size={46} color="#FFFFFF" />
        <Text style={styles.permissionTitle}>Allow Esogram to use your camera and microphone</Text>
        <Text style={styles.hint}>
          This lets you share photos, record videos and try effects. You can change it any time in your device
          settings.
        </Text>
        {permission.canAskAgain ? (
          <Pressable onPress={() => void requestPermission()} style={styles.allow} accessibilityRole="button">
            <Text style={styles.allowText}>Allow Permissions</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => void Linking.openSettings()} style={styles.settingsLink} accessibilityRole="button">
          <Text style={[styles.settingsLinkText, !permission.canAskAgain && styles.settingsLinkStrong]}>
            Open Settings
          </Text>
        </Pressable>
      </View>
    );
  }

  /* ----------------------------- After capture ---------------------------- */
  if (captured) {
    return (
      <View style={styles.root}>
        {captured.type === 'image' ? (
          <Image source={{ uri: captured.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.videoCard]}>
            <Ionicons name="videocam" size={44} color="#FFFFFF" />
            <Text style={styles.hint}>{formatDuration(captured.duration)} recorded</Text>
          </View>
        )}
        <View style={styles.capturedActions}>
          <Pressable
            onPress={() => setCaptured(null)}
            style={styles.capturedButton}
            accessibilityRole="button"
            accessibilityLabel="Retake">
            <Text style={styles.capturedText}>Retake</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const asset = captured;
              setCaptured(null);
              onCaptured(asset);
            }}
            style={[styles.capturedButton, { backgroundColor: PICKER_BLUE }]}
            accessibilityRole="button"
            accessibilityLabel="Use this media">
            <Text style={styles.capturedText}>Use</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const progress = Math.min(1, seconds / Math.max(1, maxSeconds));

  return (
    <View style={styles.root}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        flash={mode === 'video' || mode === 'boomerang' ? (flash === 'on' ? 'on' : 'off') : flash}
        mode={mode === 'photo' ? 'picture' : 'video'}
        mirror={facing === 'front' && mirrorFrontCamera}
        onCameraReady={() => { setCameraReady(true); setCameraError(''); }}
        onMountError={({ message }) => { setCameraReady(false); setCameraError(message || 'The camera could not be started.'); }}
      />

      {!cameraReady && !cameraError ? (
        <View pointerEvents="none" style={styles.cameraStatus}>
          <ActivityIndicator color="#FFFFFF" />
          <Text style={styles.hint}>Starting camera…</Text>
        </View>
      ) : null}
      {cameraError ? (
        <View style={styles.cameraError}>
          <Text style={styles.hint}>{cameraError}</Text>
          <Pressable onPress={() => void Linking.openSettings()} style={styles.settingsLink} accessibilityRole="button">
            <Text style={styles.settingsLinkText}>Open Settings</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Dual: live front camera as a small circle (back camera records). */}
      {dual && facing === 'back' ? (
        <View style={styles.dual} pointerEvents="none">
          <CameraView style={styles.dualCamera} facing="front" mirror />
          <Text style={styles.dualLabel}>Dual</Text>
        </View>
      ) : null}

      {/* Beauty veil and portrait vignette for the selfie camera. */}
      {facing === 'front' && beauty ? <View pointerEvents="none" style={styles.beauty} /> : null}
      {portrait ? <View pointerEvents="none" style={styles.vignette} /> : null}
      {screenFlash ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF' }]} /> : null}

      {grid ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={[styles.gridLine, { left: '33.33%', top: 0, bottom: 0, width: StyleSheet.hairlineWidth }]} />
          <View style={[styles.gridLine, { left: '66.66%', top: 0, bottom: 0, width: StyleSheet.hairlineWidth }]} />
          <View style={[styles.gridLine, { top: '33.33%', left: 0, right: 0, height: StyleSheet.hairlineWidth }]} />
          <View style={[styles.gridLine, { top: '66.66%', left: 0, right: 0, height: StyleSheet.hairlineWidth }]} />
        </View>
      ) : null}

      {/* Top: close, flash, settings. */}
      <View style={styles.top}>
        <Pressable onPress={onClose} style={styles.circle} accessibilityRole="button" accessibilityLabel="Close camera">
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </Pressable>
        <View style={styles.topRight}>
          <Pressable
            onPress={() => setFlash(flash === 'off' ? 'auto' : flash === 'auto' ? 'on' : 'off')}
            style={styles.circle}
            accessibilityRole="button"
            accessibilityLabel={`Flash ${flash}`}>
            <Ionicons
              name={flash === 'off' ? 'flash-off' : flash === 'auto' ? 'flash-outline' : 'flash'}
              size={20}
              color="#FFFFFF"
            />
            <Text style={styles.circleLabel}>{flash === 'off' ? 'Off' : flash === 'auto' ? 'Auto' : 'On'}</Text>
          </Pressable>
          <Pressable onPress={() => setSettingsOpen(true)} style={styles.circle} accessibilityRole="button" accessibilityLabel="Camera settings">
            <Ionicons name="settings-outline" size={20} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* Right: flip back/front. */}
      <Pressable
        onPress={() => setFacing(facing === 'back' ? 'front' : 'back')}
        style={[styles.circle, styles.flip]}
        accessibilityRole="button"
        accessibilityLabel={facing === 'back' ? 'Switch to the front camera' : 'Switch to the back camera'}>
        <Ionicons name="camera-reverse-outline" size={22} color="#FFFFFF" />
      </Pressable>

      {/* Countdown number. */}
      {countdown !== null ? (
        <View pointerEvents="none" style={styles.countdownWrap}>
          <Text style={styles.countdown}>{countdown}</Text>
        </View>
      ) : null}

      {/* Recording progress. */}
      {recording ? (
        <View pointerEvents="none" style={styles.recordBar}>
          <View style={[styles.recordFill, { width: `${progress * 100}%` }]} />
        </View>
      ) : null}
      {recording ? (
        <View pointerEvents="none" style={styles.recordPill}>
          <View style={styles.recordDot} />
          <Text style={styles.recordText}>{formatDuration(seconds)}</Text>
        </View>
      ) : null}

      {/* Bottom: gallery thumb, shutter, camera flip-to-mode chips. */}
      <View style={styles.bottom}>
        <Pressable onPress={onOpenGallery} style={styles.gallery} accessibilityRole="button" accessibilityLabel="Open the gallery">
          {galleryUri ? (
            <Image source={{ uri: galleryUri }} style={styles.galleryImage} resizeMode="cover" />
          ) : (
            <Ionicons name="images-outline" size={20} color="#FFFFFF" />
          )}
        </Pressable>

        <Pressable
          onPressIn={onShutterPressIn}
          onPressOut={onShutterPressOut}
          style={[styles.shutter, recording ? styles.shutterRecording : null, { borderColor: '#FFFFFF' }]}
          accessibilityRole="button"
          accessibilityLabel={mode === 'photo' ? 'Take photo' : 'Hold to record'}>
          <View
            style={
              mode === 'photo'
                ? styles.shutterPhoto
                : recording
                  ? styles.shutterStop
                  : styles.shutterVideo
            }
          />
        </Pressable>

        {/* Mode chips sit above the shutter row. */}
        <View style={styles.modes} pointerEvents="box-none">
          {(['photo', 'video', 'boomerang'] as Mode[]).map((item) => (
            <Pressable
              key={item}
              onPress={() => {
                setMode(item);
                setSeconds(0);
              }}
              style={[styles.mode, mode === item ? styles.modeActive : null]}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === item }}>
              <Text style={[styles.modeText, mode === item ? styles.modeTextActive : null]}>
                {item === 'photo' ? 'Photo' : item === 'video' ? 'Video' : 'Boomerang'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Quick chips: the timer and the grid, as in the brief. */}
        <View style={styles.quickRow}>
          <Pressable
            onPress={cycleTimer}
            style={[styles.chip, timer > 0 ? { backgroundColor: PICKER_BLUE } : null]}
            accessibilityRole="button"
            accessibilityLabel={timer === 0 ? 'Timer off' : `Timer ${timer} seconds`}>
            <Ionicons name="timer-outline" size={16} color="#FFFFFF" />
            <Text style={styles.chipText}>{timer === 0 ? 'Timer' : `${timer}s`}</Text>
          </Pressable>
          <Pressable
            onPress={toggleGrid}
            style={[styles.chip, grid ? { backgroundColor: PICKER_BLUE } : null]}
            accessibilityRole="button"
            accessibilityState={{ selected: grid }}
            accessibilityLabel={grid ? 'Hide grid' : 'Show grid'}>
            <Ionicons name="grid-outline" size={16} color="#FFFFFF" />
          </Pressable>
        </View>

        <Pressable
          onPress={toggleDual}
          style={[styles.dualToggle, dual ? { backgroundColor: PICKER_BLUE } : null]}
          accessibilityRole="switch"
          accessibilityLabel="Dual camera"
          accessibilityState={{ checked: dual }}>
          <Ionicons name="people-outline" size={18} color="#FFFFFF" />
        </Pressable>
      </View>

      <Modal visible={settingsOpen} transparent animationType="slide" onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.sheetRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSettingsOpen(false)} accessibilityLabel="Close settings" />
          <View style={[styles.sheet, { backgroundColor: tokens.dark ? '#1C1C1E' : '#FFFFFF' }]}>
            <Text style={[styles.sheetTitle, { color: tokens.text }]}>Camera settings</Text>
            <Row
              label="Starts in"
              value={defaultMode === 'video' ? 'Video' : 'Photo'}
              onPress={() => chooseDefaultMode(defaultMode === 'video' ? 'photo' : 'video')}
              tokens={tokens}
            />
            <Row label="Grid" value={grid ? 'On' : 'Off'} onPress={() => setGrid(!grid)} tokens={tokens} />
            <Row
              label="Timer"
              value={timer === 0 ? 'Off' : `${timer}s`}
              onPress={() => setTimer(timer === 0 ? 3 : timer === 3 ? 10 : 0)}
              tokens={tokens}
            />
            <Row label="Beauty" value={beauty ? 'On' : 'Off'} onPress={toggleBeauty} tokens={tokens} />
            <Row label="Portrait" value={portrait ? 'On' : 'Off'} onPress={togglePortrait} tokens={tokens} />
            <Row label="Dual camera" value={dual ? 'On' : 'Off'} onPress={() => setDual(!dual)} tokens={tokens} />
            <Text style={[styles.note, { color: tokens.muted }]}>
              Beauty and Portrait add a light veil and a vignette to the selfie preview. Dual records the back camera
              and shows the front camera as a preview.
            </Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Row({
  label,
  value,
  onPress,
  tokens,
}: {
  label: string;
  value: string;
  onPress: () => void;
  tokens: PickerTokens;
}) {
  return (
    <Pressable onPress={onPress} style={styles.row} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.rowLabel, { color: tokens.text }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: tokens.muted }]}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000', gap: 12, padding: 24 },
  cameraStatus: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: 'rgba(0,0,0,0.22)' },
  cameraError: { position: 'absolute', left: 24, right: 24, top: '42%', alignItems: 'center', gap: 8, padding: 16, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.8)' },
  hint: { color: '#FFFFFF', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  allow: { backgroundColor: '#FFFFFF', borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10, minHeight: 44 },
  allowText: { color: '#000000', fontWeight: '700', fontSize: 14 },
  settingsLink: { minHeight: 44, justifyContent: 'center' },
  settingsLinkText: { color: '#8E8E8E', fontSize: 13, textDecorationLine: 'underline' },
  settingsLinkStrong: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  videoCard: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  capturedActions: { position: 'absolute', bottom: 36, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 12 },
  capturedButton: { minWidth: 110, minHeight: 46, borderRadius: 23, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  capturedText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  dual: { position: 'absolute', right: 16, top: 96, width: 96, height: 132, borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#FFFFFF' },
  dualCamera: { flex: 1 },
  dualLabel: { position: 'absolute', bottom: 4, alignSelf: 'center', color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  beauty: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.08)' },
  vignette: { ...StyleSheet.absoluteFillObject, borderWidth: 48, borderColor: 'rgba(0,0,0,0.28)' },
  gridLine: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.35)' },
  permissionTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  quickRow: { position: 'absolute', bottom: 124, flexDirection: 'row', gap: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  chipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  top: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' },
  topRight: { flexDirection: 'row', gap: 8 },
  circle: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  circleLabel: { color: '#FFFFFF', fontSize: 9, fontWeight: '700', marginTop: 1 },
  flip: { position: 'absolute', right: 10, top: '46%' },
  countdownWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  countdown: { color: '#FFFFFF', fontSize: 84, fontWeight: '200' },
  recordBar: { position: 'absolute', left: 16, right: 16, top: 60, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' },
  recordFill: { height: 3, borderRadius: 2, backgroundColor: '#FF3040' },
  recordPill: { position: 'absolute', top: 70, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  recordDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF3040' },
  recordText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  bottom: { position: 'absolute', bottom: 18, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  gallery: { position: 'absolute', left: 20, width: 46, height: 46, borderRadius: 10, borderWidth: 2, borderColor: '#FFFFFF', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#262626' },
  galleryImage: { width: '100%', height: '100%' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  shutterRecording: { borderColor: '#FF3040' },
  shutterPhoto: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFFFFF' },
  shutterVideo: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#FF3040' },
  shutterStop: { width: 28, height: 28, borderRadius: 6, backgroundColor: '#FF3040' },
  modes: { position: 'absolute', bottom: 88, flexDirection: 'row', gap: 14 },
  mode: { minHeight: 32, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 16 },
  modeActive: { backgroundColor: 'rgba(255,255,255,0.18)' },
  modeText: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '700' },
  modeTextActive: { color: '#FFFFFF' },
  dualToggle: { position: 'absolute', right: 20, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, paddingBottom: 28, gap: 2 },
  sheetTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  rowLabel: { fontSize: 15 },
  rowValue: { fontSize: 14 },
  note: { fontSize: 12, lineHeight: 17, marginTop: 8 },
});

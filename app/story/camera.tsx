/**
 * Story camera — /story/camera (esogram://story/camera).
 *
 * BACK CAMERA (default)
 *   full-screen sensor, flash off/auto/on, tap = photo, hold = video (60s),
 *   gallery thumbnail, tabs Post / Story / Reel / Live.
 *
 * FRONT CAMERA
 *   flip animation + mirrored preview, screen flash, timer 3s/10s, beauty and
 *   portrait toggles, and a dual (PiP) preview of the back camera.
 *
 * CAPTURE -> /story/editor with the media, the effect, the text, the quick
 * sticker and the chosen music, so the editor opens with the work in place.
 *
 * Permissions: when denied, the screen explains it, offers the real library,
 * and opens system settings with Linking.openSettings(). No demo media is used.
 */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useResponsive } from '@/hooks/useResponsive';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STORY, STORY_DURATION } from '@/lib/storyTheme';
import { StoryMusicPicker } from '@/components/story/StoryMusic';
import { getCameraPreferences } from '@/lib/cameraPrefs';
import { STORY_EFFECTS } from '@/lib/storyData';
import { go, goBack } from '@/utils/navigation';
import { useNotificationStore } from '@/store/notificationStore';

type Tool = 'text' | 'sticker' | 'music' | null;

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

function namedHaptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

const QUICK_STICKERS = ['✨', '🔥', '🌍', '💛', '📍', '🎧', '🌸', '☕'];

export default function StoryCameraScreen() {
  // 60 on a small phone, 70 normal, 80 on a large phone or a tablet.
  const { shutterSize } = useResponsive();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [flashMode, setFlashMode] = useState<'off' | 'auto' | 'on'>('off');
  const [videoMode, setVideoMode] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [boomerang, setBoomerang] = useState(false);
  const [grid, setGrid] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [beauty, setBeauty] = useState(true);
  const [portrait, setPortrait] = useState(false);
  const [dual, setDual] = useState(false);
  const [mirrorFrontCamera, setMirrorFrontCamera] = useState(true);
  const [timer, setTimer] = useState<0 | 3 | 10>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [screenFlash, setScreenFlash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [effectIndex, setEffectIndex] = useState(0);
  const [tool, setTool] = useState<Tool>(null);
  const [caption, setCaption] = useState('');
  const [draftText, setDraftText] = useState('');

  // Reapply camera preferences whenever returning from Camera settings.
  useFocusEffect(useCallback(() => {
    let active = true;
    void getCameraPreferences().then((saved) => {
      if (!active) return;
      setVideoMode(saved.defaultMode === 'video');
      setGrid(saved.grid);
      setTimer(saved.timer);
      setBeauty(saved.beauty);
      setPortrait(saved.portrait);
      setDual(saved.dual);
      setMirrorFrontCamera(saved.mirrorFrontCamera);
    });
    return () => { active = false; };
  }, []));
  const [quickSticker, setQuickSticker] = useState('');
  const [music, setMusic] = useState<{ id: string; title: string; artist: string } | null>(null);
  const [galleryUri, setGalleryUri] = useState<string | null>(null);
  const [facingPulse] = useState(() => new Animated.Value(0));

  const cameraRef = useRef<CameraView>(null);
  const cameraReadyRef = useRef(false);
  const previousVideoMode = useRef(videoMode);
  useEffect(() => {
    if (previousVideoMode.current === videoMode) return;
    previousVideoMode.current = videoMode;
    cameraReadyRef.current = false;
    setCameraReady(false);
  }, [videoMode]);
  const holdTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedAt = useRef(0);
  const recordingRef = useRef(false);
  const pendingRecord = useRef(false);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const captureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shortPress = useRef(true);
  const lastTap = useRef(0);
  const didRecord = useRef(false);
  const photoPending = useRef(false);

  /* The newest photo in the library, for the thumbnail. */
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const status = await MediaLibrary.getPermissionsAsync();
        if (!status.granted) return;
        const page = await MediaLibrary.getAssetsAsync({
          first: 1,
          mediaType: 'photo',
          sortBy: [MediaLibrary.SortBy.creationTime],
        });
        if (alive) setGalleryUri(page.assets[0]?.uri ?? null);
      } catch {
        // No library, no thumbnail; the icon still opens the picker.
      }
    })();
    return () => {
      alive = false;
      if (holdTimeout.current) clearTimeout(holdTimeout.current);
      if (recordTimer.current) clearInterval(recordTimer.current);
      if (countdownTimer.current) clearInterval(countdownTimer.current);
      if (captureTimer.current) clearTimeout(captureTimer.current);
    };
  }, []);

  /** Editor route with every choice attached. */
  const openEditor = (
    uri: string,
    kind: 'photo' | 'video' | 'boomerang',
    durationMs: number
  ) => {
    const query = [
      `uri=${encodeURIComponent(uri)}`,
      `kind=${kind}`,
      `duration=${durationMs}`,
      caption ? `caption=${encodeURIComponent(caption)}` : '',
      quickSticker ? `sticker=${encodeURIComponent(quickSticker)}` : '',
      effectIndex ? `effect=${encodeURIComponent(STORY_EFFECTS[effectIndex])}` : '',
      music ? `musicId=${encodeURIComponent(music.id)}` : '',
      music ? `musicTitle=${encodeURIComponent(music.title)}` : '',
      music ? `musicArtist=${encodeURIComponent(music.artist)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    go(`/story/editor?${query}`);
  };

  const capturePhoto = async () => {
    if (!cameraRef.current || !cameraReadyRef.current || busy) {
      photoPending.current = false;
      return;
    }
    setBusy(true);
    namedHaptic();
    try {
      if (facing === 'front') {
        // Screen flash: white light in front of the face, not the LED.
        setScreenFlash(true);
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      setScreenFlash(false);
      if (photo?.uri) {
        openEditor(photo.uri, 'photo', STORY_DURATION.photo);
      } else {
        flash('The shutter did not return a photo');
      }
    } catch {
      setScreenFlash(false);
      flash('Camera is not ready yet');
    } finally {
      setBusy(false);
      photoPending.current = false;
    }
  };

  const requestPhoto = () => {
    if (!cameraReadyRef.current || countdown !== null || photoPending.current) return;
    photoPending.current = true;
    // Hands-free uses the 3 second timer even when the timer is off.
    const seconds = timer || (handsFree ? 3 : 0);
    if (!seconds) {
      void capturePhoto();
      return;
    }
    setCountdown(seconds);
    countdownTimer.current = setInterval(() => {
      setCountdown((value) => {
        if (value === null) return null;
        if (value <= 1) {
          if (countdownTimer.current) clearInterval(countdownTimer.current);
          void capturePhoto();
          return null;
        }
        return value - 1;
      });
    }, 1000);
  };

  const beginRecording = async () => {
    if (!cameraRef.current || !cameraReadyRef.current || recordingRef.current) return;
    recordingRef.current = true;
    didRecord.current = true;
    startedAt.current = Date.now();
    setRecording(true);
    namedHaptic();
    recordTimer.current = setInterval(() => {
      setRecordSeconds(Math.min(60, (Date.now() - startedAt.current) / 1000));
    }, 100);
    try {
      const video = await cameraRef.current.recordAsync({ maxDuration: 60 });
      const seconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
      if (recordTimer.current) clearInterval(recordTimer.current);
      setRecordSeconds(0);
      recordingRef.current = false;
      setRecording(false);
      setVideoMode(false);
      if (video?.uri) {
        if (boomerang) {
          openEditor(video.uri, 'boomerang', STORY_DURATION.boomerang);
        } else {
          openEditor(video.uri, 'video', seconds * 1000);
        }
      }
    } catch {
      if (recordTimer.current) clearInterval(recordTimer.current);
      recordingRef.current = false;
      setRecording(false);
      setVideoMode(false);
      setRecordSeconds(0);
      flash('Recording stopped');
    }
  };

  const startHold = () => {
    if (busy) return;
    shortPress.current = false;
    holdTimeout.current = setTimeout(() => {
      shortPress.current = false;
      pendingRecord.current = true;
      // The camera restarts in video mode; onCameraReady starts the file.
      setVideoMode(true);
      captureTimer.current = setTimeout(() => {
        if (pendingRecord.current && cameraReadyRef.current) {
          pendingRecord.current = false;
          void beginRecording();
        }
      }, 900);
      namedHaptic();
    }, 320);
  };

  const endHold = () => {
    if (holdTimeout.current) clearTimeout(holdTimeout.current);
    if (recordingRef.current) {
      cameraRef.current?.stopRecording();
      return;
    }
    if (pendingRecord.current) {
      pendingRecord.current = false;
      if (captureTimer.current) clearTimeout(captureTimer.current);
      setVideoMode(false);
      return;
    }
    if (shortPress.current || Date.now() - startedAt.current < 500) {
      requestPhoto();
    }
    shortPress.current = true;
  };

  const flip = () => {
    namedHaptic();
    cameraReadyRef.current = false;
    setCameraReady(false);
    setCameraError('');
    setFacing((value) => (value === 'back' ? 'front' : 'back'));
    // 180° turn of the flip control, so the switch reads as a physical turn.
    facingPulse.setValue(0);
    Animated.timing(facingPulse, {
      toValue: 1,
      duration: 260,
      useNativeDriver: true,
    }).start(() => facingPulse.setValue(0));
  };

  const pickFromLibrary = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.9,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const isVideo = asset.type === 'video' || (asset.duration ?? 0) > 0;
      const duration = Math.max(1000, asset.duration ?? STORY_DURATION.videoFallback);
      openEditor(asset.uri, isVideo ? 'video' : 'photo', duration);
    } catch {
      flash('Could not open the library');
    }
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={STORY.text} />
        <Text style={styles.hint}>Starting the camera…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Ionicons name="camera-outline" size={52} color={STORY.text} />
        <Text style={styles.permissionTitle}>Camera access is off</Text>
        <Text style={styles.hint}>
          Turn on camera access to take a photo or a video for your story. You can
          still pick one from the library.
        </Text>
        <Pressable
          onPress={() => void requestPermission()}
          style={styles.primary}
          accessibilityRole="button"
          accessibilityLabel="Allow camera"
        >
          <Text style={styles.primaryText}>Allow camera</Text>
        </Pressable>
        <Pressable
          onPress={() => Linking.openSettings()}
          style={styles.outline}
          accessibilityRole="button"
          accessibilityLabel="Open device settings"
        >
          <Text style={styles.outlineText}>Open settings</Text>
        </Pressable>
        <Pressable onPress={() => void pickFromLibrary()} style={styles.outline} accessibilityRole="button">
          <Text style={styles.outlineText}>Use the library</Text>
        </Pressable>
        <Pressable onPress={() => goBack('/home')} style={styles.linkButton}>
          <Text style={styles.linkText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  const flipRotation = facingPulse.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <View style={styles.screen}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        flash={flashMode}
        mode={videoMode ? 'video' : 'picture'}
        mirror={facing === 'front' && mirrorFrontCamera}
        onCameraReady={() => {
          cameraReadyRef.current = true;
          setCameraReady(true);
          setCameraError('');
          if (pendingRecord.current) {
            pendingRecord.current = false;
            if (captureTimer.current) clearTimeout(captureTimer.current);
            void beginRecording();
          }
        }}
        onMountError={({ message }) => {
          cameraReadyRef.current = false;
          setCameraReady(false);
          setCameraError(message || 'The camera could not be started.');
        }}
      />
      {!cameraReady && !cameraError ? (
        <View pointerEvents="none" style={styles.cameraStatus}>
          <ActivityIndicator color={STORY.text} />
          <Text style={styles.hint}>Starting camera…</Text>
        </View>
      ) : null}
      {cameraError ? (
        <View style={styles.cameraError}>
          <Text style={styles.hint}>{cameraError}</Text>
          <Pressable onPress={() => void Linking.openSettings()} style={styles.outline} accessibilityRole="button">
            <Text style={styles.outlineText}>Open Settings</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Effects are a tint over the preview; the editor applies the same one. */}
      {effectIndex > 0 ? <View style={[styles.effect, effectTint(effectIndex)]} pointerEvents="none" /> : null}
      {grid ? (
        <View style={styles.grid} pointerEvents="none">
          <View style={styles.gridLineV} />
          <View style={styles.gridLineV2} />
          <View style={styles.gridLineH} />
          <View style={styles.gridLineH2} />
        </View>
      ) : null}

      {/* Double-tap the preview to flip, as on Instagram. The controls sit
          above this layer, so their taps still work. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          const now = Date.now();
          if (now - lastTap.current < 320) {
            lastTap.current = 0;
            flip();
          } else {
            lastTap.current = now;
          }
        }}
        accessibilityLabel="Camera preview, double tap to flip camera"
      />

      {/* Screen flash for the front camera. */}
      {screenFlash ? <View style={styles.screenFlash} pointerEvents="none" /> : null}

      {/* Countdown 3 / 2 / 1 for the timer. */}
      {countdown !== null ? (
        <View style={styles.countdownWrap} pointerEvents="none">
          <Text style={styles.countdownText}>{countdown}</Text>
        </View>
      ) : null}

      {/* Dual mode: the back is full-screen, the front is a small circle. */}
      {dual ? (
        <View style={[styles.dual, { top: insets.top + 64 }]} pointerEvents="none">
          <CameraView style={styles.dualCamera} facing="front" mirror={mirrorFrontCamera} />
          <Text style={styles.dualLabel}>Dual</Text>
        </View>
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => {
            if (recording) cameraRef.current?.stopRecording();
            goBack('/home');
          }}
          style={styles.circle}
          accessibilityRole="button"
          accessibilityLabel="Close camera"
        >
          <Ionicons name="close" size={24} color={STORY.text} />
        </Pressable>

        <Pressable
          onPress={() => {
            namedHaptic();
            setFlashMode((value) => (value === 'off' ? 'auto' : value === 'auto' ? 'on' : 'off'));
          }}
          style={styles.circle}
          accessibilityRole="button"
          accessibilityLabel={`Flash ${flashMode}, change`}
        >
          <Ionicons
            name={flashMode === 'off' ? 'flash-off' : flashMode === 'auto' ? 'flash-outline' : 'flash'}
            size={21}
            color={STORY.text}
          />
          {flashMode !== 'off' ? <Text style={styles.badge}>{flashMode === 'auto' ? 'A' : 'ON'}</Text> : null}
        </Pressable>

        <Text style={styles.cameraTitle}>{facing === 'back' ? 'Back camera' : 'Selfie'}</Text>

        <Pressable
          onPress={() => go('/story/settings')}
          style={styles.circle}
          accessibilityRole="button"
          accessibilityLabel="Story settings"
        >
          <Ionicons name="settings-outline" size={21} color={STORY.text} />
        </Pressable>
      </View>

      {/* Writing / stickers / music chosen before the shot; the editor keeps them. */}
      <View style={[styles.tools, { bottom: insets.bottom + 200 }]}>
        <ToolButton icon="text" label="Text" active={Boolean(caption)} onPress={() => { setDraftText(caption); setTool('text'); }} />
        <ToolButton icon="happy-outline" label="Sticker" active={Boolean(quickSticker)} onPress={() => setTool('sticker')} />
        <ToolButton icon="musical-notes-outline" label="Music" active={Boolean(music)} onPress={() => setTool('music')} />
        <ToolButton
          icon="color-wand-outline"
          label={STORY_EFFECTS[effectIndex]}
          active={effectIndex > 0}
          onPress={() => setEffectIndex((value) => (value + 1) % STORY_EFFECTS.length)}
        />
        <ToolButton
          icon="repeat"
          label="Boomerang"
          active={boomerang}
          onPress={() => {
            setBoomerang((value) => !value);
            flash(boomerang ? 'Boomerang off' : 'Boomerang on: hold the shutter');
          }}
        />
        <ToolButton icon="grid-outline" label="Layout" active={grid} onPress={() => setGrid((value) => !value)} />
        <ToolButton
          icon="timer-outline"
          label="Hands-free"
          active={handsFree}
          onPress={() => setHandsFree((value) => !value)}
        />
      </View>

      {/* Front camera extras. */}
      {facing === 'front' ? (
        <View style={[styles.frontChips, { bottom: insets.bottom + 176 }]}>
          <Chip label="Beauty" active={beauty} onPress={() => setBeauty((value) => !value)} />
          <Chip label="Portrait" active={portrait} onPress={() => setPortrait((value) => !value)} />
          <Chip label={timer ? `${timer}s` : 'Timer'} active={timer > 0} onPress={() => setTimer(timer === 0 ? 3 : timer === 3 ? 10 : 0)} />
          <Chip label="Dual" active={dual} onPress={() => setDual((value) => !value)} />
        </View>
      ) : null}

      {/* Capture row: gallery, shutter (tap / hold), flip. */}
      <View style={[styles.captureRow, { bottom: insets.bottom + 92 }]}>
        <Pressable
          onPress={() => void pickFromLibrary()}
          style={[styles.gallery, galleryUri ? styles.galleryFilled : null]}
          accessibilityRole="button"
          accessibilityLabel="Open the photo library"
        >
          {galleryUri ? (
            <Image source={{ uri: galleryUri }} style={styles.galleryImage} />
          ) : (
            <Ionicons name="images-outline" size={22} color={STORY.text} />
          )}
        </Pressable>

        <View style={styles.shutterWrap}>
          <Pressable
            onPressIn={() => {
              startedAt.current = Date.now();
              shortPress.current = true;
              didRecord.current = false;
              photoPending.current = false;
              startHold();
            }}
            onPressOut={endHold}
            onPress={() => {
              // A plain tap is a photo; a hold already recorded or is about to.
              if (!didRecord.current && !recordingRef.current && !pendingRecord.current) {
                requestPhoto();
              }
            }}
            style={[
              styles.shutter,
              { width: shutterSize, height: shutterSize, borderRadius: shutterSize / 2 },
              recording && styles.shutterRecording,
            ]}
            accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop recording' : 'Take a photo, hold to record'}
          >
            <View
              style={[
                styles.shutterInner,
                {
                  width: shutterSize - 18,
                  height: shutterSize - 18,
                  borderRadius: (shutterSize - 18) / 2,
                },
                recording && styles.shutterInnerRecording,
              ]}
            />
            {recording ? <Text style={styles.recordTime}>{Math.floor(recordSeconds)}s</Text> : null}
          </Pressable>
          <Text style={styles.shutterHint}>
            {recording ? 'Release to stop' : boomerang ? 'Hold for a boomerang' : 'Tap photo · hold video'}
          </Text>
          {recording ? (
            <View style={styles.recordTrack}>
              <View style={[styles.recordFill, { width: `${Math.min(100, (recordSeconds / 60) * 100)}%` as `${number}%` }]} />
            </View>
          ) : null}
        </View>

        <Pressable
          onPress={flip}
          style={styles.circle}
          accessibilityRole="button"
          accessibilityLabel={`Switch to the ${facing === 'back' ? 'front' : 'back'} camera`}
        >
          <Animated.View style={{ transform: [{ rotate: flipRotation }] }}>
            <Ionicons name="camera-reverse-outline" size={25} color={STORY.text} />
          </Animated.View>
        </Pressable>
      </View>

      {/* Tabs: Story stays here, the others open their own create flow. */}
      <View style={[styles.tabs, { paddingBottom: insets.bottom + 12 }]}>
        <Tab label="Post" onPress={() => go('/create/select')} />
        <Tab label="Story" active onPress={() => {}} />
        <Tab label="Reel" onPress={() => go('/create/reel')} />
        <Tab label="Live" onPress={() => go('/create/live')} />
      </View>

      {/* Text / sticker / music sheets. */}
      <Modal visible={tool !== null} transparent animationType="slide" onRequestClose={() => setTool(null)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setTool(null)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.handle} />
          {tool === 'text' ? (
            <>
              <Text style={styles.sheetTitle}>Text on your story</Text>
              <TextInput
                value={draftText}
                onChangeText={setDraftText}
                placeholder="Say something…"
                placeholderTextColor={STORY.muted}
                style={styles.input}
                autoFocus
              />
              <Pressable
                onPress={() => {
                  setCaption(draftText.trim());
                  setTool(null);
                }}
                style={styles.primary}
              >
                <Text style={styles.primaryText}>Add text</Text>
              </Pressable>
            </>
          ) : null}
          {tool === 'sticker' ? (
            <>
              <Text style={styles.sheetTitle}>Quick sticker</Text>
              <View style={styles.stickerGrid}>
                {QUICK_STICKERS.map((emoji) => (
                  <Pressable
                    key={emoji}
                    onPress={() => {
                      setQuickSticker(emoji);
                      setTool(null);
                    }}
                    style={[styles.emojiCell, quickSticker === emoji && styles.emojiCellActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`Sticker ${emoji}`}
                  >
                    <Text style={styles.emoji}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.hint}>More stickers are in the editor.</Text>
            </>
          ) : null}
          {tool === 'music' ? (
            <StoryMusicPicker
              selected={music?.id}
              onSelect={(track) => {
                setMusic(track);
                setTool(null);
                flash(`${track.title} added`);
              }}
              onRemove={() => {
                setMusic(null);
                setTool(null);
              }}
            />
          ) : null}
          <Pressable onPress={() => setTool(null)} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

function effectTint(index: number) {
  const tints = ['transparent', 'rgba(255,196,120,0.18)', 'rgba(255,255,255,0.10)', 'rgba(80,140,255,0.16)', 'rgba(255,160,80,0.16)', 'rgba(120,180,255,0.14)'];
  return { backgroundColor: tints[index % tints.length] };
}

function ToolButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.toolButton, active && styles.toolButtonActive]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={19} color={active ? '#000000' : STORY.text} />
      <Text style={[styles.toolLabel, active && styles.toolLabelActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Tab({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.tab} accessibilityRole="tab" accessibilityLabel={label}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: STORY.background },
  cameraStatus: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: 'rgba(0,0,0,0.22)' },
  cameraError: { position: 'absolute', left: 24, right: 24, top: '42%', alignItems: 'center', gap: 8, padding: 16, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.82)' },
  center: {
    flex: 1,
    backgroundColor: STORY.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    gap: 12,
  },
  hint: { color: 'rgba(255,255,255,0.8)', fontSize: 13, textAlign: 'center' },
  permissionTitle: { color: STORY.text, fontSize: 20, fontWeight: '700' },
  primary: {
    backgroundColor: STORY.blue,
    borderRadius: 10,
    paddingHorizontal: 22,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  outline: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    borderRadius: 10,
    paddingHorizontal: 22,
    paddingVertical: 10,
  },
  outlineText: { color: STORY.text, fontSize: 14, fontWeight: '600' },
  linkButton: { padding: 8 },
  linkText: { color: STORY.muted, fontSize: 13 },
  effect: { ...StyleSheet.absoluteFillObject },
  grid: { ...StyleSheet.absoluteFillObject },
  gridLineV: { position: 'absolute', left: '33.33%', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.35)' },
  gridLineV2: { position: 'absolute', left: '66.66%', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.35)' },
  gridLineH: { position: 'absolute', top: '33.33%', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.35)' },
  gridLineH2: { position: 'absolute', top: '66.66%', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.35)' },
  screenFlash: { ...StyleSheet.absoluteFillObject, backgroundColor: '#FFFFFF' },
  countdownWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  countdownText: { color: STORY.text, fontSize: 88, fontWeight: '800' },
  dual: {
    position: 'absolute',
    right: 14,
    width: 96,
    height: 140,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#111111',
  },
  dualCamera: { flex: 1 },
  dualLabel: {
    position: 'absolute',
    bottom: 4,
    alignSelf: 'center',
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
  circle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    bottom: 2,
    color: STORY.text,
    fontSize: 8,
    fontWeight: '800',
  },
  cameraTitle: { flex: 1, color: STORY.text, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  tools: { position: 'absolute', right: 10, gap: 2, alignItems: 'flex-end' },
  toolButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.35)',
    minWidth: 74,
    justifyContent: 'center',
  },
  toolButtonActive: { backgroundColor: '#FFFFFF' },
  toolLabel: { color: STORY.text, fontSize: 11, fontWeight: '600', maxWidth: 70 },
  toolLabelActive: { color: '#000000' },
  frontChips: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    // Above the shutter row, which is tall enough to reach this line.
    zIndex: 5,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  chipActive: { backgroundColor: '#FFFFFF' },
  chipText: { color: STORY.text, fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: '#000000' },
  captureRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
  },
  gallery: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    overflow: 'hidden',
  },
  galleryFilled: { borderWidth: 0 },
  galleryImage: { width: '100%', height: '100%' },
  shutterWrap: { alignItems: 'center', gap: 6 },
  shutter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: STORY.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterRecording: { borderColor: STORY.heart },
  shutterInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#FFFFFF' },
  shutterInnerRecording: { width: 32, height: 32, borderRadius: 8, backgroundColor: STORY.heart },
  shutterHint: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '600' },
  recordTime: {
    position: 'absolute',
    bottom: -18,
    color: STORY.text,
    fontSize: 11,
    fontWeight: '700',
  },
  recordTrack: {
    width: 120,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
    overflow: 'hidden',
  },
  recordFill: { height: 3, backgroundColor: STORY.heart },
  tabs: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  tab: { paddingHorizontal: 14, paddingVertical: 4 },
  tabText: { color: 'rgba(255,255,255,0.65)', fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: STORY.text },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: STORY.sheet,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    paddingHorizontal: 16,
    gap: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#5A5A5A',
  },
  sheetTitle: { color: STORY.text, fontSize: 15, fontWeight: '700', textAlign: 'center', paddingTop: 6 },
  input: {
    backgroundColor: STORY.input,
    borderRadius: 10,
    color: STORY.text,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
  },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  emojiCell: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: STORY.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiCellActive: { borderWidth: 2, borderColor: '#FFFFFF' },
  emoji: { fontSize: 26 },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  trackIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: STORY.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackText: { flex: 1 },
  trackTitle: { color: STORY.text, fontSize: 14, fontWeight: '600' },
  trackArtist: { color: STORY.muted, fontSize: 12, marginTop: 1 },
  cancel: { alignItems: 'center', paddingVertical: 12, borderRadius: 10, backgroundColor: STORY.input },
  cancelText: { color: STORY.text, fontSize: 15, fontWeight: '600' },
});

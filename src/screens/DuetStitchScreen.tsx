import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from 'expo-camera';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ActivityIndicator as Spinner,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchPostById } from '@/lib/api';
import type { MediaSource } from '@/lib/feed';
import { composeDuet, downloadSourceVideo, type LocalVideoClip } from '@/lib/media/duetStitch';
import { openCreatePostEditor } from '@/src/navigation/createFlow';
import { recordedVideoDuration } from '@/src/screens/cameraRecording';
import { useProfileStore } from '@/store/profileStore';
import type { MediaAsset } from '@/src/types/create';

function sourceUri(source: MediaSource | undefined): string {
  if (!source) return '';
  if (typeof source === 'string') return source;
  if (typeof source === 'number') return '';
  return source.uri ?? '';
}

export function DuetStitchScreen() {
  const params = useLocalSearchParams<{ mode?: string; postId?: string }>();
  const mode: 'duet' | 'stitch' = params.mode === 'stitch' ? 'stitch' : 'duet';
  const postId = Array.isArray(params.postId) ? params.postId[0] : params.postId;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const cameraRef = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>('front');
  const [source, setSource] = useState<LocalVideoClip | null>(null);
  const [author, setAuthor] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [processing, setProcessing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);

  const playable = Boolean(source?.uri);
  const player = useVideoPlayer(playable ? { uri: source!.uri } : null, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    if (!player) return;
    if (source) {
      try {
        player.loop = true;
        player.muted = true;
        player.play();
      } catch {
        // The player starts when the view mounts.
      }
    }
  }, [player, source]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (!postId) {
        setError('No video was chosen.');
        setLoading(false);
        return;
      }
      try {
        const post = await fetchPostById(postId);
        if (!alive) return;
        if (!post) {
          setError('This video is not available.');
          return;
        }
        const video = post.media.find((item) => item.type === 'video');
        const url = sourceUri(video?.url);
        if (!video || !url) {
          setError(`This post has no video for a ${mode}.`);
          return;
        }
        if (!post.allowReuse && post.author.username !== me) {
          setError(`@${post.author.username} turned off reuse and ${mode}s for this post.`);
          return;
        }
        setAuthor(post.author.username);
        const localUri = await downloadSourceVideo(url);
        if (!alive) return;
        setSource({
          uri: localUri,
          width: video.width || 1080,
          height: video.height || 1920,
          duration: video.duration && video.duration > 0 ? video.duration : 15,
        });
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : 'Could not load this video.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [postId, mode, me]);

  const maxSeconds = useMemo(() => {
    if (mode === 'stitch') return 60;
    const length = source?.duration ?? 15;
    return Math.max(3, Math.min(60, Math.floor(length)));
  }, [mode, source?.duration]);

  const finishRecording = useCallback(
    async (uri: string, elapsedFallback: number) => {
      if (!source) return;
      setProcessing(true);
      try {
        const measured = await recordedVideoDuration(uri, elapsedFallback);
        const duration = Math.max(1, measured);
        if (mode === 'stitch') {
          const sourceLength = Math.min(source.duration, 15);
          const sourceAsset: MediaAsset = {
            id: `stitch-source-${Date.now()}`,
            uri: source.uri,
            type: 'video',
            width: source.width,
            height: source.height,
            duration: sourceLength,
            trim: { start: 0, end: sourceLength },
          };
          const recordedAsset: MediaAsset = {
            id: `stitch-clip-${Date.now()}`,
            uri,
            type: 'video',
            width: 1080,
            height: 1920,
            duration,
          };
          if (!openCreatePostEditor([sourceAsset, recordedAsset], { replace: true })) {
            setError('Could not open the editor.');
            return;
          }
          return;
        }
        const recorded: LocalVideoClip = { uri, width: 1080, height: 1920, duration };
        const composed = await composeDuet(recorded, source);
        const asset: MediaAsset = {
          id: `duet-${Date.now()}`,
          uri: composed.uri,
          type: 'video',
          width: 1080,
          height: 1920,
          duration: composed.durationMs / 1000,
        };
        if (!openCreatePostEditor([asset], { replace: true })) {
          setError('Could not open the editor.');
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : `Could not make this ${mode}.`);
      } finally {
        setProcessing(false);
      }
    },
    [mode, source]
  );

  const startRecording = async () => {
    if (recording || processing) return;
    if (!cameraPermission?.granted) {
      const result = await requestCameraPermission();
      if (!result.granted) {
        setError('Camera permission is needed to record.');
        return;
      }
    }
    if (!micPermission?.granted) {
      const result = await requestMicPermission();
      if (!result.granted) {
        setError('Microphone permission is needed to record.');
        return;
      }
    }
    setError('');
    // After a first-time permission grant the camera view needs one render to mount.
    let camera = cameraRef.current;
    for (let attempt = 0; !camera && attempt < 12; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      camera = cameraRef.current;
    }
    if (!camera) {
      setError('The camera is still starting. Tap record again.');
      return;
    }
    setRecording(true);
    setSeconds(0);
    startedAt.current = Date.now();
    timerRef.current = setInterval(() => {
      setSeconds(Math.min(maxSeconds, (Date.now() - startedAt.current) / 1000));
    }, 100);
    try {
      const video = await camera.recordAsync({ maxDuration: maxSeconds });
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecording(false);
      const elapsed = (Date.now() - startedAt.current) / 1000;
      if (video?.uri) await finishRecording(video.uri, elapsed);
      else setError('No video was recorded. Try again.');
    } catch {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecording(false);
      setError('Could not record the video. Try again.');
    }
  };

  const stopRecording = () => {
    cameraRef.current?.stopRecording();
  };

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  };

  const busy = loading || processing;
  const topPad = insets.top + 8;
  const bottomPad = Math.max(insets.bottom, 16) + 12;

  if (loading) {
    return (
      <View style={styles.root}>
        <ActivityIndicator color="#fff" style={styles.centerLoader} />
        <Text style={styles.loadingText}>Loading video…</Text>
      </View>
    );
  }

  if (!source) {
    return (
      <View style={styles.root}>
        <Pressable onPress={close} style={[styles.back, { top: topPad, left: 12 }]} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="chevron-back" size={28} color="#fff" />
        </Pressable>
        <Text style={styles.errorTitle}>{error || `Could not start this ${mode}.`}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {mode === 'duet' ? (
        <View style={styles.split}>
          <View style={styles.half}>
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
          </View>
          <View style={styles.half}>
            {cameraPermission?.granted ? (
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={facing}
                mode="video"
                mirror={facing === 'front'}
              />
            ) : (
              <View style={styles.permissionBox}>
                <Ionicons name="videocam-outline" size={38} color="#fff" />
                <Text style={styles.permissionText}>Allow camera access to record your duet.</Text>
                <Pressable onPress={() => void requestCameraPermission()} style={styles.permissionButton} accessibilityRole="button">
                  <Text style={styles.permissionButtonText}>Allow camera</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      ) : (
        <>
          <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
          <View style={styles.pip}>
            {cameraPermission?.granted ? (
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={facing}
                mode="video"
                mirror={facing === 'front'}
              />
            ) : (
              <Pressable onPress={() => void requestCameraPermission()} style={styles.pipPermission} accessibilityRole="button">
                <Ionicons name="videocam-outline" size={26} color="#fff" />
                <Text style={styles.pipPermissionText}>Allow camera</Text>
              </Pressable>
            )}
          </View>
        </>
      )}

      <View pointerEvents="none" style={[styles.topShade, { paddingTop: topPad }]}>
        <Text style={styles.modeTitle}>{mode === 'duet' ? 'Duet' : 'Stitch'}</Text>
        <Text style={styles.modeSubtitle}>with @{author}</Text>
      </View>

      <Pressable onPress={close} style={[styles.back, { top: topPad, left: 12 }]} accessibilityRole="button" accessibilityLabel="Close">
        <Ionicons name="chevron-back" size={28} color="#fff" />
      </Pressable>
      <Pressable
        onPress={() => setFacing((current) => (current === 'front' ? 'back' : 'front'))}
        style={[styles.flip, { top: topPad, right: 12 }]}
        accessibilityRole="button"
        accessibilityLabel="Switch camera">
        <Ionicons name="camera-reverse-outline" size={24} color="#fff" />
      </Pressable>

      {mode === 'stitch' && !recording && !processing ? (
        <View pointerEvents="none" style={styles.stitchHint}>
          <Text style={styles.stitchHintText}>
            The original clip plays first, then your recording. The original is trimmed to 15 seconds.
          </Text>
        </View>
      ) : null}

      {processing ? (
        <View style={styles.processing}>
          <Spinner color="#fff" size="large" />
          <Text style={styles.processingText}>{mode === 'duet' ? 'Making your duet…' : 'Opening editor…'}</Text>
        </View>
      ) : null}

      {error ? <Text style={[styles.errorBanner, { bottom: bottomPad + 96 }]}>{error}</Text> : null}

      {!processing ? (
        <View pointerEvents="box-none" style={[styles.controls, { paddingBottom: bottomPad }]}>
          <View style={styles.controlSide} />
          <Pressable
            onPress={() => (recording ? stopRecording() : void startRecording())}
            disabled={busy && !recording}
            style={styles.recordButton}
            accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop recording' : `Record ${mode}`}>
            <View style={[styles.recordInner, recording ? styles.recordStop : null]} />
          </Pressable>
          <View style={[styles.controlSide, styles.timerSide]}>
            {recording ? (
              <Text style={styles.timer}>
                {Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, '0')} / {maxSeconds}s
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  split: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', gap: 1, backgroundColor: '#000' },
  half: { flex: 1, backgroundColor: '#0B0B0B', overflow: 'hidden' },
  topShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
    paddingBottom: 28,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  modeTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  modeSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 2 },
  back: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    zIndex: 4,
  },
  flip: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    zIndex: 4,
  },
  pip: {
    position: 'absolute',
    right: 14,
    bottom: 150,
    width: 104,
    height: 150,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#fff',
    backgroundColor: '#111',
    zIndex: 3,
  },
  pipPermission: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 4 },
  pipPermissionText: { color: '#fff', fontSize: 10, textAlign: 'center' },
  permissionBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18 },
  permissionText: { color: '#fff', fontSize: 13, textAlign: 'center' },
  permissionButton: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 },
  permissionButtonText: { color: '#000', fontWeight: '700', fontSize: 12 },
  stitchHint: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 150,
    backgroundColor: 'rgba(0,0,0,0.58)',
    borderRadius: 10,
    padding: 10,
    zIndex: 2,
  },
  stitchHintText: { color: '#fff', fontSize: 12, textAlign: 'center', lineHeight: 17 },
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  controlSide: { flex: 1 },
  timerSide: { alignItems: 'flex-end' },
  recordButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FE2C55' },
  recordStop: { width: 28, height: 28, borderRadius: 6, backgroundColor: '#FE2C55' },
  timer: { color: '#fff', fontSize: 12, fontWeight: '700' },
  processing: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    zIndex: 6,
  },
  processingText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  errorBanner: {
    position: 'absolute',
    left: 20,
    right: 20,
    backgroundColor: 'rgba(180,30,50,0.9)',
    color: '#fff',
    fontSize: 13,
    textAlign: 'center',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    zIndex: 7,
  },
  centerLoader: { marginTop: '55%' },
  loadingText: { color: '#fff', textAlign: 'center', marginTop: 12 },
  errorTitle: { color: '#fff', fontSize: 16, textAlign: 'center', marginTop: '50%', paddingHorizontal: 32, lineHeight: 23 },
});

/**
 * Camera stage used by the photo tab, the video tab, reels and stories.
 *
 * It owns the camera permission, the front/back switch, the flash and the
 * capture buttons. The parent decides what to do with the result (preview,
 * edit, publish). `maxDuration` limits a video recording in seconds.
 */
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CreateMedia } from '@/store/createStore';

export function CameraCapture({
  mode,
  maxDuration,
  onCapture,
  topInset = 0,
}: {
  mode: 'photo' | 'video';
  maxDuration?: number;
  onCapture: (media: CreateMedia) => void;
  topInset?: number;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [flash, setFlash] = useState<'off' | 'on'>('off');
  const [busy, setBusy] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  if (!permission) {
    return (
      <View style={styles.center}>
        <Text style={styles.hint}>Starting camera…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Ionicons name="camera-outline" size={46} color="#FFFFFF" />
        <Text style={styles.hint}>Camera access is needed to take a photo or video.</Text>
        <Pressable onPress={() => void requestPermission()} style={styles.permissionButton} accessibilityRole="button">
          <Text style={styles.permissionText}>Allow camera</Text>
        </Pressable>
      </View>
    );
  }

  const capturePhoto = async () => {
    if (busy || !cameraRef.current) return;
    setBusy(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });
      if (photo) {
        onCapture({
          uri: photo.uri,
          type: 'image',
          width: photo.width ?? 0,
          height: photo.height ?? 0,
        });
      }
    } catch {
      // The shutter failed (camera busy); the user can tap again.
    } finally {
      setBusy(false);
    }
  };

  const toggleRecording = async () => {
    if (!cameraRef.current) return;
    if (busy) {
      cameraRef.current.stopRecording();
      return;
    }
    setBusy(true);
    try {
      // `recordAsync` resolves when the recording stops or hits maxDuration.
      const video = await cameraRef.current.recordAsync({ maxDuration });
      if (video) {
        onCapture({
          uri: video.uri,
          type: 'video',
          width: 0,
          height: 0,
          duration: maxDuration ?? 15,
        });
      }
    } catch {
      // Recording was cancelled.
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing={facing} flash={flash} mode={mode === 'video' ? 'video' : 'picture'} />

      <View style={[styles.topControls, { paddingTop: topInset + 8 }]}>
        <Pressable
          onPress={() => setFlash(flash === 'on' ? 'off' : 'on')}
          style={styles.circleButton}
          accessibilityRole="button"
          accessibilityLabel={flash === 'on' ? 'Turn flash off' : 'Turn flash on'}>
          <Ionicons name={flash === 'on' ? 'flash' : 'flash-off'} size={20} color="#FFFFFF" />
        </Pressable>
        <Pressable
          onPress={() => setFacing(facing === 'back' ? 'front' : 'back')}
          style={styles.circleButton}
          accessibilityRole="button"
          accessibilityLabel="Flip camera">
          <Ionicons name="camera-reverse-outline" size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.shutterRow}>
        <Pressable
          onPress={() => (mode === 'video' ? void toggleRecording() : void capturePhoto())}
          style={[styles.shutter, busy && mode === 'video' ? styles.shutterRecording : null]}
          accessibilityRole="button"
          accessibilityLabel={mode === 'video' ? (busy ? 'Stop recording' : 'Start recording') : 'Take photo'}>
          <View style={mode === 'video' ? styles.shutterVideo : styles.shutterPhoto} />
        </Pressable>
        {mode === 'video' ? (
          <Text style={styles.hint}>
            {busy ? 'Recording… tap to stop' : maxDuration ? `Hold up to ${maxDuration}s` : 'Tap to record'}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000', gap: 12, padding: 24 },
  hint: { color: '#FFFFFF', fontSize: 13, textAlign: 'center' },
  permissionButton: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  permissionText: { color: '#000000', fontWeight: '700', fontSize: 14 },
  topControls: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  circleButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterRow: { position: 'absolute', bottom: 42, left: 0, right: 0, alignItems: 'center', gap: 8 },
  shutter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterRecording: { borderColor: '#FF3040' },
  shutterPhoto: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFFFFF' },
  shutterVideo: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FF3040' },
});

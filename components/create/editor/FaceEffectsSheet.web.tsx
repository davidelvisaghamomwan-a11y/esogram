import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import {
  FACE_EFFECT_OPTIONS,
  detectFaceLandmarksFromImage,
  drawFaceEffect,
  type FaceEffectId,
  type NormalizedFacePoint,
} from '@/lib/media/faceLandmarker.web';
import { editorChromeColors as chrome } from '@/lib/theme';

export interface FaceEffectsSheetProps {
  visible: boolean;
  sourceUri: string | undefined;
  onClose: () => void;
}

export function FaceEffectsSheet({ visible, sourceUri, onClose }: FaceEffectsSheetProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [effect, setEffect] = useState<FaceEffectId>('lipTint');
  const [strength, setStrength] = useState(75);
  const [faces, setFaces] = useState<NormalizedFacePoint[][]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'no-face' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!visible || !sourceUri) return;
    let cancelled = false;
    setStatus('loading');
    setErrorMsg('');
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      if (cancelled) return;
      imageRef.current = img;
      try {
        const detected = await detectFaceLandmarksFromImage(img);
        if (cancelled) return;
        setFaces(detected);
        setStatus(detected.length ? 'ready' : 'no-face');
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Face detector failed to load.');
      }
    };
    img.onerror = () => {
      if (cancelled) return;
      setStatus('error');
      setErrorMsg('Could not load this image for Face AR.');
    };
    img.src = sourceUri;
    return () => {
      cancelled = true;
    };
  }, [visible, sourceUri]);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;
    const maxW = 360;
    const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawFaceEffect(ctx, img, faces, effect, strength, w, h);
  }, [visible, faces, effect, strength, status]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.headerButton}>
            <Text style={styles.headerText}>Close</Text>
          </Pressable>
          <Text style={styles.title}>Face AR (Web Preview)</Text>
          <View style={styles.headerButton} />
        </View>

        <View style={styles.previewWrap}>
          {/* eslint-disable-next-line react/no-unknown-property */}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 12 }} />
          {status === 'loading' ? <Text style={styles.statusText}>Loading MediaPipe Face Landmarker…</Text> : null}
          {status === 'no-face' ? <Text style={styles.statusText}>No face detected in this frame.</Text> : null}
          {status === 'error' ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
        </View>

        <View style={styles.controls}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FACE_EFFECT_OPTIONS.map((item) => {
              const active = item.id === effect;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => setEffect(item.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {effect !== 'none' ? (
            <View style={styles.sliderRow}>
              <Text style={styles.sliderLabel}>Intensity {Math.round(strength)}%</Text>
              <CustomSlider
                min={0}
                max={100}
                value={strength}
                onChange={setStrength}
                onChangeEnd={setStrength}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: chrome.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerButton: { minWidth: 64, minHeight: 40, justifyContent: 'center' },
  headerText: { color: chrome.text, fontSize: 16, fontWeight: '600' },
  title: { color: chrome.text, fontSize: 16, fontWeight: '700' },
  previewWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  statusText: { color: chrome.muted, fontSize: 13 },
  errorText: { color: '#ff6b6b', fontSize: 13, textAlign: 'center' },
  controls: { paddingHorizontal: 16, paddingBottom: 24, gap: 14 },
  chips: { gap: 8, paddingVertical: 4 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  chipActive: { backgroundColor: '#ff2d55' },
  chipText: { color: chrome.text, fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: '#ffffff' },
  sliderRow: { gap: 6 },
  sliderLabel: { color: chrome.text, fontSize: 13, fontWeight: '500' },
});

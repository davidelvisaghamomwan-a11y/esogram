import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  detectFaceLandmarksFromImage,
  drawFaceEffect,
  type FaceEffectId,
  type NormalizedFacePoint,
} from '@/lib/media/faceLandmarker.web';

export interface LiveFaceArOverlayProps {
  active: boolean;
  effect: FaceEffectId;
  strength?: number;
}

export function LiveFaceArOverlay({ active, effect, strength = 80 }: LiveFaceArOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const facesRef = useRef<NormalizedFacePoint[][]>([]);
  const lastDetectRef = useRef(0);
  const detectingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!active || effect === 'none') {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let rafId = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const video = document.querySelector('video');
      if (canvas && video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const rect = video.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width || video.videoWidth));
        const h = Math.max(1, Math.round(rect.height || video.videoHeight));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const now = performance.now();
        if (!detectingRef.current && now - lastDetectRef.current > 120) {
          detectingRef.current = true;
          lastDetectRef.current = now;
          void detectFaceLandmarksFromImage(video)
            .then((detected) => {
              if (!cancelled) {
                facesRef.current = detected;
                setErrorMsg(null);
              }
            })
            .catch((err) => {
              if (!cancelled) {
                setErrorMsg(err instanceof Error ? err.message : 'Face AR could not load on this browser.');
              }
            })
            .finally(() => {
              detectingRef.current = false;
            });
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawFaceEffect(ctx, video, facesRef.current, effect, strength, w, h);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [active, effect, strength]);

  if (!active || effect === 'none') return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        style={{
          ...StyleSheet.flatten(StyleSheet.absoluteFillObject),
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          objectFit: 'cover',
        }}
      />
      {errorMsg ? (
        <View style={styles.errorBanner} pointerEvents="none">
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  errorBanner: {
    position: 'absolute',
    bottom: 96,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorText: {
    color: '#ff9b9b',
    fontSize: 12,
    textAlign: 'center',
  },
});

import { useEffect, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/** Draws four copies of the already playing video, without a second player. */
export function FourVideoPreview({ uri, strength, style, onError, fit = 'cover', mode = 'four' }: {
  uri: string;
  position: number;
  playing: boolean;
  rate: number;
  strength: number;
  fit?: 'cover' | 'contain';
  style?: StyleProp<ViewStyle>;
  onError?: () => void;
  onReadyChange?: (ready: boolean) => void;
  mode?: 'four' | 'motionBlur';
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const options = useRef({ strength, fit, onError });
  options.current = { strength, fit, onError };
  useEffect(() => {
    let frame = 0;
    let failed = false;
    const render = () => {
      const output = canvas.current;
      const parent = output?.parentElement?.parentElement;
      const video = parent?.querySelector('video');
      if (output && video && video.readyState >= 2 && video.videoWidth && video.videoHeight && options.current.strength > 0) {
        const bounds = output.parentElement;
        const width = Math.max(1, Math.round((bounds?.clientWidth ?? 1) * window.devicePixelRatio));
        const height = Math.max(1, Math.round((bounds?.clientHeight ?? 1) * window.devicePixelRatio));
        if (output.width !== width) output.width = width;
        if (output.height !== height) output.height = height;
        const context = output.getContext('2d');
        if (!context) {
          if (!failed) { failed = true; options.current.onError?.(); }
        } else {
          try {
            context.clearRect(0, 0, width, height);
            context.globalAlpha = Math.max(0, Math.min(1, options.current.strength / 100));
            const tileWidth = width / 2, tileHeight = height / 2;
            const scale = options.current.fit === 'cover'
              ? Math.max(tileWidth / video.videoWidth, tileHeight / video.videoHeight)
              : Math.min(tileWidth / video.videoWidth, tileHeight / video.videoHeight);
            const drawnWidth = video.videoWidth * scale, drawnHeight = video.videoHeight * scale;
            for (let row = 0; row < 2; row += 1) for (let column = 0; column < 2; column += 1) {
              const x = column * tileWidth, y = row * tileHeight;
              context.save();
              context.beginPath();
              context.rect(x, y, tileWidth, tileHeight);
              context.clip();
              if (options.current.fit === 'contain') {
                const left = (tileWidth - drawnWidth) / 2, top = (tileHeight - drawnHeight) / 2;
                context.fillStyle = '#000';
                context.fillRect(x, y, tileWidth, top);
                context.fillRect(x, y + top + drawnHeight, tileWidth, top);
                context.fillRect(x, y + top, left, drawnHeight);
                context.fillRect(x + left + drawnWidth, y + top, left, drawnHeight);
              }
              context.drawImage(video, x + (tileWidth - drawnWidth) / 2, y + (tileHeight - drawnHeight) / 2, drawnWidth, drawnHeight);
              context.restore();
            }
            context.globalAlpha = 1;
          } catch {
            if (!failed) { failed = true; options.current.onError?.(); }
          }
        }
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [uri]);
  if (mode !== 'four') return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, style, { opacity: strength > 0 ? 1 : 0 }]}>
    <canvas ref={canvas} aria-hidden="true" data-testid="four-video-preview" style={{ width: '100%', height: '100%', display: 'block' }} />
  </View>;
}

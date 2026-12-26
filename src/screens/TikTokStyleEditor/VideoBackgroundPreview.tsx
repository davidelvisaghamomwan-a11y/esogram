import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { setVideoBackgroundPreview, type PersonTransform } from '@esogram/audio-mixer';

type Player = ReturnType<typeof useVideoPlayer>;

/** A muted player shows the source through the native person-background effect. */
export function VideoBackgroundPreview({ uri, backgroundUri, transform, position, playing, rate, style, fit = 'cover', onError }: {
  uri: string;
  backgroundUri: string;
  transform?: PersonTransform;
  position: number;
  playing: boolean;
  rate: number;
  fit?: 'cover' | 'contain';
  style?: StyleProp<ViewStyle>;
  onError?: () => void;
}) {
  const player = useVideoPlayer({ uri }, (instance) => { instance.muted = true; });
  const scale = transform?.scale ?? 1;
  const offsetX = transform?.x ?? 0;
  const offsetY = transform?.y ?? 0;
  const effectKey = `${backgroundUri}:${scale}:${offsetX}:${offsetY}`;
  const [configured, setConfigured] = useState<{ player: Player; effectKey: string } | null>(null);
  const configureQueue = useRef<Promise<void>>(Promise.resolve()) as MutableRefObject<Promise<void>>;
  const ready = configured?.player === player && configured.effectKey === effectKey;
  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError?.();
    });
    return () => subscription.remove();
  }, [player, onError]);
  useEffect(() => {
    let active = true;
    setConfigured(null);
    const next = configureQueue.current.catch(() => {}).then(async () => {
      if (active) await setVideoBackgroundPreview(player, backgroundUri, { scale, x: offsetX, y: offsetY });
    });
    configureQueue.current = next;
    void next.then(() => { if (active) setConfigured({ player, effectKey }); })
      .catch(() => { if (active) onError?.(); });
    return () => { active = false; };
  }, [player, backgroundUri, effectKey, scale, offsetX, offsetY, onError]);
  useEffect(() => {
    if (!ready) return;
    try {
      player.playbackRate = rate;
      if (Math.abs(player.currentTime - position) > 0.2) player.currentTime = position;
      if (playing) player.play(); else player.pause();
    } catch { onError?.(); }
  }, [player, position, playing, rate, ready, onError]);
  if (!ready) return null;
  return <VideoView player={player} style={[StyleSheet.absoluteFill, style]} contentFit={fit}
    nativeControls={false} surfaceType="textureView" pointerEvents="none" />;
}

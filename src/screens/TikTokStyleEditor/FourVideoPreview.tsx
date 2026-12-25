import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { setFourEffectPreview } from '@esogram/audio-mixer';

/** A muted player displays the same source through the native Four shader. */
export function FourVideoPreview({ uri, position, playing, rate, strength, style, onError, fit = 'cover' }: {
  uri: string;
  position: number;
  playing: boolean;
  rate: number;
  strength: number;
  fit?: 'cover' | 'contain';
  style?: StyleProp<ViewStyle>;
  onError?: () => void;
}) {
  const player = useVideoPlayer({ uri }, (instance) => { instance.muted = true; });
  const [configuredPlayer, setConfiguredPlayer] = useState<typeof player | null>(null);
  const ready = configuredPlayer === player;
  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError?.();
    });
    return () => subscription.remove();
  }, [player, onError]);
  useEffect(() => {
    let active = true;
    void setFourEffectPreview(player, strength / 100).then(() => { if (active) setConfiguredPlayer(player); })
      .catch(() => { if (active) onError?.(); });
    return () => { active = false; };
  }, [player, strength, onError]);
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

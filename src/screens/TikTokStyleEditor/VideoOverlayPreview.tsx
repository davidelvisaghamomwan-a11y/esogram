import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import type { VideoOverlay } from '@/src/types/create';

/** The overlay is muted: its audio must not replace the main video's sound. */
export function VideoOverlayPreview(props: {
  layer: VideoOverlay;
  frameWidth: number;
  position: number;
  playing: boolean;
  onError: () => void;
}) {
  return props.layer.photo ? <PhotoOverlayPreview layer={props.layer} frameWidth={props.frameWidth} />
    : <VideoOverlayPreviewContent {...props} />;
}

function PhotoOverlayPreview({ layer, frameWidth }: { layer: VideoOverlay; frameWidth: number }) {
  const width = frameWidth * 0.4;
  return <View style={{ width, height: width * layer.height / layer.width }} pointerEvents="none">
    <Image source={{ uri: layer.uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
  </View>;
}

function VideoOverlayPreviewContent({ layer, frameWidth, position, playing, onError }: {
  layer: VideoOverlay;
  frameWidth: number;
  position: number;
  playing: boolean;
  onError: () => void;
}) {
  const player = useVideoPlayer({ uri: layer.uri }, (instance) => { instance.muted = true; });
  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    return () => subscription.remove();
  }, [player, onError]);
  useEffect(() => {
    try {
      const time = layer.sourceStart + Math.max(0, position - layer.start);
      if (Math.abs(player.currentTime - time) > 0.2) player.currentTime = time;
      if (playing) player.play(); else player.pause();
    } catch { onError(); }
  }, [player, layer.sourceStart, layer.start, position, playing, onError]);
  const width = frameWidth * 0.4;
  return <View style={{ width, height: width * layer.height / layer.width }} pointerEvents="none">
    <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" />
  </View>;
}

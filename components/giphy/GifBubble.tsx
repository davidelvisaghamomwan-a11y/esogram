/**
 * One GIPHY GIF in a DM. It is a bubble, not a sticker:
 *   - the MP4 plays muted and loops as soon as the message appears;
 *   - a tap pauses it, a second tap plays again;
 *   - a GIF-only item without MP4 falls back to the animated GIF;
 *   - the GIPHY credit sits in the corner, as the API terms require.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AD_COLORS } from '@/config/ads';

export function GifBubble({
  gifUrl,
  videoUrl,
  title,
  width = 200,
  height = 150,
  onPress,
}: {
  gifUrl: string;
  videoUrl?: string | null;
  title?: string;
  width?: number;
  height?: number;
  onPress?: () => void;
}) {
  const [playing, setPlaying] = useState(true);
  const player = useVideoPlayer(videoUrl || null, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const toggle = () => {
    if (!videoUrl) {
      onPress?.();
      return;
    }
    try {
      if (player.playing) {
        player.pause();
        setPlaying(false);
      } else {
        player.play();
        setPlaying(true);
      }
    } catch {
      // A player that is still loading cannot pause yet; the next tap works.
    }
  };

  return (
    <Pressable
      onPress={toggle}
      style={[styles.shell, { width, height }]}
      accessibilityRole="button"
      accessibilityLabel={title ? `GIF: ${title}` : 'Play GIF'}>
      {videoUrl ? (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
          fullscreenOptions={{ enable: false }}
        />
      ) : (
        <Image
          source={{ uri: gifUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          autoplay
          accessibilityLabel={title ?? 'GIF'}
        />
      )}
      {!playing ? (
        <View style={styles.paused} pointerEvents="none">
          <Ionicons name="play" size={26} color="#FFFFFF" />
        </View>
      ) : null}
      <View style={styles.badge} pointerEvents="none">
        <Text style={styles.badgeText}>GIPHY</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: AD_COLORS.mediaBg,
  },
  paused: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  badge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: '#000000',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  badgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
});

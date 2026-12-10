import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { Icon } from '@/components/Icon';
import { MuteButton } from './MuteButton';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { getAudiusStreamUrl } from '@/lib/audius';
import type { PostAudio } from '@/lib/feed';

type Labels = { play: string; pause: string; mute: string; unmute: string };

type Props = {
  source: VideoSource;
  /** Still frame shown before the first video frame is ready. */
  poster?: MediaSource | null;
  audio?: PostAudio;
  /** Width of the media column; the height keeps the video's own ratio. */
  width: number;
  height: number;
  /** True while this slide is on screen and its post is visible. */
  active: boolean;
  labels: Labels;
  onDoubleTapLike: () => void;
};

/**
 * One feed video: muted, looping, plays only when in view. A tap pauses it,
 * a double tap likes the post, and the corner button toggles the sound.
 */
export function PostVideoPlayer({
  source,
  poster,
  audio,
  width,
  height,
  active,
  labels,
  onDoubleTapLike,
}: Props) {
  const theme = useTheme();
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  const audioPlayer = useVideoPlayer(null, (instance) => { instance.muted = false; });
  const [audioReady, setAudioReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const [pausedByUser, setPausedByUser] = useState(false);
  const lastTap = useRef(0);

  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    let cancelled = false;
    audioPlayer.pause();
    setAudioReady(false);
    if (!audio?.id) return () => { cancelled = true; };
    try {
      audioPlayer.replace({ uri: getAudiusStreamUrl(audio.id) });
      if (!cancelled) setAudioReady(true);
    } catch {
      // A missing/unavailable soundtrack must never prevent the video itself from playing.
    }
    return () => {
      cancelled = true;
      audioPlayer.pause();
    };
  }, [audio?.id, audioPlayer]);

  useEffect(() => {
    if (active && !pausedByUser) {
      player.play();
      if (audioReady) audioPlayer.play();
    } else {
      player.pause();
      audioPlayer.pause();
    }
  }, [active, pausedByUser, player, audioPlayer, audioReady]);

  const handlePress = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      onDoubleTapLike();
      return;
    }
    lastTap.current = now;
    setPausedByUser((value) => !value);
  };

  return (
    <View style={{ width, height }}>
      {poster ? (
        <Image
          source={toImageSource(poster)}
          style={[styles.poster, { width, height, backgroundColor: theme.skeleton }]}
          resizeMode="cover"
        />
      ) : null}
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? labels.pause : labels.play}>
        <VideoView
          player={player}
          style={{ width, height }}
          contentFit="cover"
          nativeControls={false}
          allowsFullscreen={false}
        />
      </Pressable>

      {status === 'loading' ? (
        <View style={styles.centered} pointerEvents="none">
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : null}

      {!isPlaying && status !== 'loading' ? (
        <View style={styles.centered} pointerEvents="none">
          <View style={styles.playCircle}>
            <Icon name="play" size={26} color="#FFFFFF" />
          </View>
        </View>
      ) : null}

      <MuteButton
        muted={muted}
        onPress={() => setMuted((value) => !value)}
        label={muted ? labels.unmute : labels.mute}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  poster: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  centered: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

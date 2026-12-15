/**
 * The soundtrack line under a post.
 *
 * A video plays its own sound, so this row only names the track there. A photo
 * cannot play itself, so the row gets a Play / Pause button and streams the
 * track from the Worker. The name opens the audio page, and "Use audio" starts
 * a new reel with the same sound.
 *
 * Playback uses `expo-video` (the engine the feed and Reels already use), not
 * `expo-av`. The row owns one player and stops it when the card scrolls away.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { clampVolume, getTrackStreamUrl } from '@/lib/audioPlayback';
import type { PostAudio } from '@/lib/feed';
import { useTheme } from '@/lib/theme';

type Props = {
  audio: PostAudio;
  /** The card is on screen; a photo's track plays only then. */
  active: boolean;
  /** True for a photo post, which needs its own Play button. */
  playable: boolean;
};

export function PostAudioRow({ audio, active, playable }: Props) {
  const theme = useTheme();

  const player = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    instance.timeUpdateEventInterval = 1;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const [failed, setFailed] = useState(false);

  // Load the track once per id. A photo's music is independent of the video
  // mute switch: scrolling onto the photo starts its chosen song.
  useEffect(() => {
    if (!playable || !audio.id) return;
    setFailed(false);
    const url = getTrackStreamUrl(audio);
    if (!url) {
      setFailed(true);
      return;
    }
    try {
      player.replace({ uri: url });
      player.muted = false;
      player.volume = clampVolume(audio.musicVolume);
    } catch {
      setFailed(true);
    }
  }, [audio, playable, player]);

  // Follow the feed: play while the photo is visible, stop when it scrolls
  // away. No pause in cleanup: expo-video releases the player itself.
  useEffect(() => {
    if (!playable) return;
    try {
      if (active && !failed) player.play();
      else player.pause();
    } catch {
      // The player can be gone during a route change; nothing to stop.
    }
  }, [active, failed, playable, player, status]);

  const toggle = () => {
    try {
      if (isPlaying) {
        player.pause();
        return;
      }
      const url = getTrackStreamUrl(audio);
      if (!url) {
        setFailed(true);
        return;
      }
      if (status === 'error') {
        player.replace({ uri: url });
      }
      player.muted = false;
      player.volume = clampVolume(audio.musicVolume);
      player.play();
    } catch {
      setFailed(true);
    }
  };

  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      {playable ? (
        <Pressable
          onPress={toggle}
          hitSlop={8}
          style={[styles.play, { borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? `Pause ${audio.name}` : `Play ${audio.name}`}>
          {status === 'loading' && !failed ? (
            <ActivityIndicator size="small" color={theme.text} />
          ) : (
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={16}
              color={failed ? theme.textMuted : theme.text}
            />
          )}
        </Pressable>
      ) : (
        <Ionicons name="musical-notes-outline" size={18} color={theme.text} />
      )}

      <Pressable
        onPress={() => router.push(`/reels/audio/${audio.id}` as never)}
        style={styles.main}
        accessibilityRole="link"
        accessibilityLabel={`Open audio ${audio.name}`}>
        <View style={styles.text}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {audio.name}
          </Text>
          <Text style={[styles.artist, { color: theme.textMuted }]} numberOfLines={1}>
            {failed ? 'This music could not play' : audio.artist}
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={() => router.push(`/create/reel?audio=${audio.id}` as never)}
        style={[styles.useAudio, { borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel="Use this audio in a reel">
        <Text style={[styles.useAudioText, { color: theme.text }]}>Use audio</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  play: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  text: { flex: 1 },
  name: { fontSize: 13, fontWeight: '700' },
  artist: { fontSize: 11, marginTop: 1 },
  useAudio: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  useAudioText: { fontSize: 12, fontWeight: '700' },
});

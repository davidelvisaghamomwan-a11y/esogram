/**
 * The soundtrack for a feed post.
 *
 * A photo post shows a mute / unmute button on the bottom-right corner of the
 * picture, like Instagram. The track plays while the post is on screen.
 * A video post plays its own sound, so this only names the track under it.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { clampVolume, getTrackStreamUrl } from '@/lib/audioPlayback';
import type { PostAudio } from '@/lib/feed';
import { useTheme } from '@/lib/theme';

type Props = {
  audio: PostAudio;
  /** The card is on screen; a photo's track plays only then. */
  active: boolean;
  /** True for a photo post, which owns the sound and its mute button. */
  playable: boolean;
  /** Draw the button over the photo instead of a row under the post. */
  overlay?: boolean;
};

export function PostAudioRow({ audio, active, playable, overlay = false }: Props) {
  const theme = useTheme();
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);

  const player = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    instance.timeUpdateEventInterval = 1;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  // Load the track once per id.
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
      player.volume = clampVolume(audio.musicVolume);
      player.muted = muted;
    } catch {
      setFailed(true);
    }
  }, [audio, muted, playable, player]);

  // Play while the photo is visible, stop when it scrolls away. The mute
  // button only changes the sound, not whether the track runs.
  useEffect(() => {
    if (!playable) return;
    try {
      player.muted = muted;
      if (active && !failed) player.play();
      else player.pause();
    } catch {
      // The player can be gone during a route change; nothing to stop.
    }
  }, [active, failed, muted, playable, player, status]);

  // A video post: just the track name under the card. No "Use audio" button.
  if (!playable && !overlay) {
    return (
      <View style={[styles.row, { borderTopColor: theme.border }]}>
        <Ionicons name="musical-notes-outline" size={18} color={theme.text} />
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
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => setMuted((value) => !value)}
      style={[styles.muteButton, overlay ? styles.muteOverlay : null]}
      accessibilityRole="button"
      accessibilityLabel={muted ? `Unmute ${audio.name}` : `Mute ${audio.name}`}>
      <Ionicons
        name={muted || failed ? 'volume-mute' : 'volume-high'}
        size={18}
        color="#FFFFFF"
      />
    </Pressable>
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
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  text: { flex: 1 },
  name: { fontSize: 13, fontWeight: '700' },
  artist: { fontSize: 11, marginTop: 1 },
  muteButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  muteOverlay: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    zIndex: 5,
  },
});

/**
 * The soundtrack for a feed post.
 *
 * A photo post shows a mute / unmute button on the bottom-right corner of the
 * picture, like Instagram. The selected clip plays from its saved start time
 * for its saved length (15 s at most) while the post is on screen. A thin
 * progress bar follows the same clip length.
 * A video post plays its own sound, so this only names the track under it.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { clampVolume, getTrackStreamUrl } from '@/lib/audioPlayback';
import { PHOTO_MUSIC_MAX_SECONDS } from '@/lib/media/photoMusic';
import type { PostAudio } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useProfileViewer } from '@/components/profile/ProfileViewerContext';
import { useFeedVideoStore } from '@/store/feedVideoStore';

type Props = {
  audio: PostAudio;
  /** The card is on screen; a photo's track plays only then. */
  active: boolean;
  /** True for a photo post, which owns the sound and its mute button. */
  playable: boolean;
  /** Draw the controls over the photo instead of a row under the post. */
  overlay?: boolean;
  /** Mixed carousels share their mute setting with the video slides. */
  sharedMute?: boolean;
  onClipPosition?: (positionMs: number) => void;
};

export function PostAudioRow({ audio, active, playable, overlay = false, sharedMute = false, onClipPosition }: Props) {
  const theme = useTheme();
  const profileViewer = useProfileViewer();
  // A photo post made with Sound off starts silent; the music label stays visible.
  const [muted, setMuted] = useState(Boolean(audio.musicMuted));
  const globalMuted = useFeedVideoStore((state) => state.isMutedGlobal);
  const toggleGlobalMute = useFeedVideoStore((state) => state.toggleMute);
  const effectiveMuted = sharedMute ? globalMuted || Boolean(audio.musicMuted) : muted;
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState(0);
  const timing = useRef({ played: 0, previous: 0 });
  const followsBeats = Boolean(onClipPosition);
  const loopToFit = audio.loopToFit === true;
  const startTime = Math.max(0, Number(audio.startTime ?? 0) || 0);
  const duration =
    audio.duration && audio.duration > 0
      ? Math.min(PHOTO_MUSIC_MAX_SECONDS, audio.duration)
      : PHOTO_MUSIC_MAX_SECONDS;

  const player = useVideoPlayer(null, (instance) => {
    // The selected clip loops between startTime and startTime + duration.
    instance.loop = false;
    // Time updates run only while the visible card actually plays.
    instance.timeUpdateEventInterval = 0;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: 0,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });

  // Off-screen and hidden-tab cards keep their players mounted. A running
  // interval would send native events to JS for every card, even in the
  // background, and resume would flush them all at once.
  useEffect(() => {
    try {
      player.timeUpdateEventInterval = active && playable ? (followsBeats ? 0.05 : 0.25) : 0;
    } catch { /* Player already released. */ }
  }, [active, followsBeats, playable, player]);

  // Load the track once per id.
  const trackId = audio.id;
  const streamUrl = getTrackStreamUrl(audio);
  useEffect(() => {
    if (!playable || !trackId) return;
    timing.current = { played: 0, previous: 0 };
    setFailed(false);
    if (!streamUrl) {
      setFailed(true);
      return;
    }
    try {
      player.replace({ uri: streamUrl });
    } catch {
      setFailed(true);
    }
  }, [playable, player, streamUrl, trackId]);

  // Volume and mute follow the saved mix and the mute button.
  useEffect(() => {
    try {
      player.loop = loopToFit;
      player.volume = clampVolume(audio.musicVolume);
      player.muted = effectiveMuted;
    } catch {
      // The player can be gone during a route change.
    }
  }, [audio.musicVolume, effectiveMuted, loopToFit, player]);

  // Stop the outgoing media before the next card starts or Expo releases it.
  useLayoutEffect(() => {
    if (!active || !playable) return;
    return () => {
      try { player.pause(); } catch { /* Player already released. */ }
    };
  }, [active, playable, player]);

  // Play while the photo is visible, stop when it scrolls away. Each time the
  // card becomes visible the clip starts at its saved start time.
  useEffect(() => {
    if (!playable) return;
    try {
      if (active && !failed && status !== 'error') {
        if (startTime > 0 && Math.abs(player.currentTime - startTime) > 0.25) {
          player.currentTime = startTime;
        }
        if (!loopToFit || timing.current.played < duration) player.play();
      } else {
        player.pause();
        if ((loopToFit || followsBeats) && !active) {
          player.currentTime = 0;
          timing.current = { played: 0, previous: 0 };
        }
      }
    } catch {
      // The player can be gone during a route change; nothing to stop.
    }
  }, [active, duration, failed, followsBeats, loopToFit, playable, player, startTime, status]);

  // Keep the selected clip inside [startTime, startTime + duration], loop it,
  // and move the progress bar at the same length.
  const time = Number(currentTime ?? 0) || 0;
  const clipEnd = startTime + duration;
  useEffect(() => {
    if (!playable) return;
    if (!active) {
      setProgress(0);
      return;
    }
    if (loopToFit) {
      if (failed || status !== 'readyToPlay' || timing.current.played >= duration) return;
      const elapsed = time >= timing.current.previous
        ? time - timing.current.previous
        : Math.max(0, (Number(player.duration) || 0) - timing.current.previous) + time;
      timing.current = { played: Math.min(duration, timing.current.played + elapsed), previous: time };
      setProgress(timing.current.played / duration);
      if (timing.current.played >= duration) {
        try { player.pause(); } catch { /* Player already released. */ }
      }
      return;
    }
    if (!failed && status === 'readyToPlay' && time >= clipEnd - 0.02) {
      try {
        player.currentTime = startTime;
        player.play();
      } catch {
        // A player that is not ready keeps its current position.
      }
      setProgress(0);
      return;
    }
    setProgress(Math.min(1, Math.max(0, (time - startTime) / duration)));
  }, [active, clipEnd, duration, failed, loopToFit, playable, player, startTime, status, time]);

  useEffect(() => {
    if (active && playable && !loopToFit && !failed && status === 'readyToPlay' &&
        time >= startTime && time < clipEnd) {
      onClipPosition?.((time - startTime) * 1000);
    }
  }, [active, clipEnd, failed, loopToFit, onClipPosition, playable, startTime, status, time]);

  // A video post: just the track name under the card. No "Use audio" button.
  if (!playable && !overlay) {
    return (
      <View style={[styles.row, { borderTopColor: theme.border }]}>
        <Ionicons name="musical-notes-outline" size={18} color={theme.text} />
        <Pressable
          onPress={() => {
            profileViewer.beforeLeave?.();
            router.push(`/reels/audio/${encodeURIComponent(audio.id)}` as never);
          }}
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
    <>
      <Pressable
        onPress={() => sharedMute ? toggleGlobalMute() : setMuted((value) => !value)}
        style={[styles.muteButton, overlay ? styles.muteOverlay : null]}
        accessibilityRole="button"
        accessibilityLabel={effectiveMuted ? `Unmute ${audio.name}` : `Mute ${audio.name}`}>
        <Ionicons
          name={effectiveMuted || failed ? 'volume-mute' : 'volume-high'}
          size={18}
          color="#FFFFFF"
        />
      </Pressable>
      {overlay ? (
        <View
          pointerEvents="none"
          style={styles.progressTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
      ) : null}
    </>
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
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
    zIndex: 6,
  },
  progressFill: {
    height: 2,
    backgroundColor: '#FFFFFF',
  },
});

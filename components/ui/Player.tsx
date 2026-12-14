/**
 * The media player: a now-playing bar and a full-screen player in one.
 *
 * Built on expo-video, the module the rest of the app uses. `compact` draws the
 * bar with a single row and a thin progress line; the full player draws the
 * video with transport controls, a scrubber and the title.
 */
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

type Props = {
  uri: string;
  title: string;
  subtitle?: string;
  /** The bar: one row, thin progress, tap to open the full player. */
  compact?: boolean;
  onExpand?: () => void;
  autoPlay?: boolean;
  /** A square poster shown at the left of the bar. */
  poster?: string;
};

function clock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function Player({ uri, title, subtitle, compact = false, onExpand, autoPlay = false, poster }: Props) {
  const theme = useTheme();
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    if (autoPlay) instance.play();
  });
  const [playing, setPlaying] = useState(autoPlay);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setPlaying(player.playing);
      setPosition(player.currentTime ?? 0);
      setDuration(player.duration ?? 0);
    }, 250);
    return () => clearInterval(timer);
  }, [player]);

  const progress = duration > 0 ? Math.min(1, position / duration) : 0;
  const toggle = () => {
    setPlaying((was) => {
      if (was) player.pause();
      else player.play();
      return !was;
    });
  };

  if (compact) {
    return (
      <Pressable
        onPress={onExpand}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${playing ? 'Pause' : 'Play'}`}
        style={[
          styles.bar,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}>
        <View style={[styles.poster, { backgroundColor: theme.surfaceAlt }]}>
          {poster ? (
            <Text style={styles.posterEmoji}>♪</Text>
          ) : (
            <Ionicons name="musical-notes" size={20} color={theme.textMuted} />
          )}
        </View>
        <View style={styles.barBody}>
          <Text style={[type.label, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          style={styles.roundButton}>
          <Ionicons name={playing ? 'pause' : 'play'} size={20} color={theme.text} />
        </Pressable>
        <View style={[styles.barTrack, { backgroundColor: theme.borderStrong }]}>
          <View style={[styles.barFill, { width: `${progress * 100}%`, backgroundColor: theme.text }]} />
        </View>
      </Pressable>
    );
  }

  return (
    <View style={[styles.full, { backgroundColor: theme.mediaBackground }]}>
      <VideoView
        player={player}
        style={styles.video}
        nativeControls={false}
        contentFit="contain"
        accessibilityLabel={title}
      />

      <View style={styles.topRow}>
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          style={styles.bigButton}>
          <Ionicons name={playing ? 'pause' : 'play'} size={26} color={theme.overlayText} />
        </Pressable>
        <View style={styles.topText}>
          <Text style={[type.bodyStrong, { color: theme.overlayText }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[type.caption, { color: theme.overlayMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.bottom}>
        <Pressable
          accessibilityRole="adjustable"
          accessibilityLabel="Seek"
          onPress={(event) => {
            const width = event.nativeEvent.locationX;
            if (duration > 0) player.currentTime = Math.max(0, Math.min(duration, (width / 320) * duration));
          }}
          style={styles.track}>
          <View style={[styles.trackLine, { backgroundColor: theme.overlayBorder }]}>
            <View
              style={[styles.trackFill, { width: `${progress * 100}%`, backgroundColor: theme.overlayText }]}
            />
          </View>
        </Pressable>
        <View style={styles.times}>
          <Text style={[type.caption, { color: theme.overlayMuted }]}>{clock(position)}</Text>
          <Text style={[type.caption, { color: theme.overlayMuted }]}>{clock(duration)}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    minHeight: 64,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  poster: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterEmoji: { fontSize: 20, color: '#FFFFFF' },
  barBody: { flex: 1, minWidth: 0 },
  roundButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  barTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2 },
  barFill: { height: 2 },
  full: { flex: 1, justifyContent: 'space-between' },
  video: { ...StyleSheet.absoluteFillObject },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.lg,
    paddingTop: SPACE.xxxl,
  },
  bigButton: {
    width: SPACE.giant,
    height: SPACE.giant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topText: { flex: 1, gap: SPACE.xxs },
  bottom: { padding: SPACE.lg, gap: SPACE.xs },
  track: { paddingVertical: SPACE.md },
  trackLine: { height: 4, borderRadius: 2, overflow: 'hidden' },
  trackFill: { height: 4 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
});

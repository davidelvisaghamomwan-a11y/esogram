/**
 * The Story music sticker.
 *
 * A pink-to-purple card: MUSIC, the cover, the title and artist, a progress
 * bar with the two times, and the lyric line. The viewer can play and pause it
 * and open the song page from the title.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GradientFill } from '@/components/GradientFill';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { clockLabel } from '@/lib/stickerDrafts';

type Props = {
  title: string;
  artist: string;
  cover?: string;
  lyrics?: string;
  startTime?: number;
  duration?: number;
  /** 0 to 1 of the chosen clip that has played. */
  progress?: number;
  playing?: boolean;
  onTogglePlay?: () => void;
  onOpenSong?: () => void;
  preview?: boolean;
  /** A smaller card, for the 9:16 preview on the create screen. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function MusicSticker({
  title,
  artist,
  cover,
  lyrics,
  startTime = 12,
  duration = 30,
  progress = 0,
  playing = false,
  onTogglePlay,
  onOpenSong,
  preview = false,
  compact = false,
  style,
}: Props) {
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const clip = Math.max(1, duration);

  return (
    <View style={[styles.card, compact ? styles.cardCompact : null, style]}>
      <GradientFill from="#EC4899" to="#A855F7" steps={14} />

      <View style={styles.badge}>
        <Ionicons name="musical-notes" size={12} color="#FFFFFF" />
        <Text style={[styles.badgeText, bold]}>MUSIC</Text>
      </View>

      <View style={styles.row}>
        {cover ? (
          <Image
            source={{ uri: cover }}
            style={[styles.cover, compact ? styles.coverCompact : null]}
            accessibilityLabel={`${title} cover`}
          />
        ) : (
          <View style={[styles.cover, styles.coverFallback, compact ? styles.coverCompact : null]}>
            <Ionicons name="musical-note" size={22} color="#FFFFFF" />
          </View>
        )}

        <Pressable
          onPress={onOpenSong}
          disabled={!onOpenSong}
          style={styles.titleBlock}
          accessibilityRole={onOpenSong ? 'button' : 'text'}
          accessibilityLabel={`${title} by ${artist}`}
        >
          <Text style={[styles.title, compact ? styles.titleCompact : null, bold]} numberOfLines={compact ? 1 : 2}>
            {title}
          </Text>
          <Text style={[styles.artist, compact ? styles.artistCompact : null]} numberOfLines={compact ? 1 : 2}>
            {`${artist} — ${lyrics ? 'lyrics' : title.toLowerCase()}`}
          </Text>
        </Pressable>

        <Pressable
          onPress={onTogglePlay}
          disabled={!onTogglePlay}
          style={[styles.play, compact ? styles.playCompact : null]}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause the song' : 'Play the song'}
        >
          <Ionicons name={playing ? 'pause' : 'play'} size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${Math.min(100, Math.max(0, progress * 100))}%` as `${number}%` }]} />
      </View>
      <View style={styles.timeRow}>
        <Text style={styles.time}>{clockLabel(startTime)}</Text>
        <Text style={styles.time}>{`-${clockLabel(clip - startTime > 0 ? clip - startTime : clip)}`}</Text>
      </View>

      {lyrics && !preview ? (
        <Text style={[styles.lyrics, compact ? styles.lyricsCompact : null, bold]} numberOfLines={3}>
          {lyrics}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 250,
    maxWidth: 300,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  cardCompact: { minWidth: 0, maxWidth: 260, padding: 10, gap: 6, borderRadius: 12 },
  coverCompact: { width: 28, height: 28, borderRadius: 5 },
  titleCompact: { fontSize: 12 },
  artistCompact: { fontSize: 10 },
  playCompact: { width: 22, height: 22, borderRadius: 11 },
  lyricsCompact: { fontSize: 13, lineHeight: 18 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  cover: { width: 54, height: 54, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.2)' },
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  titleBlock: { flex: 1, flexShrink: 1, minWidth: 0 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  artist: { color: 'rgba(255,255,255,0.88)', fontSize: 16 },
  play: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  trackFill: { height: 4, backgroundColor: '#FFFFFF' },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: 'rgba(255,255,255,0.9)', fontSize: 14 },
  lyrics: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', lineHeight: 24 },
});

/**
 * One audio row: colour disc, title, artist, duration and Save / Use.
 * Shared by /music, /music/search and /music/saved so the three lists look the
 * same and a change to the row happens once.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { AudioTrack } from '@/lib/mockAll';
import { go } from '@/utils/navigation';

const COLORS = ['#F3D9C6', '#D9E7F2', '#E7DDF3', '#DDF3E4', '#F3E7C9', '#F2D9DE'];

export function AudioRow({
  track,
  index,
  saved,
  playing,
  onPlay,
  onSave,
}: {
  track: AudioTrack;
  index: number;
  saved: boolean;
  playing: boolean;
  onPlay: () => void;
  onSave: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        onPress={onPlay}
        style={[styles.cover, { backgroundColor: COLORS[index % COLORS.length] }]}
        accessibilityRole="button"
        accessibilityLabel={playing ? `Stop ${track.title}` : `Preview ${track.title}`}>
        <Ionicons name={playing ? 'pause' : 'play'} size={18} color="#000000" />
      </Pressable>
      <Pressable
        onPress={() => go(`/reels/audio/${encodeURIComponent(track.id)}`)}
        style={{ flex: 1 }}
        accessibilityRole="button"
        accessibilityLabel={`Open ${track.title}`}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
          {track.artist} · 0:{String(track.durationSec).padStart(2, '0')} · {track.uses.toLocaleString('en-US')} reels
        </Text>
      </Pressable>
      <Pressable onPress={onSave} hitSlop={8} style={styles.icon} accessibilityRole="button" accessibilityLabel={saved ? 'Unsave audio' : 'Save audio'}>
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={20} color={theme.text} />
      </Pressable>
      <Pressable
        onPress={() => go(`/create/reel?audioId=${encodeURIComponent(track.id)}&audioName=${encodeURIComponent(track.title)}`)}
        style={[styles.use, { borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel={`Use ${track.title}`}>
        <Text style={[styles.useText, { color: theme.text }]}>Use</Text>
      </Pressable>
    </View>
  );
}

/** A large audio card for /music. */
export function AudioCard({ track, index }: { track: AudioTrack; index: number }) {
  return (
    <Pressable
      onPress={() => go(`/reels/audio/${encodeURIComponent(track.id)}`)}
      style={[styles.card, { backgroundColor: COLORS[index % COLORS.length] }]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${track.title}`}>
      <Ionicons name="musical-notes" size={22} color="#000000" />
      <Text style={styles.cardTitle} numberOfLines={1}>{track.title}</Text>
      <Text style={styles.cardArtist} numberOfLines={1}>{track.artist}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  cover: { width: 46, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 2 },
  icon: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
  use: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  useText: { fontSize: 12, fontWeight: '700' },
  card: { width: 132, height: 112, borderRadius: 12, padding: 12, justifyContent: 'flex-end', marginRight: 10 },
  cardTitle: { fontSize: 13, fontWeight: '700', color: '#000000', marginTop: 6 },
  cardArtist: { fontSize: 11, color: 'rgba(0,0,0,0.55)' },
});

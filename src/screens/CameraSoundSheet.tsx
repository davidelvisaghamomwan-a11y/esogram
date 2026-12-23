import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Sheet } from '@/components/ui/Sheet';
import { fetchGlobalTracks, type AudioTrack } from '@/lib/globalMusic';
import { useTheme } from '@/lib/theme';
import type { CreateAudioPreset } from '../navigation/createFlow';

export default function CameraSoundSheet({ selected, onClose, onSelect }: {
  selected: string | undefined;
  onClose: () => void;
  onSelect: (track: CreateAudioPreset) => void;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const debounce = setTimeout(() => {
      void fetchGlobalTracks(query, 0, '', controller.signal)
        .then((result) => { if (!controller.signal.aborted) setTracks(result); })
        .catch(() => { if (!controller.signal.aborted) setTracks([]); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(debounce); controller.abort(); };
  }, [query]);

  return (
    <Sheet visible onClose={onClose} title="Add sound" tall>
      <TextInput accessibilityLabel="Search sounds" placeholder="Search sounds" placeholderTextColor={theme.textMuted}
        value={query} onChangeText={(value) => { setQuery(value); setTracks([]); setLoading(true); }}
        style={[styles.search, { color: theme.text, borderColor: theme.border }]} />
      {loading ? <ActivityIndicator accessibilityLabel="Loading sounds" color={theme.accent} /> : null}
      {!loading && !tracks.length ? <Text style={{ color: theme.textMuted }}>No sounds to show</Text> : null}
      {tracks.map((track) => (
        <Pressable key={track.id} onPress={() => onSelect({ id: track.id, title: track.title, artist: track.artist, streamUrl: track.previewUrl })}
          accessibilityRole="button" accessibilityState={{ selected: selected === track.id }}
          accessibilityLabel={`Select ${track.title} by ${track.artist}`} style={[styles.track, { borderBottomColor: theme.border }]}>
          <View style={styles.trackText}>
            <Text numberOfLines={1} style={{ color: theme.text, fontWeight: '700' }}>{track.title}</Text>
            <Text numberOfLines={1} style={{ color: theme.textMuted }}>{track.artist}</Text>
          </View>
          <Text style={{ color: theme.accent, fontWeight: '700' }}>{selected === track.id ? 'Selected' : 'Use'}</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { borderRadius: 12, borderWidth: 1, minHeight: 46, marginBottom: 12, paddingHorizontal: 12 },
  track: { minHeight: 54, alignItems: 'center', flexDirection: 'row', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  trackText: { flex: 1 },
});

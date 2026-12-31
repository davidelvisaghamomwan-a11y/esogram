import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@/lib/theme';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';

export type AiCharacterSoundtrack = {
  audioId: string;
  audioName: string;
  audioArtist: string;
};

export function AiCharacterMusicPicker({
  value,
  onSelect,
  onClear,
}: {
  value: AiCharacterSoundtrack | null;
  onSelect: (track: AiCharacterSoundtrack) => void;
  onClear: () => void;
}) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<AudiusTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const previewTrack = useAudioPreviewStore((state) => state.track);
  const previewWanted = useAudioPreviewStore((state) => state.wanted);
  const playPreview = useAudioPreviewStore((state) => state.play);

  useEffect(() => {
    if (!visible) return;
    const ticket = ++requestId.current;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const rows = query.trim()
          ? await searchAudiusTracks(query.trim(), 0, controller.signal)
          : await getTrendingAudiusTracks('', 0, controller.signal);
        if (requestId.current === ticket) setTracks(rows);
      } catch {
        if (requestId.current === ticket && !controller.signal.aborted) {
          setTracks([]);
          setError('The music catalogue could not be loaded. Check your connection and try again.');
        }
      } finally {
        if (requestId.current === ticket) setLoading(false);
      }
    }, query.trim() ? 350 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
      requestId.current += 1;
    };
  }, [query, visible]);

  const preview = (track: AudiusTrack) => {
    const active = previewWanted && previewTrack?.id === track.id;
    if (active) {
      useAudioPreviewStore.getState().toggle();
      return;
    }
    const url = getAudiusStreamUrl(track.id);
    if (!url) {
      setError('A preview is not available for this track.');
      return;
    }
    playPreview({ id: track.id, title: track.name, artist: track.artist, url });
  };

  const choose = (track: AudiusTrack) => {
    onSelect({ audioId: track.id, audioName: track.name, audioArtist: track.artist });
    useAudioPreviewStore.getState().stop();
    setVisible(false);
  };

  return (
    <>
      <View style={styles.selection}>
        <View style={styles.selectionCopy}>
          <Text style={[styles.label, { color: theme.text }]}>Music for this post</Text>
          <Text style={[styles.detail, { color: theme.textMuted }]} numberOfLines={2}>
            {value ? `${value.audioName} · ${value.audioArtist}` : 'Optional · Choose a track from Esogram’s music catalogue'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={value ? 'Change carousel music' : 'Add music to carousel'}
          onPress={() => setVisible(true)}
          style={[styles.action, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Ionicons name="musical-notes-outline" size={17} color={theme.text} />
          <Text style={[styles.actionText, { color: theme.text }]}>{value ? 'Change' : 'Add music'}</Text>
        </Pressable>
        {value ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Remove music" onPress={onClear} style={styles.clear}>
            <Ionicons name="close-circle" size={22} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
        <View style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.62)' }]}>
          <View style={[styles.panel, { width: Math.min(width - 28, 760), maxHeight: height * 0.88, backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={styles.header}>
              <View style={styles.headerCopy}>
                <Text style={[styles.title, { color: theme.text }]}>Choose music</Text>
                <Text style={[styles.detail, { color: theme.textMuted }]}>Search or preview tracks from Esogram’s catalogue.</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close music picker" onPress={() => setVisible(false)} style={styles.close}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>

            <View style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Ionicons name="search" size={18} color={theme.textMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search songs or artists"
                placeholderTextColor={theme.textMuted}
                autoCorrect={false}
                style={[styles.searchInput, { color: theme.text }]}
              />
              {query ? <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={theme.textMuted} /></Pressable> : null}
            </View>

            {loading ? <ActivityIndicator style={styles.loading} color={theme.accent} /> : null}
            {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
            {!loading && !error && !tracks.length ? <Text style={[styles.empty, { color: theme.textMuted }]}>No tracks found. Try another search.</Text> : null}
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.trackList}>
              {tracks.map((track) => {
                const isPlaying = previewWanted && previewTrack?.id === track.id;
                const isSelected = value?.audioId === track.id;
                return (
                  <View key={track.id} style={[styles.trackRow, { borderBottomColor: theme.border }]}>
                    {track.artworkUrl
                      ? <Image source={{ uri: track.artworkUrl }} style={styles.artwork} />
                      : <View style={[styles.artwork, styles.artworkFallback, { backgroundColor: theme.surface }]}><Ionicons name="musical-notes" size={20} color={theme.textMuted} /></View>}
                    <View style={styles.trackCopy}>
                      <Text style={[styles.trackName, { color: theme.text }]} numberOfLines={1}>{track.name}</Text>
                      <Text style={[styles.detail, { color: theme.textMuted }]} numberOfLines={1}>{track.artist}</Text>
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? `Pause ${track.name}` : `Preview ${track.name}`} onPress={() => preview(track)} style={styles.previewButton}>
                      <Ionicons name={isPlaying ? 'pause-circle' : 'play-circle'} size={28} color={theme.accent} />
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Use ${track.name}`} onPress={() => choose(track)} style={[styles.useButton, { backgroundColor: isSelected ? theme.aiSurface : theme.surface, borderColor: theme.border }]}>
                      <Text style={[styles.useText, { color: theme.text }]}>{isSelected ? 'Selected' : 'Use'}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  selection: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54 },
  selectionCopy: { flex: 1, minWidth: 0, gap: 3 },
  label: { fontSize: 14, fontWeight: '700' },
  detail: { fontSize: 12, lineHeight: 17 },
  action: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  actionText: { fontSize: 13, fontWeight: '700' },
  clear: { minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 14 },
  panel: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 14, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerCopy: { flex: 1, gap: 4 },
  title: { fontSize: 20, fontWeight: '800' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  search: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 9 },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 9, fontSize: 14 },
  loading: { marginVertical: 12 },
  error: { fontSize: 13, lineHeight: 18 },
  empty: { paddingVertical: 20, textAlign: 'center', fontSize: 13 },
  trackList: { paddingBottom: 8 },
  trackRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  artwork: { width: 46, height: 46, borderRadius: 8 },
  artworkFallback: { alignItems: 'center', justifyContent: 'center' },
  trackCopy: { flex: 1, minWidth: 0, gap: 4 },
  trackName: { fontSize: 14, fontWeight: '700' },
  previewButton: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  useButton: { minHeight: 40, minWidth: 58, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  useText: { fontSize: 12, fontWeight: '800' },
});

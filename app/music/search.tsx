/**
 * Music search — /music/search (esogram://music/search)
 *
 * Debounced live search over the global Audius catalogue through the Worker.
 * Style chips fill the empty field, so a cold search is one tap away.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { type } from '@/lib/typography';
import { MUSIC_CATEGORIES } from '@/lib/musicDiscovery';
import { MUSIC_UNAVAILABLE, type AudioTrack } from '@/lib/globalMusic';
import { useMusicStore } from '@/store/musicStore';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { AudioRow } from '@/components/music/AudioRow';
import { goBack } from '@/utils/navigation';

const SUGGESTIONS = MUSIC_CATEGORIES.slice(1, 9).map((item) => item.label);

export default function MusicSearchScreen() {
  const theme = useTheme();
  const { gutter, contentMax } = useLayout();
  const searchTracks = useMusicStore((state) => state.searchTracks);
  const savedIds = useMusicStore((state) => state.savedIds);
  const toggleSave = useMusicStore((state) => state.toggleSave);
  const hydrate = useMusicStore((state) => state.hydrate);
  const previewTrack = useAudioPreviewStore((state) => state.track);
  const previewWanted = useAudioPreviewStore((state) => state.wanted);
  const playPreview = useAudioPreviewStore((state) => state.play);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AudioTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const value = query.trim();
    if (!value) {
      setResults([]);
      setLoading(false);
      setError('');
      return;
    }
    let active = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        const rows = await searchTracks(value);
        if (active) setResults(rows);
      } catch {
        if (active) {
          setResults([]);
          setError(MUSIC_UNAVAILABLE);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, searchTracks]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack('/music')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={[styles.field, { backgroundColor: theme.input, borderColor: theme.border, marginRight: gutter, maxWidth: contentMax - 60 }]}>
          <Ionicons name="search" size={17} color={theme.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search music and artists"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text }]}
            autoFocus
            autoCorrect={false}
            accessibilityLabel="Search music"
          />
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40, width: contentMax, alignSelf: 'center' }}>
        {!query ? (
          <View style={{ padding: 14 }}>
            <Text style={[styles.section, type.bodyStrong, { color: theme.text }]}>Browse styles</Text>
            <View style={styles.chips}>
              {SUGGESTIONS.map((word) => (
                <Pressable key={word} onPress={() => setQuery(word)} style={[styles.chip, { backgroundColor: theme.surfaceAlt }]}>
                  <Text style={[styles.chipText, { color: theme.text }]}>{word}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {loading ? <ActivityIndicator style={{ marginTop: 30 }} color={theme.textMuted} /> : null}
        {query && error ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>{error}</Text>
        ) : null}
        {query && !loading && !error && results.length === 0 ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>No music matches “{query}”.</Text>
        ) : null}
        {results.map((track, index) => {
          const playing = previewWanted && previewTrack?.id === track.id;
          return (
            <AudioRow
              key={track.id}
              track={track}
              index={index}
              saved={savedIds.includes(track.id)}
              playing={playing}
              onPlay={() => {
                if (playing) {
                  useAudioPreviewStore.getState().toggle();
                  return;
                }
                playPreview({ id: track.id, title: track.title, artist: track.artist, url: track.previewUrl });
              }}
              onSave={() => toggleSave(track.id, track)}
            />
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  icon: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, minHeight: 40 },
  input: { flex: 1, fontSize: 15, paddingVertical: 8 },
  section: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13 },
  empty: { textAlign: 'center', paddingTop: 40, fontSize: 14, paddingHorizontal: 16 },
});

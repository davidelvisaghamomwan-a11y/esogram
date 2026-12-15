/**
 * Music search — /music/search (esogram://music/search)
 *
 * Debounced live filter over the local library. Trending words fill the empty
 * field, so a cold search is one tap away.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { type } from '@/lib/typography';
import { MUSIC_TRENDING } from '@/lib/mockAll';
import { useMusicStore } from '@/store/musicStore';
import { AudioRow } from '@/components/music/AudioRow';
import { goBack } from '@/utils/navigation';

export default function MusicSearchScreen() {
  const theme = useTheme();
  const { gutter, contentMax } = useLayout();
  const search = useMusicStore((state) => state.search);
  const savedIds = useMusicStore((state) => state.savedIds);
  const toggleSave = useMusicStore((state) => state.toggleSave);
  const hydrate = useMusicStore((state) => state.hydrate);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const results = search(debounced);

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
            <Text style={[styles.section, type.bodyStrong, { color: theme.text }]}>Trending searches</Text>
            <View style={styles.chips}>
              {MUSIC_TRENDING.map((word) => (
                <Pressable key={word} onPress={() => setQuery(word)} style={[styles.chip, { backgroundColor: theme.surfaceAlt }]}>
                  <Text style={[styles.chipText, { color: theme.text }]}>{word}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {query && results.length === 0 ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>No music matches “{query}”.</Text>
        ) : null}
        {results.map((track, index) => (
          <AudioRow
            key={track.id}
            track={track}
            index={index}
            saved={savedIds.includes(track.id)}
            playing={playing === track.id}
            onPlay={() => setPlaying(playing === track.id ? null : track.id)}
            onSave={() => toggleSave(track.id)}
          />
        ))}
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
  empty: { textAlign: 'center', paddingTop: 40, fontSize: 14 },
});

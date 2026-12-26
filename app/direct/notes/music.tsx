/**
 * Note music picker — /direct/notes/music
 *   esogram://direct/notes/music
 *
 * Search a track from the global Audius catalogue through the Worker and tap
 * it. The picker replaces itself with the create sheet and passes `musicId`,
 * `musicTitle` and `musicArtist`, so the chosen clip is kept.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useTheme } from '@/lib/theme';
import { useBackgroundAudio } from '@/lib/useBackgroundAudio';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { isApiConfigured } from '@/lib/config';
import { MUSIC_CATEGORIES } from '@/lib/musicDiscovery';
import { MUSIC_UNAVAILABLE, formatTrackTime } from '@/lib/globalMusic';
import { goBack } from '@/utils/navigation';

const SUGGESTIONS = MUSIC_CATEGORIES.slice(0, 6).map((item) => item.label);

export default function NoteMusicScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ text?: string; emoji?: string; audience?: string }>();
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<AudiusTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const player = useAudioPlayer(null);
  useAudioPlayerStatus(player);
  const previewTrack = rows.find((track) => track.id === playing);
  useBackgroundAudio(player, Boolean(playing), {
    title: previewTrack?.name ?? 'Music preview',
    artist: previewTrack?.artist,
  });

  useEffect(() => {
    return () => player.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    const value = query.trim();
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        if (!isApiConfigured) throw new Error(MUSIC_UNAVAILABLE);
        const tracks = value
          ? await searchAudiusTracks(value)
          : await getTrendingAudiusTracks('');
        if (!active) return;
        setRows(tracks);
      } catch {
        if (!active) return;
        setRows([]);
        setError(MUSIC_UNAVAILABLE);
      } finally {
        if (active) setLoading(false);
      }
    }, value ? 300 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const preview = (track: AudiusTrack) => {
    if (playing === track.id) {
      player.pause();
      setPlaying(null);
      return;
    }
    player.replace(getAudiusStreamUrl(track.id));
    player.play();
    setPlaying(track.id);
  };

  const choose = (track: AudiusTrack) => {
    player.pause();
    const search = new URLSearchParams({
      musicId: track.id,
      musicTitle: track.name,
      musicArtist: track.artist,
      noteType: 'music',
      text: typeof params.text === 'string' ? params.text : '',
      emoji: typeof params.emoji === 'string' ? params.emoji : '💬',
      audience: typeof params.audience === 'string' ? params.audience : 'followers',
    }).toString();
    router.replace(`/direct/notes/create?${search}` as never);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/direct/notes/create')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Add music</Text>
        <View style={styles.icon} />
      </View>
      <View style={[styles.search, { backgroundColor: theme.input, borderColor: theme.border }]}>
        <Ionicons name="search" size={17} color={theme.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search music"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
          autoFocus
          autoCorrect={false}
          accessibilityLabel="Search music for a note"
        />
      </View>
      {!query ? (
        <View style={styles.trending}>
          {SUGGESTIONS.map((word) => (
            <Pressable key={word} onPress={() => setQuery(word)} style={[styles.chip, { backgroundColor: theme.surfaceAlt }]}>
              <Text style={[styles.chipText, { color: theme.text }]}>{word}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {loading ? <ActivityIndicator style={{ marginTop: 24 }} color={theme.textMuted} /> : null}
      {!loading && error ? (
        <Text style={[styles.note, { color: theme.textMuted }]}>{error}</Text>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <Text style={[styles.note, { color: theme.textMuted }]}>
          {query ? `No music matches “${query}”.` : 'No tracks available right now.'}
        </Text>
      ) : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
        {rows.map((track, index) => (
          <View key={track.id} style={[styles.row, { borderBottomColor: theme.border }]}>
            <Pressable
              onPress={() => preview(track)}
              style={[styles.cover, { backgroundColor: index % 2 ? '#E7DDF3' : '#D9E7F2' }]}
              accessibilityRole="button"
              accessibilityLabel={`Preview ${track.name}`}>
              <Ionicons name={playing === track.id ? 'pause' : 'play'} size={17} color="#000000" />
            </Pressable>
            <Pressable onPress={() => choose(track)} style={{ flex: 1 }} accessibilityRole="button">
              <Text style={[styles.track, { color: theme.text }]} numberOfLines={1}>{track.name}</Text>
              <Text style={[styles.artist, { color: theme.textMuted }]} numberOfLines={1}>
                {track.artist} · {formatTrackTime(track.duration)}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => choose(track)}
              style={[styles.add, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Add ${track.name}`}>
              <Text style={[styles.addText, { color: theme.text }]}>Add</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, paddingHorizontal: 12, minHeight: 42, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, fontSize: 14 },
  trending: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 12, paddingBottom: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  chipText: { fontSize: 12 },
  note: { textAlign: 'center', paddingVertical: 24, paddingHorizontal: 16, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  cover: { width: 44, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  track: { fontSize: 14, fontWeight: '700' },
  artist: { fontSize: 12, marginTop: 2 },
  add: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 11, paddingVertical: 5 },
  addText: { fontSize: 12, fontWeight: '700' },
});

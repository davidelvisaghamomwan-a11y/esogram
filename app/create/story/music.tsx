/**
 * Add Music sticker — /create/story/music?uri=…&kind=…
 *
 * Search the song list, pick a track, then choose the clip length and the card
 * style. The preview shows the music card with its lyric line.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MusicSticker } from '@/components/MusicSticker';
import { StickerCreateShell } from '@/components/story/StickerCreateShell';
import { useLayout } from '@/lib/layout';
import {
  MUSIC_DURATIONS,
  MUSIC_LIBRARY,
  MUSIC_STYLES,
  newStoryMusic,
  setMusicDraft,
  type MusicStyle,
  type MusicTrack,
} from '@/lib/stickerDrafts';
import { useTheme } from '@/lib/theme';

export default function AddMusicStoryScreen() {
  const router = useRouter();
  const colors = useTheme();
  const { gutter, contentMax } = useLayout();
  const params = useLocalSearchParams<{ uri?: string; kind?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';

  const [searchText, setSearchText] = useState('');
  const [selected, setSelected] = useState<MusicTrack>(MUSIC_LIBRARY[0]);
  const [playing, setPlaying] = useState(false);
  const [clipLength, setClipLength] = useState<number>(15);
  const [style, setStyle] = useState<MusicStyle>('lyrics');

  const results = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    if (!query) return MUSIC_LIBRARY;
    return MUSIC_LIBRARY.filter(
      (song) => song.title.toLowerCase().includes(query) || song.artist.toLowerCase().includes(query)
    );
  }, [searchText]);

  const done = () => {
    setMusicDraft(uri, newStoryMusic(selected, { startTime: 12, duration: clipLength, style }));
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor');
  };

  return (
    <StickerCreateShell
      title="Add Music"
      uri={uri}
      onDone={done}
      preview={
        <MusicSticker
          title={selected.title}
          artist={selected.artist}
          cover={selected.cover}
          lyrics={selected.lyrics}
          startTime={12}
          duration={clipLength}
          playing={playing}
          compact
          style={styles.previewSticker}
        />
      }
    >
      <View style={[styles.searchBar, { backgroundColor: colors.input, borderColor: colors.border, marginHorizontal: gutter, maxWidth: contentMax - gutter * 2, alignSelf: 'center', width: '100%' }]}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search songs"
          placeholderTextColor={colors.textMuted}
          style={[styles.searchInput, { color: colors.text }]}
          accessibilityLabel="Search songs"
          autoCorrect={false}
        />
      </View>

      <FlatList
        data={results}
        keyExtractor={(song) => song.id}
        scrollEnabled={false}
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: colors.border }]} />}
        ListEmptyComponent={
          <Text style={[styles.note, { color: colors.textMuted }]}>No songs match that search.</Text>
        }
        renderItem={({ item }) => {
          const active = item.id === selected.id;
          return (
            <TouchableOpacity
              onPress={() => {
                setSelected(item);
                setPlaying(false);
              }}
              style={[styles.songRow, active ? { backgroundColor: colors.surface } : null]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${item.title} by ${item.artist}`}
            >
              <Image source={{ uri: item.cover }} style={styles.cover} accessibilityLabel={`${item.title} cover`} />
              <View style={styles.songText}>
                <Text style={[styles.songTitle, { color: colors.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.songArtist, { color: colors.textMuted }]} numberOfLines={1}>
                  {item.artist}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setSelected(item);
                  setPlaying((current) => (active ? !current : true));
                }}
                style={[styles.play, { backgroundColor: colors.accent }]}
                accessibilityRole="button"
                accessibilityLabel={`Play ${item.title}`}
              >
                <Ionicons name="play" size={14} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={[styles.duration, { color: colors.textMuted }]}>{item.duration}</Text>
            </TouchableOpacity>
          );
        }}
      />

      <Text style={[styles.label, { color: colors.text }]}>Lyrics</Text>
      <Text style={[styles.lyrics, { color: colors.textMuted }]} numberOfLines={3}>
        {selected.lyrics}
      </Text>

      <Text style={[styles.label, { color: colors.text }]}>Clip length</Text>
      <View style={styles.chipRow}>
        {MUSIC_DURATIONS.map((seconds) => {
          const active = seconds === clipLength;
          return (
            <TouchableOpacity
              key={`duration-${seconds}`}
              onPress={() => setClipLength(seconds)}
              style={[
                styles.chip,
                {
                  borderColor: active ? colors.accent : colors.border,
                  backgroundColor: active ? colors.accent : 'transparent',
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${seconds} seconds`}
            >
              <Text style={[styles.chipText, { color: active ? colors.onAccent : colors.text }]}>{`${seconds}s`}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.label, { color: colors.text }]}>Style</Text>
      <View style={styles.chipRow}>
        {MUSIC_STYLES.map((value) => {
          const active = value === style;
          return (
            <TouchableOpacity
              key={`style-${value}`}
              onPress={() => setStyle(value)}
              style={[
                styles.chip,
                {
                  borderColor: active ? colors.accent : colors.border,
                  backgroundColor: active ? colors.accent : 'transparent',
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${value} style`}
            >
              <Text style={[styles.chipText, { color: active ? colors.onAccent : colors.text }]}>
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.hint, { color: colors.textMuted }]}>You can add only 1 Music per Story</Text>
    </StickerCreateShell>
  );
}

const styles = StyleSheet.create({
  previewSticker: { width: '100%', minWidth: 0, maxWidth: 260 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  songRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderRadius: 12 },
  separator: { height: StyleSheet.hairlineWidth },
  cover: { width: 46, height: 46, borderRadius: 8 },
  songText: { flex: 1 },
  songTitle: { fontSize: 15, fontWeight: '600' },
  songArtist: { fontSize: 13 },
  play: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  duration: { fontSize: 13, minWidth: 34, textAlign: 'right' },
  label: { fontSize: 15, fontWeight: '600' },
  lyrics: { fontSize: 15, lineHeight: 21 },
  chipRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  chip: {
    minWidth: 56,
    minHeight: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  chipText: { fontSize: 15, fontWeight: '700' },
  note: { fontSize: 14 },
  hint: { fontSize: 13, fontWeight: '600' },
});

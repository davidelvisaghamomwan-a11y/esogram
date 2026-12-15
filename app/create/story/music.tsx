/**
 * Add Music sticker — /create/story/music?uri=…&kind=…
 *
 * Search the song list, pick a track, then choose the clip length and the card
 * style. The preview shows the music card with its lyric line.
 */
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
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
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import {
  MUSIC_DURATIONS,
  MUSIC_STYLES,
  newStoryMusic,
  setMusicDraft,
  type MusicStyle,
  type MusicTrack,
} from '@/lib/stickerDrafts';
import { useTheme } from '@/lib/theme';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';

export default function AddMusicStoryScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ uri?: string; kind?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';

  const [searchText, setSearchText] = useState('');
  const [selected, setSelected] = useState<AudiusTrack | null>(null);
  const [tracks, setTracks] = useState<AudiusTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [startTime, setStartTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const player = useAudioPlayer(null);
  const [clipLength, setClipLength] = useState<number>(15);
  const [style, setStyle] = useState<MusicStyle>('lyrics');

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const found = searchText.trim()
          ? await searchAudiusTracks(searchText.trim())
          : await getTrendingAudiusTracks();
        if (alive) setTracks(found.filter((track) => track.id));
      } catch {
        if (alive) setTracks([]);
      } finally {
        if (alive) setLoading(false);
      }
    }, searchText.trim() ? 350 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [searchText]);

  useEffect(() => {
    if (!selected || !playing) {
      player.pause();
      return;
    }
    try {
      player.replace({ uri: getAudiusStreamUrl(selected.id) });
      player.play();
    } catch {
      setPlaying(false);
    }
    return () => { player.pause(); };
  }, [player, playing, selected?.id]);

  const results = useMemo(() => tracks, [tracks]);
  const selectedForSticker: MusicTrack | null = selected ? {
    id: selected.id,
    title: selected.name,
    artist: selected.artist,
    duration: `${Math.floor(selected.duration / 60)}:${String(selected.duration % 60).padStart(2, '0')}`,
    cover: selected.artworkUrl ?? '',
    audioUrl: getAudiusStreamUrl(selected.id),
    lyrics: '',
  } : null;

  const done = () => {
    if (!selectedForSticker) return;
    setMusicDraft(uri, newStoryMusic(selectedForSticker, { startTime, duration: clipLength, style }));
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
          title={selected?.name ?? 'Choose a song'}
          artist={selected?.artist ?? 'Audius music'}
          cover={selected?.artworkUrl ?? undefined}
          lyrics={undefined}
          startTime={startTime}
          duration={clipLength}
          playing={playing}
          onTogglePlay={() => setPlaying((value) => !value)}
          compact
          style={styles.previewSticker}
        />
      }
    >
      <View style={[styles.searchBar, { backgroundColor: colors.input, borderColor: colors.border }]}>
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
          <Text style={[styles.note, { color: colors.textMuted }]}>{loading ? 'Loading music…' : 'No tracks found. Try another search.'}</Text>
        }
        renderItem={({ item }) => {
          const active = item.id === selected?.id;
          return (
            <TouchableOpacity
              onPress={() => {
                setSelected(item);
                setStartTime(0);
                setPlaying(false);
              }}
              style={[styles.songRow, active ? { backgroundColor: colors.surface } : null]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${item.name} by ${item.artist}`}
            >
              {item.artworkUrl ? <Image source={{ uri: item.artworkUrl }} style={styles.cover} accessibilityLabel={`${item.name} cover`} /> : <View style={[styles.cover, { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="musical-note" size={20} color={colors.textMuted} /></View>}
              <View style={styles.songText}>
                <Text style={[styles.songTitle, { color: colors.text }, bold]} numberOfLines={1}>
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
              <Text style={[styles.duration, { color: colors.textMuted }]}>{`${Math.floor(item.duration / 60)}:${String(item.duration % 60).padStart(2, '0')}`}</Text>
            </TouchableOpacity>
          );
        }}
      />

      {selected ? <>
        <Text style={[styles.label, { color: colors.text }]}>Start position</Text>
        <View style={styles.chipRow}>
          <TouchableOpacity onPress={() => setStartTime((value) => Math.max(0, value - 5))} style={[styles.chip, { borderColor: colors.border }]}><Text style={{ color: colors.text }}>−5s</Text></TouchableOpacity>
          <Text style={[styles.note, { color: colors.textMuted, alignSelf: 'center' }]}>{Math.floor(startTime / 60)}:{String(startTime % 60).padStart(2, '0')}</Text>
          <TouchableOpacity onPress={() => setStartTime((value) => Math.min(Math.max(0, selected.duration - clipLength), value + 5))} style={[styles.chip, { borderColor: colors.border }]}><Text style={{ color: colors.text }}>+5s</Text></TouchableOpacity>
        </View>
      </> : null}

      <Text style={[styles.label, { color: colors.text }]}>Clip length</Text>
      <View style={styles.chipRow}>
        {MUSIC_DURATIONS.map((seconds) => {
          const active = seconds === clipLength;
          return (
            <TouchableOpacity
              key={`duration-${seconds}`}
              onPress={() => { setClipLength(seconds); if (selected) setStartTime((value) => Math.min(value, Math.max(0, selected.duration - seconds))); }}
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
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.text }, bold]}>{`${seconds}s`}</Text>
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
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.text }, bold]}>
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.hint, bold, { color: colors.textMuted }]}>Choose a track from Audius, then select the clip and its start position.</Text>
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
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
  songRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderRadius: 12 },
  separator: { height: StyleSheet.hairlineWidth },
  cover: { width: 46, height: 46, borderRadius: 8 },
  songText: { flex: 1 },
  songTitle: { fontSize: 17, fontWeight: '700' },
  songArtist: { fontSize: 15 },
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

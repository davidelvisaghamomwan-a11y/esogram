/**
 * Add Music sticker — /create/story/music?uri=…&kind=…
 *
 * Uses the live Audius catalogue through Esogram's Worker. No bundled sample
 * songs or fabricated stream URLs are used as a fallback.
 */
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks } from '@/lib/audius';
import { isApiConfigured } from '@/lib/config';
import {
  MUSIC_DURATIONS,
  MUSIC_STYLES,
  newStoryMusic,
  setMusicDraft,
  type MusicStyle,
  type MusicTrack,
} from '@/lib/stickerDrafts';
import { useTheme } from '@/lib/theme';
import { useNotificationStore } from '@/store/notificationStore';

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export default function AddMusicStoryScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ uri?: string; kind?: string; duration?: string; trackId?: string; trackTitle?: string; startTime?: string; clipLength?: string; timelineStart?: string; style?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';

  const storyDuration = Math.max(1, Math.min(15, Number(params.duration) || 15));
  const [searchText, setSearchText] = useState(typeof params.trackTitle === 'string' ? params.trackTitle : '');
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [selected, setSelected] = useState<MusicTrack | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clipLength, setClipLength] = useState<number>(() => Math.min(15, storyDuration, Number(params.clipLength) || 15));
  const [startTime, setStartTime] = useState(typeof params.startTime === 'string' ? params.startTime : '0');
  const [timelineStart, setTimelineStart] = useState(typeof params.timelineStart === 'string' ? params.timelineStart : '0');
  const [style, setStyle] = useState<MusicStyle>(params.style === 'cover' || params.style === 'minimal' ? params.style : 'lyrics');
  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        if (!isApiConfigured) throw new Error('The live music catalogue is not configured.');
        const rows = searchText.trim()
          ? await searchAudiusTracks(searchText.trim())
          : await getTrendingAudiusTracks();
        if (!active) return;
        setTracks(rows.map((track) => ({
          id: track.id,
          title: track.name,
          artist: track.artist,
          duration: track.duration,
          cover: track.artworkUrl ?? undefined,
          audioUrl: getAudiusStreamUrl(track.id),
          lyrics: '',
        })));
      } catch (problem) {
        if (!active) return;
        setTracks([]);
        setError(problem instanceof Error ? problem.message : 'Music is unavailable right now.');
      } finally {
        if (active) setLoading(false);
      }
    }, searchText.trim() ? 300 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchText]);

  useEffect(() => {
    if (typeof params.trackId !== 'string' || !params.trackId || !tracks.length) return;
    const match = tracks.find((track) => track.id === params.trackId);
    if (!match) return;
    setSelected(match);
    setClipLength((current) => Math.min(current, storyDuration, Math.max(1, Math.floor(match.duration))));
    setStartTime(typeof params.startTime === 'string' ? params.startTime : '0');
    setTimelineStart(typeof params.timelineStart === 'string' ? params.timelineStart : '0');
  }, [params.trackId, params.startTime, params.timelineStart, tracks, storyDuration]);

  useEffect(() => () => {
    try { player.pause(); } catch { /* Player may already be released. */ }
  }, [player]);

  const chooseTrack = (track: MusicTrack) => {
    player.pause();
    setSelected(track);
    setClipLength((current) => Math.min(current, storyDuration, Math.max(1, Math.floor(track.duration))));
  };

  const togglePreview = (track: MusicTrack) => {
    if (selected?.id === track.id && playerStatus.playing) {
      player.pause();
      return;
    }
    if (selected?.id !== track.id) {
      setSelected(track);
      player.replace(track.audioUrl);
    }
    player.play();
  };

  const effectiveClipLength = selected
    ? Math.max(1, Math.min(clipLength, storyDuration, Math.floor(selected.duration) || clipLength))
    : Math.min(clipLength, storyDuration);
  const selectedStart = selected
    ? Math.max(0, Math.min(Math.floor(Number(startTime) || 0), Math.max(0, selected.duration - effectiveClipLength)))
    : 0;
  const maxTimelineStart = Math.max(0, storyDuration - effectiveClipLength);
  const selectedTimelineStart = Math.max(0, Math.min(Number(timelineStart) || 0, maxTimelineStart));
  const maxClipLength = selected ? Math.max(1, Math.min(storyDuration, Math.floor(selected.duration) || storyDuration)) : storyDuration;
  const availableClipLengths = Array.from(new Set([...MUSIC_DURATIONS.filter((seconds) => seconds <= maxClipLength), maxClipLength])).sort((a, b) => a - b);

  const done = () => {
    if (!selected) {
      useNotificationStore.getState().flash('Choose a track from Audius first');
      return;
    }
    player.pause();
    setMusicDraft(uri, newStoryMusic(selected, {
      startTime: selectedStart,
      duration: effectiveClipLength,
      timelineStart: selectedTimelineStart,
      style,
    }));
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor');
  };

  return (
    <StickerCreateShell
      title="Add Music"
      uri={uri}
      onDone={done}
      preview={
        selected ? (
          <MusicSticker
            title={selected.title}
            artist={selected.artist}
            cover={selected.cover}
            lyrics={selected.lyrics}
            startTime={selectedStart}
            duration={effectiveClipLength}
            playing={playerStatus.playing}
            compact
            style={styles.previewSticker}
          />
        ) : (
          <View style={[styles.emptyPreview, { backgroundColor: colors.surface }]}>
            <Ionicons name="musical-notes-outline" size={28} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted }}>Choose a real track to preview it here</Text>
          </View>
        )
      }
    >
      <View style={[styles.searchBar, { backgroundColor: colors.input, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search Audius songs"
          placeholderTextColor={colors.textMuted}
          style={[styles.searchInput, { color: colors.text }]}
          accessibilityLabel="Search Audius songs"
          autoCorrect={false}
        />
      </View>

      {loading ? <ActivityIndicator color={colors.accent} /> : null}
      {error ? <Text style={[styles.note, { color: colors.textMuted }]}>{error}</Text> : null}
      {!loading && !error && !tracks.length ? (
        <Text style={[styles.note, { color: colors.textMuted }]}>No tracks match that search.</Text>
      ) : null}

      <FlatList
        data={tracks}
        keyExtractor={(track) => track.id}
        scrollEnabled={false}
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: colors.border }]} />}
        renderItem={({ item }) => {
          const active = item.id === selected?.id;
          const playing = active && playerStatus.playing;
          return (
            <View style={[styles.songRow, active ? { backgroundColor: colors.surface } : null]}>
              {item.cover ? (
                <Image source={{ uri: item.cover }} style={styles.cover} accessibilityLabel={`${item.title} cover`} />
              ) : (
                <View style={[styles.cover, styles.coverFallback, { backgroundColor: colors.input }]}>
                  <Ionicons name="musical-note" size={18} color={colors.textMuted} />
                </View>
              )}
              <TouchableOpacity
                onPress={() => chooseTrack(item)}
                style={styles.songText}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Select ${item.title} by ${item.artist}`}
              >
                <Text style={[styles.songTitle, { color: colors.text }, bold]} numberOfLines={1}>{item.title}</Text>
                <Text style={[styles.songArtist, { color: colors.textMuted }]} numberOfLines={1}>{item.artist}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => togglePreview(item)}
                style={[styles.play, { backgroundColor: colors.accent }]}
                accessibilityRole="button"
                accessibilityLabel={`${playing ? 'Pause' : 'Preview'} ${item.title}`}
              >
                <Ionicons name={playing ? 'pause' : 'play'} size={14} color="#FFFFFF" />
              </TouchableOpacity>
              <Text style={[styles.duration, { color: colors.textMuted }]}>{formatDuration(item.duration)}</Text>
            </View>
          );
        }}
      />

      {selected ? (
        <>
          <Text style={[styles.label, { color: colors.text }]}>Lyrics</Text>
          <Text style={[styles.lyrics, { color: colors.textMuted }]} numberOfLines={3}>
            {selected.lyrics || 'Lyrics are not supplied by the catalogue for this track.'}
          </Text>

          <Text style={[styles.label, { color: colors.text }]}>Clip length</Text>
          <View style={styles.chipRow}>
            {availableClipLengths.map((seconds) => {
              const active = seconds === clipLength;
              return (
                <TouchableOpacity
                  key={`duration-${seconds}`}
                  onPress={() => { setClipLength(seconds); setTimelineStart((value) => String(Math.min(Number(value) || 0, Math.max(0, storyDuration - seconds)))); }}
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

          <Text style={[styles.label, { color: colors.text }]}>Start at (seconds)</Text>
          <TextInput
            value={startTime}
            onChangeText={setStartTime}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.textMuted}
            style={[styles.startInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
            accessibilityLabel="Music clip start time in seconds"
          />
          <Text style={[styles.note, { color: colors.textMuted }]}>
            Song range: 0–{Math.max(0, Math.floor(selected.duration - effectiveClipLength))} seconds.
          </Text>

          <Text style={[styles.label, { color: colors.text }]}>Place on story timeline (seconds)</Text>
          <TextInput
            value={timelineStart}
            onChangeText={setTimelineStart}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.textMuted}
            style={[styles.startInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
            accessibilityLabel="Music clip position on the story timeline in seconds"
          />
          <Text style={[styles.note, { color: colors.textMuted }]}>
            Story range: 0–{Math.floor(maxTimelineStart)} seconds.
          </Text>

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
        </>
      ) : null}
    </StickerCreateShell>
  );
}

const styles = StyleSheet.create({
  previewSticker: { width: '100%', minWidth: 0, maxWidth: 260 },
  emptyPreview: { width: '100%', minHeight: 92, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12 },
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
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  songText: { flex: 1, justifyContent: 'center', minHeight: 46 },
  songTitle: { fontSize: 15, fontWeight: '700' },
  songArtist: { fontSize: 13 },
  play: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  duration: { fontSize: 12, minWidth: 34, textAlign: 'right' },
  label: { fontSize: 14, fontWeight: '600' },
  lyrics: { fontSize: 14, lineHeight: 20 },
  startInput: { minHeight: 42, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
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
  chipText: { fontSize: 14, fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 18 },
});

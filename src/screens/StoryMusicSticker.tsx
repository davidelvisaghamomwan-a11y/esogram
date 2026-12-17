/**
 * Esogram STORY — MUSIC STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X        Add Music       Aa ☺ ⤓  │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + RED #EF4444 music sticker:
 *   │  │         - EMPTY -        │    │    white note, white title,
 *   │  │ ┌──────────────────────┐ │    │    #FECACA artist, white play
 *   │  │ │ ♫ Song Name       (▶)│ │    │    circle with red triangle
 *   │  │ │   Artist Name        │ │    │
 *   │  │ └──────────────────────┘ │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ [ Search for a song        ] │ │  #F3F4F6 search bar
 *   │ │ [♫] ▬▬▬▬▬▬  ▬▬▬▬       (▶)  │ │  #FEE2E2 icon square, red note,
 *   │ │ [♫] ▬▬▬▬▬▬  ▬▬▬▬       (▶)  │ │  white play circle, gray triangle
 *   │ │ Duration: 5s 10s 15s         │ │  after selecting a song
 *   │ │ Lyrics: Show / Hide / Album  │ │
 *   │ │ [          Done            ] │ │  RED #EF4444, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. Songs come from the real Audius catalogue; Play previews 15
 * seconds and stops any other song. Done saves
 * musicSticker = { songId, title, artist, audioUri, duration: 15,
 * showLyrics: true, x: 0.5, y: 0.4, style: 'red' }
 * to the shared sticker draft and returns to the Story Editor. X cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useAudioPlayer } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { isApiConfigured } from '@/lib/config';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#6B7280';
const RED = '#EF4444';
const LIGHT_PINK = '#FECACA';
const ICON_BG = '#FEE2E2';
const PLAY_GRAY = '#6B7280';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const SEARCH_BG = '#F3F4F6';
const LINE = '#E5E7EB';

const DURATIONS = [5, 10, 15] as const;
const LYRIC_STYLES = [
  { key: 'show', label: 'Show Lyrics', showLyrics: true },
  { key: 'hide', label: 'Hide Lyrics', showLyrics: false },
  { key: 'album', label: 'Album Only', showLyrics: false },
] as const;

function uid() {
  return `music-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryMusicSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<AudiusTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<AudiusTrack | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [duration, setDuration] = useState<number>(15);
  const [lyricStyle, setLyricStyle] = useState<'show' | 'hide' | 'album'>('show');

  const player = useAudioPlayer(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Live catalogue search (debounced).
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        if (!isApiConfigured) throw new Error('Music is unavailable right now.');
        const result = query.trim() ? await searchAudiusTracks(query.trim()) : await getTrendingAudiusTracks();
        if (!alive) return;
        setTracks(result.filter((track) => track.id).slice(0, 25));
      } catch {
        if (!alive) return;
        setTracks([]);
        setError('Music is unavailable right now.');
      } finally {
        if (alive) setLoading(false);
      }
    }, query.trim() ? 300 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(
    () => () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
      try {
        player.pause();
      } catch {
        // Player can already be released when the screen closes.
      }
    },
    [player],
  );

  const togglePlay = (track: AudiusTrack) => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (playingId === track.id) {
      try {
        player.pause();
      } catch {
        // Ignore.
      }
      setPlayingId(null);
      return;
    }
    try {
      player.replace(getAudiusStreamUrl(track.id));
      player.play();
      setPlayingId(track.id);
      stopTimer.current = setTimeout(() => {
        try {
          player.pause();
        } catch {
          // Ignore.
        }
        setPlayingId(null);
      }, 15000);
    } catch {
      setPlayingId(null);
    }
  };

  const selectTrack = (track: AudiusTrack) => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    try {
      player.pause();
    } catch {
      // Ignore.
    }
    setPlayingId(null);
    setSelected(track);
    setDuration(15);
  };

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    if (!selected) return;
    addStoryStickerDraft({
      id: uid(),
      type: 'music',
      emoji: '🎵',
      label: selected.name,
      x: 0.5,
      y: 0.4,
      scale: 1,
      style: 'red',
      songId: selected.id,
      title: selected.name,
      artist: selected.artist,
      audioUri: getAudiusStreamUrl(selected.id),
      duration,
      showLyrics: lyricStyle === 'show',
      lyricsStyle: lyricStyle,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  const previewTitle = selected?.name ?? 'Song Name';
  const previewArtist = selected?.artist ?? 'Artist Name';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: X, Add Music, icons */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding music">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Add Music</Text>
        <View style={styles.topRight}>
          <Text style={styles.aaIcon}>Aa</Text>
          <Ionicons name="happy-outline" size={24} color={BLACK} />
          <Ionicons name="download-outline" size={24} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + red music sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <View style={styles.cameraCircle}>
                <Ionicons name="camera" size={34} color="#AEB4BD" />
              </View>
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
            </View>
          )}

          {/* Red music sticker on top, center */}
          <View style={styles.stickerWrap} pointerEvents="none">
            <View style={styles.stickerCard}>
              <Ionicons name="musical-notes" size={30} color={WHITE} />
              <View style={styles.stickerTextCol}>
                <Text style={styles.stickerTitle} numberOfLines={1}>
                  {previewTitle}
                </Text>
                <Text style={styles.stickerArtist} numberOfLines={1}>
                  {previewArtist}
                </Text>
              </View>
              <View style={styles.stickerPlay}>
                <Ionicons name="play" size={18} color={RED} />
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: search, list, options, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={MUTED} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search for a song"
            placeholderTextColor={MUTED}
            style={styles.searchInput}
            autoCorrect={false}
            accessibilityLabel="Search for a song"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={MUTED} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {loading && tracks.length === 0 ? <ActivityIndicator style={styles.loader} color={RED} /> : null}
          {error ? <Text style={styles.emptyText}>{error}</Text> : null}
          {!loading && !error && tracks.length === 0 ? (
            <Text style={styles.emptyText}>No songs match your search.</Text>
          ) : null}
          {tracks.map((track) => {
            const active = selected?.id === track.id;
            const playing = playingId === track.id;
            return (
              <Pressable
                key={track.id}
                style={[styles.row, active ? styles.rowActive : null]}
                onPress={() => selectTrack(track)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Select ${track.name} by ${track.artist}`}>
                <View style={styles.rowIcon}>
                  <Ionicons name="musical-notes" size={22} color={RED} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {track.name}
                  </Text>
                  <Text style={styles.rowArtist} numberOfLines={1}>
                    {track.artist}
                  </Text>
                </View>
                <Pressable
                  style={styles.playBtn}
                  onPress={() => togglePlay(track)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${playing ? 'Pause' : 'Play'} preview of ${track.name}`}>
                  <Ionicons name={playing ? 'pause' : 'play'} size={16} color={PLAY_GRAY} />
                </Pressable>
              </Pressable>
            );
          })}

          {selected ? (
            <View style={styles.optionsBlock}>
              <Text style={styles.optionLabel}>Duration</Text>
              <View style={styles.chipsRow}>
                {DURATIONS.map((value) => {
                  const active = duration === value;
                  return (
                    <Pressable
                      key={value}
                      style={[styles.chip, active ? styles.chipActive : null]}
                      onPress={() => setDuration(value)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${value} second clip`}>
                      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{value} sec</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.optionLabel}>Lyrics style</Text>
              <View style={styles.chipsRow}>
                {LYRIC_STYLES.map((item) => {
                  const active = lyricStyle === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      style={[styles.chip, active ? styles.chipActive : null]}
                      onPress={() => setLyricStyle(item.key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={item.label}>
                      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{item.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </ScrollView>

        <Pressable
          style={[styles.doneButton, selected ? null : styles.disabled]}
          onPress={onDone}
          disabled={!selected}
          accessibilityRole="button"
          accessibilityLabel="Done, add music sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  disabled: { opacity: 0.45 },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: BLACK, fontSize: 18, fontFamily: fonts2026.sansBold },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 4 },
  aaIcon: { color: BLACK, fontSize: 18, fontFamily: fonts2026.sansBold },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
  photoBox: {
    height: 300,
    borderRadius: 20,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: -80,
  },
  cameraCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: '#AEB4BD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  stickerWrap: {
    position: 'absolute',
    bottom: 30,
    width: '84%',
    alignItems: 'center',
  },
  stickerCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: RED,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  stickerTextCol: { flex: 1 },
  stickerTitle: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
  stickerArtist: { color: LIGHT_PINK, fontSize: 14, fontFamily: fonts2026.sans },
  stickerPlay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  list: { flex: 1 },
  loader: { marginTop: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 66,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
    paddingHorizontal: 2,
  },
  rowActive: { backgroundColor: '#FEF2F2' },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: ICON_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextCol: { flex: 1 },
  rowTitle: { color: BLACK, fontSize: 16, fontFamily: fonts2026.sansMedium },
  rowArtist: { color: MUTED, fontSize: 13, marginTop: 2, fontFamily: fonts2026.sans },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsBlock: { paddingVertical: 10, gap: 6 },
  optionLabel: { color: MUTED, fontSize: 13, fontFamily: fonts2026.sans },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  chip: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: RED, borderColor: RED },
  chipText: { color: BLACK, fontSize: 13, fontFamily: fonts2026.sansMedium },
  chipTextActive: { color: WHITE },
  emptyText: { color: MUTED, fontSize: 14, textAlign: 'center', paddingVertical: 24, fontFamily: fonts2026.sans },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});

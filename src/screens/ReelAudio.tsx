/**
 * Esogram REEL — AUDIO Page (new design, MAIN; overrides the old placeholder).
 *
 *   ┌──────────────────────────────────┐
 *   │ <            Audio            ✕  │  white #FFFFFF, black title
 *   ├──────────────────────────────────┤
 *   │ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
 *   │ │      (video camera)         │  │  EMPTY user video placeholder:
 *   │ │ USER VIDEO WILL GO HERE -   │  │  #F3F4F6, dashed border, tap opens
 *   │ │ EMPTY                        │  │  the gallery. <Video source={{
 *   │ │ Select a video to preview... │  │  uri: userSelectedVideo }} /> when
 *   │ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │  the user picked a video (muted).
 *   │ [ 🔍 Search music            ]   │  #F3F4F6, #9CA3AF
 *   │ Trending                  See all│  black title, BLUE #2196F3 link
 *   │ (♫) Midnight City Lights  0:28   │  light RED #FECACA icon, RED #EF4444
 *   │     Artist          [▶ Play][Use]│  note; Play #DBEAFE/#2196F3;
 *   │ ...                              │  Use RED #EF4444 / white
 *   │ ─────────────────────────────────│
 *   │ (♫) Song  • artist   (⏸) [Use Audio]│ white player, BLACK #111827 circle,
 *   └──────────────────────────────────┘  BLUE #2196F3 Use Audio
 *
 * Songs come from the live Audius catalogue through the Worker
 * (getTrendingAudiusTracks / searchAudiusTracks). No bundled demo songs.
 * Audio previews use expo-av `Audio.Sound` and play over the muted user video.
 *
 * Back keeps the attached song; X cancels it (audio = null).
 * Use / Use Audio attaches { id, title, artist, url, duration } and returns to
 * ReelUpload. Picking a different song when one is attached asks Replace audio?
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Audio, ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks } from '@/lib/audius';
import { formatTrackTime, toAppTrack } from '@/lib/globalMusic';
import { useMusicStore } from '@/store/musicStore';
import { useNotificationStore } from '@/store/notificationStore';
import {
  peekReelDraft,
  setReelAudio,
  updateReelDraft,
  type ReelAudioTrack,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const ARTIST_GRAY = '#6B7280';
const RED = '#EF4444';
const ICON_BG = '#FECACA';
const PLAY_BG = '#DBEAFE';
const BLUE = '#2196F3';
const PLAYER_BTN = '#111827';
const INPUT_BG = '#F3F4F6';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const LINE = '#E5E7EB';
const DISABLED = '#9CA3AF';

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function ReelAudio() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const insets = useSafeAreaInsets();
  const { gutter, contentMax } = useLayout();
  const keyboardPad = useKeyboardPadding();
  const draft = peekReelDraft();

  const [selectedVideo, setSelectedVideo] = useState<string | null>(draft.video);
  const [selectedAudio, setSelectedAudioState] = useState<ReelAudioTrack | null>(draft.audio);

  const recentIds = useMusicStore((state) => state.recentIds);
  const musicLibrary = useMusicStore((state) => state.tracks);
  const [trending, setTrending] = useState<ReelAudioTrack[]>([]);
  const [results, setResults] = useState<ReelAudioTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const [selectedTrack, setSelectedTrack] = useState<ReelAudioTrack | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [pendingTrack, setPendingTrack] = useState<ReelAudioTrack | null>(null);

  const soundRef = useRef<Audio.Sound | null>(null);

  // Pick up a video/audio saved while away (e.g. from the gallery).
  useFocusEffect(
    useCallback(() => {
      const next = peekReelDraft();
      setSelectedVideo(next.video);
      setSelectedAudioState(next.audio);
    }, []),
  );

  /* ---------------- Live Audius catalogue ---------------- */
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void getTrendingAudiusTracks('')
      .then((tracks) => {
        if (!active) return;
        setTrending(
          tracks.map((track) => {
            const app = toAppTrack(track);
            return {
              id: app.id,
              title: app.title,
              artist: app.artist,
              url: getAudiusStreamUrl(track.id),
              duration: app.durationSec,
            };
          }),
        );
      })
      .catch(() => {
        if (active) setError('Could not load music. Check your connection and try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Live search: type a song name or artist.
  useEffect(() => {
    const value = query.trim();
    if (!value) {
      setResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(() => {
      void searchAudiusTracks(value)
        .then((tracks) => {
          if (!active) return;
          setResults(
            tracks.map((track) => {
              const app = toAppTrack(track);
              return {
                id: app.id,
                title: app.title,
                artist: app.artist,
                url: getAudiusStreamUrl(track.id),
                duration: app.durationSec,
              };
            }),
          );
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const searchingNow = query.trim().length > 0;
  const list = useMemo(() => (searchingNow ? results : trending), [searchingNow, results, trending]);
  // Recently Used: newest first, saved across launches by musicStore.
  const recentTracks = useMemo<ReelAudioTrack[]>(() => {
    const rows: ReelAudioTrack[] = [];
    for (const id of recentIds) {
      const track = musicLibrary.find((item) => item.id === id);
      if (!track) continue;
      rows.push({
        id: track.id,
        title: track.title,
        artist: track.artist,
        url: track.previewUrl,
        duration: track.durationSec,
      });
    }
    return rows;
  }, [musicLibrary, recentIds]);

  /* ---------------- expo-av sound control ---------------- */
  const unloadSound = useCallback(async () => {
    const sound = soundRef.current;
    soundRef.current = null;
    if (sound) {
      try {
        await sound.stopAsync();
        await sound.unloadAsync();
      } catch {
        // The sound was already released.
      }
    }
  }, []);

  const stopAll = useCallback(async () => {
    await unloadSound();
    setPlayingId(null);
    setIsPlaying(false);
  }, [unloadSound]);

  useEffect(
    () => () => {
      void unloadSound();
    },
    [unloadSound],
  );

  const startTrack = useCallback(
    async (track: ReelAudioTrack) => {
      await unloadSound();
      try {
        await Audio.setAudioModeAsync({
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
        });
        const { sound } = await Audio.Sound.createAsync({ uri: track.url }, { shouldPlay: true });
        soundRef.current = sound;
        setSelectedTrack(track);
        setPlayingId(track.id);
        setIsPlaying(true);
        sound.setOnPlaybackStatusUpdate((status) => {
          if (!status.isLoaded) return;
          if (status.didJustFinish) {
            setPlayingId(null);
            setIsPlaying(false);
          }
        });
      } catch {
        setPlayingId(null);
        setIsPlaying(false);
        flash('Could not play this song. Try again.');
      }
    },
    [unloadSound],
  );

  const onPlayRow = (track: ReelAudioTrack) => {
    // Play starts (and stops the other song). Pause on the same row = stop.
    if (playingId === track.id && isPlaying) {
      void stopAll();
      return;
    }
    void startTrack(track);
  };

  const onTogglePlayer = () => {
    if (!selectedTrack) return;
    const sound = soundRef.current;
    if (!sound || playingId !== selectedTrack.id) {
      void startTrack(selectedTrack);
      return;
    }
    if (isPlaying) {
      void sound.pauseAsync().then(() => setIsPlaying(false)).catch(() => {});
    } else {
      void sound.playAsync().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  /* ---------------- Video picker ---------------- */
  const pickVideo = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        flash('Allow photo access to pick a video.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        quality: 1,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const duration = Math.max(1, Math.round((asset.duration ?? 15_000) / 1000));
      setSelectedVideo(asset.uri);
      updateReelDraft({ video: asset.uri, duration });
    } catch {
      flash('Could not open the gallery.');
    }
  };

  /* ---------------- Attach / cancel audio ---------------- */
  const backToUpload = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/upload' as never);
  };

  const attach = useCallback(
    async (track: ReelAudioTrack) => {
      await stopAll();
      const audio: ReelAudioTrack = {
        id: track.id,
        title: track.title,
        artist: track.artist,
        url: track.url,
        duration: track.duration,
      };
      setReelAudio(audio);
      // Save the picked song to Recently Used (newest first) so it is on top tomorrow.
      const music = useMusicStore.getState();
      useMusicStore.setState({
        tracks: music.tracks.some((item) => item.id === audio.id)
          ? music.tracks
          : [
              {
                id: audio.id,
                title: audio.title,
                artist: audio.artist,
                durationSec: audio.duration ?? 0,
                mood: 'Trending',
                previewUrl: audio.url,
                artworkUrl: null,
              },
              ...music.tracks,
            ],
      });
      music.remember(audio.id);
      setSelectedAudioState(audio);
      setReplaceOpen(false);
      setPendingTrack(null);
      flash(`${audio.title} added to your reel`);
      backToUpload();
    },
    [stopAll],
  );

  const requestUse = (track: ReelAudioTrack) => {
    if (selectedAudio && selectedAudio.id !== track.id) {
      setPendingTrack(track);
      setReplaceOpen(true);
      return;
    }
    void attach(track);
  };

  const onBack = () => {
    // Back keeps the attached song.
    void stopAll();
    backToUpload();
  };

  const onCancel = () => {
    // X cancels the audio selection.
    void stopAll();
    setReelAudio(null);
    setSelectedAudioState(null);
    backToUpload();
  };

  const onUseBottom = () => {
    if (!selectedTrack) return;
    requestUse(selectedTrack);
  };

  const renderSongRow = (track: ReelAudioTrack) => {
    const playingThis = playingId === track.id && isPlaying;
    const attached = selectedAudio?.id === track.id;
    return (
      <Pressable
        key={track.id}
        style={styles.songRow}
        onPress={() => onPlayRow(track)}
        accessibilityRole="button"
        accessibilityLabel={`Play ${track.title} by ${track.artist}`}>
        <View style={styles.songIcon}>
          <MaterialCommunityIcons name="music-note" size={26} color={RED} />
        </View>
        <View style={styles.songInfo}>
          <Text style={styles.songTitle} numberOfLines={1}>
            {track.title}
          </Text>
          <Text style={styles.songArtist} numberOfLines={1}>
            {track.artist}
            {attached ? ' · Selected' : ''}
          </Text>
        </View>
        <Text style={styles.duration}>{formatTrackTime(track.duration ?? 0)}</Text>
        <Pressable
          style={styles.playBtn}
          onPress={() => onPlayRow(track)}
          accessibilityRole="button"
          accessibilityLabel={playingThis ? `Pause ${track.title}` : `Play ${track.title}`}>
          <Ionicons name={playingThis ? 'pause' : 'play'} size={15} color={BLUE} />
          <Text style={styles.playText}>{playingThis ? 'Pause' : 'Play'}</Text>
        </Pressable>
        <Pressable
          style={styles.useBtn}
          onPress={() => requestUse(track)}
          accessibilityRole="button"
          accessibilityLabel={`Use ${track.title}`}>
          <Text style={styles.useText}>Use</Text>
        </Pressable>
      </Pressable>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: back <, Audio, X */}
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back, keep audio">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Audio</Text>
        <Pressable style={styles.topIcon} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel audio selection">
          <Ionicons name="close" size={30} color={BLACK} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ ...styles.content, paddingHorizontal: gutter, paddingBottom: insets.bottom + 18 + keyboardPad, maxWidth: contentMax, width: '100%', alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={false}>
        {/* Empty user video box; tap opens the phone gallery */}
        <Pressable
          style={styles.videoBox}
          onPress={() => void pickVideo()}
          accessibilityRole="button"
          accessibilityLabel="Pick a video from your gallery">
          {selectedVideo ? (
            <Video
              source={{ uri: selectedVideo }}
              style={styles.userVideo}
              resizeMode={ResizeMode.CONTAIN}
              isMuted
              shouldPlay
              isLooping
              useNativeControls={false}
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="videocam-outline" size={58} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
              <Text style={styles.emptySub}>Select a video to preview its audio</Text>
            </View>
          )}
        </Pressable>

        {/* Audio Mix: opens the mixer for original video + music volume */}
        <Pressable
          style={styles.mixRow}
          onPress={() => router.push(`/reel/audio-mix${from ? `?from=${from}` : ''}` as never)}
          accessibilityRole="button"
          accessibilityLabel="Audio Mix">
          <View style={styles.mixIcon}>
            <Ionicons name="options" size={22} color={BLACK} />
          </View>
          <View style={styles.mixInfo}>
            <Text style={styles.mixTitle}>Audio Mix</Text>
            <Text style={styles.mixSub}>
              Original {Math.round(draft.mix.originalVolume)}% · Music {Math.round(draft.mix.musicVolume)}%
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color={GRAY} />
        </Pressable>

        {/* Search bar: live filter; X clears back to Trending */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={21} color={GRAY} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search music"
            placeholderTextColor={GRAY}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search music"
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={21} color={GRAY} />
            </Pressable>
          ) : null}
        </View>

        {/* Heading: Trending / Results + See all */}
        <View style={styles.headingRow}>
          <Text style={styles.heading}>{searchingNow ? 'Results' : 'Trending'}</Text>
          <Pressable
            onPress={() => router.push('/reel/audio-all' as never)}
            accessibilityRole="button"
            accessibilityLabel="See all trending audio">
            <Text style={styles.seeAll}>See all</Text>
          </Pressable>
        </View>

        {(loading && !searchingNow) || searching ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={BLUE} />
          </View>
        ) : error && !searchingNow ? (
          <Text style={styles.stateText}>{error}</Text>
        ) : list.length === 0 ? (
          <Text style={styles.stateText}>
            {searchingNow ? 'No songs match that search.' : 'No trending audio right now.'}
          </Text>
        ) : (
          list.map((track) => renderSongRow(track))
        )}

        {/* Recently Used: the last picked songs, newest on top */}
        {!searchingNow && recentTracks.length > 0 ? (
          <>
            <View style={styles.headingRow}>
              <Text style={styles.heading}>Recently Used</Text>
            </View>
            {recentTracks.map((track) => renderSongRow(track))}
          </>
        ) : null}
      </ScrollView>

      {/* Bottom player: white, top border gray, RED icon, BLACK circle, Use Audio */}
      <View style={[styles.player, { paddingBottom: insets.bottom + 8 + keyboardPad }]}>
        <View style={styles.songIcon}>
          <MaterialCommunityIcons name="music-note" size={24} color={RED} />
        </View>
        <View style={styles.songInfo}>
          <Text style={styles.playerTitle} numberOfLines={1}>
            {selectedTrack ? selectedTrack.title : 'No song selected'}
          </Text>
          <Text style={styles.playerArtist} numberOfLines={1}>
            {selectedTrack ? `${selectedTrack.artist} • Original audio` : 'Play a song to preview it'}
          </Text>
        </View>
        <Pressable
          style={[styles.pauseBtn, !selectedTrack ? styles.pauseBtnOff : null]}
          onPress={onTogglePlayer}
          disabled={!selectedTrack}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause preview' : 'Play preview'}>
          <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color={WHITE} />
        </Pressable>
        <Pressable
          style={[styles.useAudioBtn, !selectedTrack ? styles.useAudioOff : null]}
          onPress={onUseBottom}
          disabled={!selectedTrack}
          accessibilityRole="button"
          accessibilityLabel="Use Audio"
          accessibilityState={{ disabled: !selectedTrack }}>
          <Text style={styles.useAudioText}>Use Audio</Text>
        </Pressable>
      </View>

      {/* Replace audio? when a different song is picked */}
      <Modal visible={replaceOpen} transparent animationType="fade" onRequestClose={() => setReplaceOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Replace audio?</Text>
            <Text style={styles.modalText}>
              {selectedAudio?.title} will be replaced with {pendingTrack?.title}.
            </Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => {
                  setReplaceOpen(false);
                  setPendingTrack(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Cancel">
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalReplace}
                onPress={() => {
                  if (pendingTrack) void attach(pendingTrack);
                }}
                accessibilityRole="button"
                accessibilityLabel="Replace audio">
                <Text style={styles.modalReplaceText}>Replace</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topIcon: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: BLACK,
    fontSize: 24,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingBottom: 18,
  },
  videoBox: {
    marginTop: 4,
    height: 190,
    borderRadius: 18,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: {
    width: '100%',
    height: '100%',
  },
  emptyVideo: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  emptyText: {
    color: GRAY,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: 0.4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  emptySub: {
    color: GRAY,
    fontSize: 13,
    textAlign: 'center',
    fontFamily: fonts2026.sans,
  },
  mixRow: {
    marginTop: 14,
    minHeight: 64,
    borderRadius: 14,
    backgroundColor: INPUT_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  mixIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mixInfo: { flex: 1 },
  mixTitle: { color: BLACK, fontSize: 17, fontFamily: fonts2026.sansSemiBold },
  mixSub: { color: GRAY, fontSize: 14, marginTop: 2, fontFamily: fonts2026.sans },
  searchBar: {
    marginTop: 14,
    height: 48,
    borderRadius: 12,
    backgroundColor: INPUT_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 17,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  headingRow: {
    marginTop: 16,
    marginBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heading: {
    color: BLACK,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
  },
  seeAll: {
    color: BLUE,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 76,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  songIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: ICON_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  songInfo: {
    flex: 1,
  },
  songTitle: {
    color: BLACK,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
  songArtist: {
    color: ARTIST_GRAY,
    fontSize: 14,
    marginTop: 2,
    fontFamily: fonts2026.sans,
  },
  duration: {
    color: GRAY,
    fontSize: 14,
    fontFamily: fonts2026.sans,
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    borderRadius: 10,
    backgroundColor: PLAY_BG,
    paddingHorizontal: 10,
  },
  playText: {
    color: BLUE,
    fontSize: 15,
    fontFamily: fonts2026.sansSemiBold,
  },
  useBtn: {
    height: 36,
    borderRadius: 12,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  useText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  stateBox: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  stateText: {
    color: ARTIST_GRAY,
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: 28,
    fontFamily: fonts2026.sans,
  },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    backgroundColor: WHITE,
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  playerTitle: {
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  playerArtist: {
    color: ARTIST_GRAY,
    fontSize: 13,
    marginTop: 2,
    fontFamily: fonts2026.sans,
  },
  pauseBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PLAYER_BTN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseBtnOff: {
    opacity: 0.35,
  },
  useAudioBtn: {
    height: 44,
    borderRadius: 22,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  useAudioOff: {
    backgroundColor: DISABLED,
  },
  useAudioText: {
    color: WHITE,
    fontSize: 15,
    fontFamily: fonts2026.sansBold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: WHITE,
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
  },
  modalTitle: {
    color: BLACK,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  modalText: {
    color: ARTIST_GRAY,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    marginTop: 6,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  modalCancel: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: INPUT_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalReplace: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalReplaceText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansBold,
  },
});

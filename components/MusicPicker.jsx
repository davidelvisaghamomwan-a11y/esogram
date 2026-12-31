import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer } from 'expo-video';
import { Icon } from '@/components/Icon';
import { useTheme } from '@/lib/theme';
import {
  getAudiusStreamUrl,
  getTrendingAudiusTracks,
  searchAudiusArtists,
  searchAudiusTracks,
} from '@/lib/audius';

const formatTime = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const value = Math.floor(seconds);
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
};

export default function MusicPicker({ selectedTrack, onSelect, onClear }) {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  const [tab, setTab] = useState('tracks');
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState([]);
  const [artists, setArtists] = useState([]);
  const [loading, setLoading] = useState(false);
  const [previewId, setPreviewId] = useState(null);
  const [error, setError] = useState('');
  const player = useVideoPlayer(null, (instance) => {
    instance.timeUpdateEventInterval = 0;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { currentTime } = useEvent(player, 'timeUpdate', { currentTime: 0 });

  useEffect(() => {
    if (!visible) player.pause();
  }, [visible, player]);

  // Send preview time updates only while the picker is open and playing.
  useEffect(() => {
    try {
      player.timeUpdateEventInterval = visible && isPlaying ? 0.5 : 0;
    } catch {
      // The player may already be released.
    }
  }, [isPlaying, player, visible]);

  const loadTrending = async () => {
    setLoading(true);
    setError('');
    try {
      setTracks(await getTrendingAudiusTracks());
    } catch (err) {
      setError(err?.message || 'Could not load Audius music. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async () => {
    if (!query.trim()) {
      await loadTrending();
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (tab === 'artists') setArtists(await searchAudiusArtists(query));
      else setTracks(await searchAudiusTracks(query));
    } catch (err) {
      setError(err?.message || 'Music search failed. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const openPicker = () => {
    setVisible(true);
    setTab('tracks');
    if (!tracks.length) loadTrending();
  };

  const preview = async (track) => {
    try {
      if (previewId === track.id && isPlaying) {
        player.pause();
        return;
      }
      if (previewId !== track.id) {
        setPreviewId(track.id);
        player.replace({ uri: getAudiusStreamUrl(track.id) });
      }
      player.play();
    } catch {
      setError('This track is not available right now.');
    }
  };

  const choose = (track) => {
    onSelect({
      id: track.id,
      name: track.name,
      artist: track.artist,
      artworkUrl: track.artworkUrl ?? null,
    });
    player.pause();
    setVisible(false);
  };

  const duration = Number(player.duration) || 0;
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <View style={styles.wrapper}>
      <Pressable
        onPress={visible ? () => setVisible(false) : openPicker}
        style={[styles.openButton, { borderColor: theme.border, backgroundColor: theme.surface }]}
        accessibilityRole="button">
        <Text style={[styles.musicGlyph, { color: theme.accent }]}>♫</Text>
        <View style={styles.buttonText}>
          <Text style={[styles.buttonTitle, { color: theme.text }]}>
            {selectedTrack ? selectedTrack.name : 'Add music'}
          </Text>
          <Text style={[styles.buttonSubtitle, { color: theme.textMuted }]}>
            {selectedTrack ? selectedTrack.artist : 'Choose a soundtrack for this video'}
          </Text>
        </View>
        {selectedTrack ? (
          <Pressable onPress={onClear} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove soundtrack">
            <Text style={[styles.closeGlyph, { color: theme.textMuted }]}>×</Text>
          </Pressable>
        ) : (
          <Text style={{ color: theme.textMuted, fontSize: 20 }}>{visible ? '⌃' : '›'}</Text>
        )}
      </Pressable>

      {visible ? (
        <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.heading, { color: theme.text }]}>Choose soundtrack</Text>
          <View style={[styles.searchRow, { borderColor: theme.border }]}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={tab === 'artists' ? 'Search artists' : 'Search songs'}
              placeholderTextColor={theme.textMuted}
              style={[styles.searchInput, { color: theme.text }]}
              returnKeyType="search"
              onSubmitEditing={runSearch}
              autoCapitalize="none"
            />
            <Pressable onPress={runSearch} style={styles.searchButton} accessibilityRole="button" accessibilityLabel="Search music">
              <Icon name="search" size={19} color={theme.accent} />
            </Pressable>
          </View>
          <View style={styles.tabs}>
            {['tracks', 'artists'].map((value) => (
              <Pressable
                key={value}
                onPress={() => {
                  setTab(value);
                  setError('');
                  if (value === 'tracks' && !query.trim() && !tracks.length) loadTrending();
                }}
                style={[styles.tab, { borderBottomColor: tab === value ? theme.accent : 'transparent' }]}>
                <Text style={{ color: tab === value ? theme.accent : theme.textMuted, fontWeight: '700' }}>
                  {value === 'tracks' ? 'Songs' : 'Artists'}
                </Text>
              </Pressable>
            ))}
          </View>

          {loading ? <ActivityIndicator color={theme.accent} style={styles.loader} /> : null}
          {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

          {tab === 'tracks' ? (
            <View style={styles.results}>
              {!loading && !error && !tracks.length ? (
                <Text style={[styles.empty, { color: theme.textMuted }]}>No tracks found.</Text>
              ) : null}
              {tracks.map((track) => (
                <View key={track.id} style={[styles.trackRow, { borderBottomColor: theme.border }]}>
                  {track.artworkUrl ? (
                    <Image source={{ uri: track.artworkUrl }} style={styles.artwork} />
                  ) : (
                    <View style={[styles.artwork, styles.artworkFallback, { backgroundColor: theme.elevated }]}>
                      <Text style={{ color: theme.textMuted, fontSize: 19 }}>♫</Text>
                    </View>
                  )}
                  <View style={styles.trackInfo}>
                    <Text numberOfLines={1} style={[styles.trackName, { color: theme.text }]}>{track.name}</Text>
                    <Text numberOfLines={1} style={[styles.artistName, { color: theme.textMuted }]}>{track.artist}</Text>
                  </View>
                  <Pressable onPress={() => preview(track)} style={styles.smallAction} accessibilityRole="button" accessibilityLabel={previewId === track.id && isPlaying ? 'Pause preview' : 'Preview track'}>
                    <Icon name={previewId === track.id && isPlaying ? 'pause' : 'play'} size={18} color={theme.accent} />
                  </Pressable>
                  <Pressable onPress={() => choose(track)} style={[styles.addAction, { backgroundColor: theme.accent }]} accessibilityRole="button" accessibilityLabel="Select track">
                    <Text style={{ color: "#FFFFFF", fontSize: 21, lineHeight: 23 }}>+</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.results}>
              {!loading && !error && !artists.length ? (
                <Text style={[styles.empty, { color: theme.textMuted }]}>Search for an artist to find their profile.</Text>
              ) : null}
              {artists.map((artist) => (
                <View key={artist.id} style={[styles.trackRow, { borderBottomColor: theme.border }]}>
                  {artist.artworkUrl ? (
                    <Image source={{ uri: artist.artworkUrl }} style={[styles.artwork, styles.artistArtwork]} />
                  ) : (
                    <View style={[styles.artwork, styles.artistArtwork, styles.artworkFallback, { backgroundColor: theme.elevated }]}>
                      <Text style={{ color: theme.textMuted, fontSize: 18 }}>◉</Text>
                    </View>
                  )}
                  <View style={styles.trackInfo}>
                    <Text numberOfLines={1} style={[styles.trackName, { color: theme.text }]}>{artist.name}</Text>
                    <Text numberOfLines={1} style={[styles.artistName, { color: theme.textMuted }]}>@{artist.handle}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {previewId ? (
            <View style={[styles.playerBar, { borderTopColor: theme.border }]}>
              <Pressable onPress={() => player.seekBy(-10)} style={styles.seekButton} accessibilityRole="button" accessibilityLabel="Back ten seconds">
                <Text style={{ color: theme.text, fontSize: 10, fontWeight: "700" }}>−10</Text>
              </Pressable>
              <Pressable onPress={() => (isPlaying ? player.pause() : player.play())} style={styles.playButton} accessibilityRole="button" accessibilityLabel={isPlaying ? 'Pause music' : 'Play music'}>
                <Icon name={isPlaying ? 'pause' : 'play'} size={19} color={theme.accent} />
              </Pressable>
              <Pressable onPress={() => player.seekBy(10)} style={styles.seekButton} accessibilityRole="button" accessibilityLabel="Forward ten seconds">
                <Text style={{ color: theme.text, fontSize: 10, fontWeight: "700" }}>+10</Text>
              </Pressable>
              <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
                <View style={[styles.progressFill, { backgroundColor: theme.accent, width: `${progress}%` }]} />
              </View>
              <Text style={[styles.time, { color: theme.textMuted }]}>{formatTime(currentTime)}</Text>
            </View>
          ) : null}
          <Text style={[styles.attribution, { color: theme.textMuted }]}>Music provided by Audius</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginTop: 14 },
  openButton: { minHeight: 60, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
  musicGlyph: { fontSize: 22, width: 22, textAlign: 'center' },
  closeGlyph: { fontSize: 24, width: 22, textAlign: 'center' },
  buttonText: { flex: 1, minWidth: 0 },
  buttonTitle: { fontSize: 14, fontWeight: '700' },
  buttonSubtitle: { fontSize: 12, marginTop: 3 },
  panel: { marginTop: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12 },
  heading: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  searchRow: { minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderRadius: 9, flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1, paddingHorizontal: 11, minHeight: 44, fontSize: 14 },
  searchButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'transparent', marginTop: 10 },
  tab: { minHeight: 38, justifyContent: 'center', borderBottomWidth: 2, paddingHorizontal: 4 },
  loader: { marginVertical: 18 },
  error: { fontSize: 12, marginTop: 12 },
  results: { maxHeight: 310 },
  empty: { fontSize: 13, textAlign: 'center', paddingVertical: 18 },
  trackRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 7 },
  artwork: { width: 44, height: 44, borderRadius: 6 },
  artistArtwork: { borderRadius: 22 },
  artworkFallback: { alignItems: 'center', justifyContent: 'center' },
  trackInfo: { flex: 1, minWidth: 0 },
  trackName: { fontSize: 13, fontWeight: '700' },
  artistName: { fontSize: 11, marginTop: 3 },
  smallAction: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
  addAction: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  playerBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  seekButton: { width: 28, height: 32, alignItems: 'center', justifyContent: 'center' },
  playButton: { width: 30, height: 32, alignItems: 'center', justifyContent: 'center' },
  progressTrack: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: 3 },
  time: { fontSize: 10, minWidth: 28, textAlign: 'right' },
  attribution: { fontSize: 10, textAlign: 'center', marginTop: 10 },
});

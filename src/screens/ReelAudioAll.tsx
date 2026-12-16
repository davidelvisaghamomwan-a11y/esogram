/**
 * All trending audio — /reel/audio-all (full Trending list, infinite scroll).
 * Opened from See all on ReelAudio. Uses the live Audius trending catalogue.
 * Use attaches the song to the reel draft and returns to ReelUpload.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAudiusStreamUrl, getTrendingAudiusTracks } from '@/lib/audius';
import { formatTrackTime, toAppTrack } from '@/lib/globalMusic';
import { useMusicStore } from '@/store/musicStore';
import { peekReelDraft, setReelAudio, type ReelAudioTrack } from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const ARTIST_GRAY = '#6B7280';
const RED = '#EF4444';
const ICON_BG = '#FECACA';
const LINE = '#E5E7EB';

export default function ReelAudioAll() {
  const insets = useSafeAreaInsets();
  const [tracks, setTracks] = useState<ReelAudioTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [done, setDone] = useState(false);
  const offset = useRef(0);

  const load = useCallback(async (reset: boolean) => {
    if (reset) {
      offset.current = 0;
      setLoading(true);
      setDone(false);
    } else {
      setMore(true);
    }
    try {
      const rows = await getTrendingAudiusTracks('', offset.current);
      const mapped = rows.map((track) => {
        const app = toAppTrack(track);
        return {
          id: app.id,
          title: app.title,
          artist: app.artist,
          url: getAudiusStreamUrl(track.id),
          duration: app.durationSec,
        };
      });
      offset.current += mapped.length;
      if (mapped.length === 0) setDone(true);
      setTracks((current) => {
        if (reset) return mapped;
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...mapped.filter((item) => !seen.has(item.id))];
      });
    } catch {
      setDone(true);
    } finally {
      setLoading(false);
      setMore(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const onBack = () => (router.canGoBack() ? router.back() : router.replace('/reel/audio' as never));

  const onUse = (track: ReelAudioTrack) => {
    const current = peekReelDraft().audio;
    if (current && current.id !== track.id) {
      // Replace happens back on the audio page so the user confirms there.
      router.replace('/reel/audio' as never);
      return;
    }
    setReelAudio({
      id: track.id,
      title: track.title,
      artist: track.artist,
      url: track.url,
      duration: track.duration,
    });
    const music = useMusicStore.getState();
    useMusicStore.setState({
      tracks: music.tracks.some((item) => item.id === track.id)
        ? music.tracks
        : [
            {
              id: track.id,
              title: track.title,
              artist: track.artist,
              durationSec: track.duration ?? 0,
              mood: 'Trending',
              previewUrl: track.url,
              artworkUrl: null,
            },
            ...music.tracks,
          ],
    });
    music.remember(track.id);
    if (router.canGoBack()) router.back();
    else router.replace('/reel/audio' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.title}>Trending audio</Text>
        <View style={styles.backBtn} />
      </View>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#2196F3" />
        </View>
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (!more && !done) void load(false);
          }}
          ListEmptyComponent={<Text style={styles.empty}>No trending audio right now.</Text>}
          ListFooterComponent={more ? <ActivityIndicator color="#2196F3" style={styles.more} /> : null}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <View style={styles.icon}>
                <MaterialCommunityIcons name="music-note" size={26} color={RED} />
              </View>
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.artist} numberOfLines={1}>
                  {item.artist}
                </Text>
              </View>
              <Text style={styles.duration}>{formatTrackTime(item.duration ?? 0)}</Text>
              <Pressable
                style={styles.useBtn}
                onPress={() => onUse(item)}
                accessibilityRole="button"
                accessibilityLabel={`Use ${item.title}`}>
                <Text style={styles.useText}>Use</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  backBtn: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', color: BLACK, fontSize: 22, fontFamily: fonts2026.sansBold },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 74,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: ICON_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1 },
  name: { color: BLACK, fontSize: 17, fontFamily: fonts2026.sansSemiBold },
  artist: { color: ARTIST_GRAY, fontSize: 14, marginTop: 2, fontFamily: fonts2026.sans },
  duration: { color: GRAY, fontSize: 14, fontFamily: fonts2026.sans },
  useBtn: {
    height: 36,
    borderRadius: 12,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  useText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansSemiBold },
  empty: { color: ARTIST_GRAY, fontSize: 15, textAlign: 'center', paddingVertical: 32, fontFamily: fonts2026.sans },
  more: { paddingVertical: 18 },
});

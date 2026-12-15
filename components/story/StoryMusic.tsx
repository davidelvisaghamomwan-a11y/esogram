import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { isApiConfigured } from '@/lib/config';
import { STORY } from '@/lib/storyTheme';

type Soundtrack = { id: string; title: string; artist: string };

export function StorySoundtrack({
  trackId,
  playing,
  volume = 1,
  startTime = 0,
  duration = 0,
  timelineStart = 0,
  videoTimeMs,
}: {
  trackId: string;
  playing: boolean;
  volume?: number;
  /** Source offset within the Audius track, in seconds. */
  startTime?: number;
  /** Selected clip length, in seconds. */
  duration?: number;
  /** Position of the clip on the story timeline, in seconds. */
  timelineStart?: number;
  /** Native video clock. Omit for photo stories, where the clip loops. */
  videoTimeMs?: number;
}) {
  const focused = useIsFocused();
  const player = useAudioPlayer(isApiConfigured ? getAudiusStreamUrl(trackId) : null);
  const status = useAudioPlayerStatus(player);
  const hasVideoClock = typeof videoTimeMs === 'number';

  useEffect(() => {
    try {
      player.loop = false;
      player.volume = Math.max(0, Math.min(1, volume));
      if (!playing || !focused || !isApiConfigured) {
        player.pause();
        return;
      }

      if (hasVideoClock) {
        const elapsedMs = videoTimeMs - Math.max(0, timelineStart) * 1000;
        const clipMs = Math.max(0, duration) * 1000;
        if (elapsedMs < 0 || (clipMs > 0 && elapsedMs >= clipMs)) {
          player.pause();
          return;
        }
        const expectedSourceTime = Math.max(0, startTime) + elapsedMs / 1000;
        if (!status.playing || Math.abs(status.currentTime - expectedSourceTime) > 0.75) {
          player.seekTo(expectedSourceTime);
        }
        if (!status.playing) player.play();
        return;
      }

      // Photo stories have no video clock: loop only the selected source clip.
      const clipEnd = Math.max(0, startTime) + Math.max(0, duration);
      if (!status.playing || status.currentTime < startTime - 0.75) {
        player.seekTo(Math.max(0, startTime));
        player.play();
      } else if (duration > 0 && status.currentTime >= clipEnd) {
        player.seekTo(Math.max(0, startTime));
      }
    } catch {
      // The audio player can be released while the story editor closes.
    }
  }, [player, playing, focused, volume, startTime, duration, timelineStart, videoTimeMs, hasVideoClock, status.playing, status.currentTime]);

  return null;
}

export function StoryMusicPicker({ selected, onSelect, onRemove }: {
  selected?: string;
  onSelect: (track: Soundtrack) => void;
  onRemove: () => void;
}) {
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<AudiusTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<string>();
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setTracks([]);
    setError('');
    const timer = setTimeout(async () => {
      try {
        if (!isApiConfigured) throw new Error('No music catalogue');
        const result = query.trim() ? await searchAudiusTracks(query) : await getTrendingAudiusTracks();
        if (alive) setTracks(result.filter((track) => track.id));
      } catch {
        if (alive) setError('Music is unavailable right now.');
      } finally {
        if (alive) setLoading(false);
      }
    }, query ? 300 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [query]);

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
      <Text style={{ color: STORY.text, fontSize: 18, fontWeight: '700' }}>Music</Text>
      <TextInput accessibilityLabel="Search music" placeholder="Search music" placeholderTextColor={STORY.muted}
        value={query} onChangeText={setQuery} style={{ minHeight: 48, backgroundColor: STORY.input, color: STORY.text, paddingHorizontal: 12, borderRadius: 12 }} />
      {loading ? <ActivityIndicator color={STORY.text} /> : null}
      {error || (!loading && !tracks.length) ? <Text style={{ color: STORY.text }}>{error || 'No tracks found'}</Text> : null}
      {tracks.map((track) => {
        const playing = preview === track.id && status.playing;
        return (
          <View key={track.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${playing ? 'Pause' : 'Preview'} ${track.name}`}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              onPress={() => {
                if (playing) { player.pause(); return; }
                if (preview !== track.id) player.replace(getAudiusStreamUrl(track.id));
                setPreview(track.id);
                player.play();
              }}>
              <Ionicons name={playing ? 'pause' : 'play'} color={STORY.text} size={22} />
            </Pressable>
            <Pressable style={{ flex: 1, minHeight: 48, justifyContent: 'center' }} accessibilityRole="button"
              accessibilityLabel={`Use ${track.name}`}
              onPress={() => { player.pause(); onSelect({ id: track.id, title: track.name, artist: track.artist }); }}>
              <Text style={{ color: STORY.text, fontWeight: '700' }} numberOfLines={1}>{track.name}{selected === track.id ? ' ✓' : ''}</Text>
              <Text style={{ color: STORY.muted }} numberOfLines={1}>{track.artist}</Text>
            </Pressable>
          </View>
        );
      })}
      {selected ? <Pressable accessibilityRole="button" onPress={onRemove} style={{ minHeight: 48, justifyContent: 'center' }}>
        <Text style={{ color: STORY.text }}>Remove music</Text>
      </Pressable> : null}
    </ScrollView>
  );
}

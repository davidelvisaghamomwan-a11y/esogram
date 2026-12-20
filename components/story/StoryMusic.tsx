import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { isApiConfigured } from '@/lib/config';
import { STORY } from '@/lib/storyTheme';

type Soundtrack = { id: string; title: string; artist: string; startTime: number; duration: number };

export function StorySoundtrack({ trackId, playing, volume = 1, startTime = 0 }: { trackId: string; playing: boolean; volume?: number; startTime?: number }) {
  const focused = useIsFocused();
  const player = useAudioPlayer(isApiConfigured ? getAudiusStreamUrl(trackId) : null);
  const { isLoaded } = useAudioPlayerStatus(player);
  useEffect(() => {
    if (isLoaded && startTime > 0) void player.seekTo(startTime).catch(() => {});
  }, [isLoaded, player, startTime]);
  useEffect(() => {
    try {
      player.loop = true;
      // The editor's Music slider sets this 0 to 1; 1 is the track's own level.
      player.volume = Math.max(0, Math.min(1, volume));
      if (playing && focused && isApiConfigured) player.play();
      else player.pause();
    } catch {
      // The audio player can be released while the story editor closes.
    }
  }, [player, playing, focused, volume]);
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
  const [selectedTrack, setSelectedTrack] = useState<AudiusTrack | null>(null);
  const [startTime, setStartTime] = useState('0');
  const [clipDuration, setClipDuration] = useState('15');

  const emitSelection = (track: AudiusTrack, start: string, duration: string) => {
    const startSeconds = Math.max(0, Math.min(Number(start) || 0, Math.max(0, track.duration - 1)));
    const durationSeconds = Math.max(1, Math.min(Number(duration) || 15, Math.max(1, track.duration - startSeconds)));
    onSelect({ id: track.id, title: track.name, artist: track.artist, startTime: startSeconds, duration: durationSeconds });
  };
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
              onPress={() => {
                player.pause();
                setSelectedTrack(track);
                setStartTime('0');
                setClipDuration(String(Math.max(1, Math.min(15, Math.floor(track.duration || 15)))));
                emitSelection(track, '0', String(Math.max(1, Math.min(15, Math.floor(track.duration || 15)))));
              }}>
              <Text style={{ color: STORY.text, fontWeight: '700' }} numberOfLines={1}>{track.name}{selected === track.id ? ' ✓' : ''}</Text>
              <Text style={{ color: STORY.muted }} numberOfLines={1}>{track.artist}</Text>
            </Pressable>
          </View>
        );
      })}
      {selectedTrack ? (
        <View style={{ gap: 8, paddingVertical: 10 }}>
          <Text style={{ color: STORY.text, fontWeight: '700' }}>Trim soundtrack</Text>
          <Text style={{ color: STORY.muted }}>Start at (seconds)</Text>
          <TextInput
            accessibilityLabel="Story music start time in seconds"
            keyboardType="number-pad"
            value={startTime}
            onChangeText={(value) => { setStartTime(value); emitSelection(selectedTrack, value, clipDuration); }}
            style={{ minHeight: 44, backgroundColor: STORY.input, color: STORY.text, paddingHorizontal: 12, borderRadius: 10 }}
          />
          <Text style={{ color: STORY.muted }}>Clip length (seconds)</Text>
          <TextInput
            accessibilityLabel="Story music clip duration in seconds"
            keyboardType="number-pad"
            value={clipDuration}
            onChangeText={(value) => { setClipDuration(value); emitSelection(selectedTrack, startTime, value); }}
            style={{ minHeight: 44, backgroundColor: STORY.input, color: STORY.text, paddingHorizontal: 12, borderRadius: 10 }}
          />
          <Text style={{ color: STORY.muted, fontSize: 12 }}>Available: {Math.max(1, Math.floor(selectedTrack.duration - (Number(startTime) || 0)))} seconds</Text>
        </View>
      ) : null}
      {selected ? <Pressable accessibilityRole="button" onPress={() => { setSelectedTrack(null); onRemove(); }} style={{ minHeight: 48, justifyContent: 'center' }}>
        <Text style={{ color: STORY.text }}>Remove music</Text>
      </Pressable> : null}
    </ScrollView>
  );
}

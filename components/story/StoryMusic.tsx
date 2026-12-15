import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { isApiConfigured } from '@/lib/config';
import { STORY } from '@/lib/storyTheme';

type Soundtrack = { id: string; title: string; artist: string };

export function StorySoundtrack({ trackId, playing, volume = 1 }: { trackId: string; playing: boolean; volume?: number }) {
  const focused = useIsFocused();
  const player = useAudioPlayer(isApiConfigured ? getAudiusStreamUrl(trackId) : null);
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

import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StoryThumbnail } from '@/components/story/StoryMedia';
import { Empty, PrimaryButton, ScreenHeader } from '@/components/profile/ui';
import { useHighlightData } from '@/hooks/useHighlightData';
import { fetchStoryArchive } from '@/lib/highlightApi';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';

export default function CreateHighlightScreen() {
  const { username, storyId } = useLocalSearchParams<{ username: string; storyId?: string }>();
  const me = useProfileStore((state) => state.me);
  const theme = useTheme();
  const { gutter } = useLayout();
  const owner = Boolean(me && username === me);
  const load = useCallback(() => fetchStoryArchive(true), []);
  const { data: stories = [], loading, error, reload } = useHighlightData(owner ? 'highlight-picker' : null, load);
  const [selected, setSelected] = useState<string[]>(storyId ? [storyId] : []);
  const [title, setTitle] = useState('');
  const ids = selected.filter((id) => stories.some((story) => story.id === id));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <ScreenHeader title="New highlight" />
      {!owner ? <Empty text="You can only create highlights on your own profile." /> : <FlatList
        data={stories} numColumns={3} keyExtractor={(item) => item.id}
        columnWrapperStyle={{ gap: 8 }} contentContainerStyle={{ padding: gutter, gap: 8 }}
        ListHeaderComponent={<View style={{ gap: 12, paddingBottom: 12 }}>
          <TextInput value={title} onChangeText={setTitle} placeholder="Highlight name" accessibilityLabel="Highlight name"
            placeholderTextColor={theme.textMuted} maxLength={60}
            style={{ minHeight: 48, paddingHorizontal: 12, color: theme.text, borderWidth: 1, borderColor: theme.border, borderRadius: 8 }} />
          <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700' }}>Select stories</Text>
          <Text style={{ color: theme.textMuted }}>{ids.length} selected · Their original audience still applies.</Text>
          <PrimaryButton label="Next" disabled={!ids.length || !title.trim()}
            onPress={() => go(`/profile/${encodeURIComponent(username)}/highlight/cover?title=${encodeURIComponent(title.trim())}&ids=${encodeURIComponent(JSON.stringify(ids))}`)} />
          {loading ? <ActivityIndicator /> : error ? <PrimaryButton label="Retry loading stories" onPress={reload} /> : null}
        </View>}
        ListEmptyComponent={!loading && !error ? <Empty text="No stories are available yet." /> : null}
        renderItem={({ item: story }) => {
          const active = ids.includes(story.id);
          const thumbnail = story.thumbnail_url ?? (story.media_type === 'IMAGE' ? story.media_url : null);
          return <Pressable accessibilityRole="button" accessibilityLabel={`Select story from ${new Date(story.created_at).toLocaleString()}`}
            accessibilityState={{ selected: active }}
            onPress={() => setSelected((previous) => active ? previous.filter((id) => id !== story.id) : previous.length < 50 ? [...previous, story.id] : previous)}
            style={{ flex: 1, aspectRatio: 1, overflow: 'hidden', borderRadius: 8, borderWidth: 2,
              borderColor: active ? theme.accent : theme.border, justifyContent: 'center' }}>
            {thumbnail ? <StoryThumbnail uri={thumbnail} style={{ width: '100%', height: '100%' }} /> :
              <Text numberOfLines={4} style={{ color: theme.text, textAlign: 'center' }}>{story.caption || 'Video story'}</Text>}
            {active && <Text style={{ position: 'absolute', right: 4, top: 4, color: theme.onAccent, backgroundColor: theme.accent }}>✓</Text>}
          </Pressable>;
        }} />}
    </SafeAreaView>
  );
}

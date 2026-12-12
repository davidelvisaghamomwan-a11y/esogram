import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StoryThumbnail } from '@/components/story/StoryMedia';
import { Empty, Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { useHighlightData } from '@/hooks/useHighlightData';
import { createHighlight, fetchStoryArchive } from '@/lib/highlightApi';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { goBack } from '@/utils/navigation';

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
  const [saving, setSaving] = useState(false);
  const { notice, show } = useNotice();
  const ids = selected.filter((id) => stories.some((story) => story.id === id));

  const save = async () => {
    if (!owner || saving || !title.trim() || !ids.length) return;
    setSaving(true);
    try {
      await createHighlight(title.trim(), ids);
      goBack(`/profile/${username}`);
    } catch {
      show('Could not save highlight. Try again.');
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
      <ScreenHeader title="New highlight" />
      {!owner ? <Empty text="You can only create highlights on your own profile." /> : (
        <ScrollView contentContainerStyle={{ padding: gutter, gap: 16 }}>
          <Text style={{ color: theme.text }}>Choose active or archived stories. Their original audience still applies.</Text>
          {loading ? <ActivityIndicator /> : error ? (
            <PrimaryButton label="Retry loading stories" onPress={reload} />
          ) : !stories.length ? <Empty text="No stories are available yet." /> : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {stories.map((story) => {
                const active = ids.includes(story.id);
                const thumbnail = story.thumbnail_url ?? (story.media_type === 'IMAGE' ? story.media_url : null);
                return (
                  <Pressable key={story.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Select story from ${new Date(story.created_at).toLocaleString()}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setSelected((previous) => active ? previous.filter((id) => id !== story.id) :
                      previous.length < 50 ? [...previous, story.id] : previous)}
                    style={{ width: '30%', aspectRatio: 9 / 16, overflow: 'hidden', borderRadius: 8,
                      borderWidth: 2, borderColor: active ? theme.accent : theme.border,
                      justifyContent: 'center', backgroundColor: theme.background }}>
                    {thumbnail ? <StoryThumbnail uri={thumbnail} style={{ width: '100%', height: '100%' }} /> :
                      <Text numberOfLines={4} style={{ color: theme.text, textAlign: 'center' }}>{story.caption || 'Video story'}</Text>}
                    {active && <Text style={{ position: 'absolute', right: 4, top: 4, color: theme.onAccent,
                      backgroundColor: theme.accent }}>✓</Text>}
                  </Pressable>
                );
              })}
            </View>
          )}
          <TextInput value={title} onChangeText={setTitle} placeholder="Highlight name" accessibilityLabel="Highlight name"
            placeholderTextColor={theme.textMuted} maxLength={60}
            style={{ minHeight: 48, paddingHorizontal: 12, color: theme.text, borderWidth: 1, borderColor: theme.border, borderRadius: 8 }} />
          <PrimaryButton label={saving ? 'Saving…' : `Add to profile (${ids.length})`}
            disabled={saving || !ids.length || !title.trim()} onPress={() => void save()} />
        </ScrollView>
      )}
      <Notice message={notice} />
    </SafeAreaView>
  );
}

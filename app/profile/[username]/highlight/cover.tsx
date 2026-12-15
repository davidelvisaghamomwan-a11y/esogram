import { useLocalSearchParams, router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Empty, Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { StoryThumbnail } from '@/components/story/StoryMedia';
import { useHighlightData } from '@/hooks/useHighlightData';
import { createHighlight, fetchStoryArchive } from '@/lib/highlightApi';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { fonts2026 } from '@/src/theme/fonts2026';

export default function EditCoverScreen() {
  const { username, title = '', ids = '' } = useLocalSearchParams<{ username: string; title?: string; ids?: string }>();
  const me = useProfileStore((state) => state.me);
  const theme = useTheme();
  const load = useCallback(() => fetchStoryArchive(true), []);
  const { data: stories = [], loading, error, reload } = useHighlightData(me && me === username ? 'highlight-cover' : null, load);
  const [coverId, setCoverId] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { notice, show } = useNotice();
  let selectedIds: string[] = [];
  try { const parsed: unknown = JSON.parse(ids); if (Array.isArray(parsed)) selectedIds = parsed.filter((id): id is string => typeof id === 'string'); } catch { /* Invalid drafts cannot be saved. */ }
  const selected = stories.filter((story) => selectedIds.includes(story.id));
  const cover = selected.find((story) => story.id === coverId) ?? selected[0];
  const thumbnail = cover?.thumbnail_url ?? (cover?.media_type === 'IMAGE' ? cover.media_url : null);
  const save = async () => {
    if (saving || !title.trim() || !selected.length || selected.length !== selectedIds.length) return;
    setSaving(true);
    try {
      await createHighlight(title.trim(), selectedIds, cover?.id);
      if (router.canDismiss()) router.dismissAll();
      router.replace(`/profile/${encodeURIComponent(username)}` as never);
    } catch { show('Could not save highlight. Try again.'); setSaving(false); }
  };
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top']}>
    <ScreenHeader title="Edit cover" />
    <View style={{ flex: 1, padding: 20, gap: 18 }}>
      {loading ? <ActivityIndicator /> : error ? <PrimaryButton label="Retry loading stories" onPress={reload} /> : !cover ? <Empty text="No selected stories are available." /> : <>
        <View style={{ alignSelf: 'center', width: 180, height: 180, borderRadius: 90, overflow: 'hidden', borderWidth: 2, borderColor: theme.border, justifyContent: 'center' }}>
          {thumbnail ? <StoryThumbnail uri={thumbnail} style={{ width: '100%', height: '100%' }} /> : <Text style={{ color: theme.text, textAlign: 'center' }}>{cover.caption || 'Story'}</Text>}
        </View>
        <Text style={{ color: theme.text, fontFamily: fonts2026.sansBold, fontSize: 18 }}>Highlight covers</Text>
        <FlatList horizontal data={selected} keyExtractor={(item) => item.id} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}
          renderItem={({ item }) => {
            const uri = item.thumbnail_url ?? (item.media_type === 'IMAGE' ? item.media_url : null);
            return <Pressable onPress={() => setCoverId(item.id)} accessibilityRole="button" accessibilityLabel="Choose cover" accessibilityState={{ selected: item.id === cover.id }}
              style={{ width: 86, height: 110, borderWidth: 2, borderColor: item.id === cover.id ? theme.accent : theme.border, borderRadius: 8, overflow: 'hidden', justifyContent: 'center' }}>
              {uri ? <StoryThumbnail uri={uri} style={{ width: '100%', height: '100%' }} /> : <Text style={{ color: theme.text }}>{item.caption || 'Story'}</Text>}
            </Pressable>;
          }} />
        <PrimaryButton label={saving ? 'Saving…' : 'Done'} disabled={saving || selected.length !== selectedIds.length} onPress={() => void save()} />
      </>}
    </View>
    <Notice message={notice} />
  </SafeAreaView>;
}

import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, ActivityIndicator, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StoryThumbnail } from '@/components/story/StoryMedia';
import { fetchStoryArchive } from '@/lib/highlightApi';
import { useHighlightData } from '@/hooks/useHighlightData';
import { useTheme } from '@/lib/theme';
import { storyFromRow } from '@/store/storyStore';
import { useProfileStore } from '@/store/profileStore';
import { go, goBack } from '@/utils/navigation';
import { fonts2026 } from '@/src/theme/fonts2026';

function dateKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export default function StoryArchiveScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const username = typeof raw === 'string' && raw ? raw : me;
  const isMine = username === me;
  const load = useCallback(() => fetchStoryArchive(), []);
  const { data, loading, error, reload } = useHighlightData(isMine && me ? 'story-archive' : null, load);
  const stories = useMemo(() => data?.map(storyFromRow) ?? [], [data]);
  const [tab, setTab] = useState<'stories' | 'calendar'>('stories');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState(() => new Date());
  const onDay = (date: Date) => stories.filter((story) => dateKey(new Date(story.createdAt)) === dateKey(date));
  const dayStories = onDay(selected);
  const days = Array.from({ length: month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, index) => index - month.getDay() + 1);
  const open = (id: string) => go(`/profile/${encodeURIComponent(username)}/highlight/archive?storyId=${encodeURIComponent(id)}`);
  const header = <View style={{ padding: 16, gap: 14 }}>
    <Text style={{ color: theme.text, fontFamily: fonts2026.body, fontSize: 15, textAlign: 'center' }}>🔒 Only you can see · Private</Text>
    <Text style={{ color: theme.textMuted, fontFamily: fonts2026.body, textAlign: 'center' }}>Your stories are saved here and only visible to you.</Text>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(['stories', 'calendar'] as const).map((value) => <Pressable key={value} onPress={() => setTab(value)} accessibilityRole="tab" accessibilityState={{ selected: tab === value }}
        style={{ flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, backgroundColor: tab === value ? theme.accent : theme.surface }}>
        <Text style={{ color: tab === value ? theme.onAccent : theme.text, fontWeight: '700' }}>{value === 'stories' ? 'Stories' : 'Calendar'}</Text>
      </Pressable>)}
    </View>
    {tab === 'calendar' && <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable accessibilityLabel="Previous month" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Ionicons name="chevron-back" size={26} color={theme.text} /></Pressable>
        <Text style={{ color: theme.text, fontFamily: fonts2026.sansBold, fontSize: 20 }}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
        <Pressable accessibilityLabel="Next month" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Ionicons name="chevron-forward" size={26} color={theme.text} /></Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => <Text key={day} style={{ width: '14.2857%', textAlign: 'center', color: theme.textMuted }}>{day}</Text>)}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {days.map((day, index) => {
          if (day < 1) return <View key={`blank-${index}`} style={{ width: '14.2857%', aspectRatio: 1 }} />;
          const date = new Date(month.getFullYear(), month.getMonth(), day);
          const items = onDay(date);
          const first = items[0];
          return <Pressable key={day} accessibilityRole="button" accessibilityLabel={`${date.toLocaleDateString()}, ${items.length} stories`} onPress={() => setSelected(date)}
            style={{ width: '14.2857%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderWidth: dateKey(date) === dateKey(selected) ? 2 : 0, borderColor: theme.accent }}>
            {first && first.kind !== 'text' ? <StoryThumbnail uri={first.image} style={{ width: '75%', height: '75%', borderRadius: 100 }} /> : <Text style={{ color: theme.text }}>{day}</Text>}
            {items.length > 1 && <Text style={{ position: 'absolute', right: 1, top: 0, color: theme.onAccent, backgroundColor: theme.accent, borderRadius: 8, paddingHorizontal: 3 }}>{items.length}</Text>}
          </Pressable>;
        })}
      </View>
      <Text style={{ color: theme.text, fontFamily: fonts2026.sansBold, fontSize: 18 }}>{selected.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · {dayStories.length} {dayStories.length === 1 ? 'story' : 'stories'}</Text>
      <FlatList horizontal data={dayStories} keyExtractor={(story) => story.id} contentContainerStyle={{ gap: 8 }}
        renderItem={({ item }) => <Pressable onPress={() => open(item.id)} accessibilityLabel="Open archived story" style={{ width: 112, height: 112, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surface, justifyContent: 'center' }}>
          {item.kind === 'text' ? <Text numberOfLines={4} style={{ color: theme.text, textAlign: 'center' }}>{item.text}</Text> : <StoryThumbnail uri={item.image} style={{ width: '100%', height: '100%' }} />}
        </Pressable>} />
    </>}
  </View>;
  return <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: theme.background }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 }}>
      <Pressable onPress={() => goBack(`/profile/${username}/archive`)} accessibilityLabel="Back"><Ionicons name="chevron-back" size={26} color={theme.text} /></Pressable>
      <Text style={{ color: theme.text, fontFamily: fonts2026.sansBold, fontSize: 24 }}>Archive</Text>
      <Pressable onPress={() => go('/story/settings')} accessibilityLabel="Story settings"><Ionicons name="ellipsis-horizontal" size={24} color={theme.text} /></Pressable>
    </View>
    {loading ? <ActivityIndicator /> : error ? <Pressable onPress={reload}><Text style={{ color: theme.accent, padding: 20 }}>Retry loading archive</Text></Pressable> :
      <FlatList key={tab} data={tab === 'stories' ? stories : []} numColumns={tab === 'stories' ? 3 : 1} keyExtractor={(item) => item.id}
        ListHeaderComponent={header} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={tab === 'stories' ? <Text style={{ color: theme.textMuted, textAlign: 'center', padding: 32 }}>{isMine ? 'No archived stories yet.' : 'Only the owner can see this archive.'}</Text> : null}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel="Open archived story" onPress={() => open(item.id)}
          style={{ width: (width - 4) / 3, aspectRatio: 1, margin: 0.5, overflow: 'hidden', backgroundColor: theme.surface, justifyContent: 'center' }}>
          {item.kind === 'text' ? <Text numberOfLines={4} style={{ color: theme.text, textAlign: 'center' }}>{item.text}</Text> : <StoryThumbnail uri={item.image} style={{ width: '100%', height: '100%' }} />}
        </Pressable>} />}
  </View>;
}

import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StoryArchiveTile } from '@/components/story/StoryArchiveTile';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { fetchStoryArchive, deleteArchivedStory, deleteAllArchivedStories } from '@/lib/highlightApi';
import { useHighlightData } from '@/hooks/useHighlightData';
import { useTheme } from '@/lib/theme';
import { storyFromRow } from '@/store/storyStore';
import { useProfileStore } from '@/store/profileStore';
import { go, goBack } from '@/utils/navigation';
import { fonts2026 } from '@/src/theme/fonts2026';

function dateKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function vibrateOnLongPress() {
  try {
    if (Platform.OS === 'web') {
      const nav = globalThis.navigator as { vibrate?: (ms: number) => boolean } | undefined;
      nav?.vibrate?.(35);
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  } catch {
    // Haptics are optional on devices without a vibrator.
  }
}

type ConfirmState = { ids: string[]; count: number; all: boolean } | null;

function ConfirmDeleteDialog({
  state,
  busy,
  onCancel,
  onConfirm,
}: {
  state: ConfirmState;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const theme = useTheme();
  const visible = state !== null;
  const title = state?.all
    ? `Delete ${state.count} ${state.count === 1 ? 'story' : 'stories'} permanently?`
    : 'Permanently delete?';
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View style={{ width: '100%', maxWidth: 360, borderRadius: 16, padding: 20, gap: 12, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border }}>
          <Text style={{ color: theme.text, fontFamily: fonts2026.sansBold, fontSize: 19 }}>{title}</Text>
          <Text style={{ color: theme.textMuted, fontFamily: fonts2026.body, fontSize: 14, lineHeight: 20 }}>
            {state?.all
              ? 'This cannot be undone. Every archived story and its files will be removed.'
              : 'This cannot be undone.'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <Pressable
              onPress={onCancel}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              style={{ flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface }}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Permanently delete"
              style={{ flex: 1.4, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.danger, opacity: busy ? 0.6 : 1 }}>
              <Text style={{ color: theme.onAccent, fontWeight: '700' }}>Permanently delete</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function StoryArchiveScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const username = typeof raw === 'string' && raw ? raw : me;
  // The server still requires the owner token. Keeping the route usable while
  // the local session restores avoids a false "private" flash on deep links.
  const isMine = username === me || (!me && Boolean(username));
  const load = useCallback(() => fetchStoryArchive(), []);
  const { data, loading, error, reload } = useHighlightData(isMine && username ? 'story-archive' : null, load);
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [deleting, setDeleting] = useState(false);
  const { notice, show } = useNotice();
  const ignorePressUntil = useRef(0);
  const stories = useMemo(
    () => (data?.map(storyFromRow) ?? []).filter((story) => !removedIds.has(story.id)),
    [data, removedIds]
  );
  const [tab, setTab] = useState<'stories' | 'calendar'>('stories');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState(() => new Date());
  const onDay = (date: Date) => stories.filter((story) => dateKey(new Date(story.createdAt)) === dateKey(date));
  const dayStories = onDay(selected);
  const days = Array.from({ length: month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, index) => index - month.getDay() + 1);
  const open = (id: string) => go(`/profile/${encodeURIComponent(username)}/highlight/archive?storyId=${encodeURIComponent(id)}`);
  const selecting = selectedIds.size > 0;

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startSelection = (id: string) => {
    ignorePressUntil.current = Date.now() + 650;
    vibrateOnLongPress();
    setSelectedIds((current) => new Set(current).add(id));
  };

  const onTilePress = (id: string) => {
    if (Date.now() < ignorePressUntil.current) return;
    if (selecting) toggleSelected(id);
    else open(id);
  };

  const askDeleteSelected = () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    setConfirm({ ids, count: ids.length, all: false });
  };

  const askDeleteAll = () => {
    if (!stories.length) return;
    setConfirm({ ids: stories.map((story) => story.id), count: stories.length, all: true });
  };

  const runDelete = async () => {
    if (!confirm || deleting) return;
    const target = confirm;
    setConfirm(null);
    setDeleting(true);
    setSelectedIds(new Set());
    setRemovedIds((current) => new Set([...current, ...target.ids]));
    try {
      if (target.all) {
        await deleteAllArchivedStories();
      } else {
        for (const id of target.ids) await deleteArchivedStory(id);
      }
      show(target.count > 1 ? `${target.count} stories permanently deleted` : 'Story permanently deleted');
    } catch {
      setRemovedIds((current) => {
        const next = new Set(current);
        for (const id of target.ids) next.delete(id);
        return next;
      });
      show('Delete failed. Try again');
    } finally {
      setDeleting(false);
    }
  };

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
            style={{ width: '14.2857%', aspectRatio: 1, padding: 2 }}>
            {first ? (
              <View style={{ flex: 1, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surface, borderWidth: dateKey(date) === dateKey(selected) ? 2 : 0, borderColor: theme.accent }}>
                <StoryArchiveTile story={first} compact />
                <View pointerEvents="none" style={{ position: 'absolute', left: 2, bottom: 2, minWidth: 16, alignItems: 'center', paddingHorizontal: 3, paddingVertical: 1, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.62)' }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '700' }}>{day}</Text>
                </View>
                {items.length > 1 && <View pointerEvents="none" style={{ position: 'absolute', right: 2, top: 2, borderRadius: 8, paddingHorizontal: 4, backgroundColor: theme.accent }}><Text style={{ color: theme.onAccent, fontSize: 9, fontWeight: '700' }}>{items.length}</Text></View>}
              </View>
            ) : (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: dateKey(date) === dateKey(selected) ? 2 : 0, borderColor: theme.accent }}>
                <Text style={{ color: theme.text }}>{day}</Text>
              </View>
            )}
          </Pressable>;
        })}
      </View>
      <Text style={{ color: theme.text, fontFamily: fonts2026.sansBold, fontSize: 18 }}>{selected.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · {dayStories.length} {dayStories.length === 1 ? 'story' : 'stories'}</Text>
      <FlatList horizontal data={dayStories} keyExtractor={(story) => story.id} contentContainerStyle={{ gap: 8 }}
        ListEmptyComponent={<Text style={{ color: theme.textMuted }}>No stories on this day.</Text>}
        renderItem={({ item }) => <Pressable
          onPress={() => onTilePress(item.id)}
          onLongPress={() => startSelection(item.id)}
          delayLongPress={2000}
          accessibilityRole="button"
          accessibilityLabel="Open archived story"
          style={{ width: 112, height: 112, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.surface }}>
          <StoryArchiveTile story={item} />
          {selectedIds.has(item.id) ? <View style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={15} color={theme.onAccent} /></View> : null}
        </Pressable>} />
    </>}
  </View>;

  return <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: theme.background }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 }}>
      <Pressable onPress={() => { if (selecting) setSelectedIds(new Set()); else goBack(`/profile/${username}/archive`); }} accessibilityLabel={selecting ? 'Cancel selection' : 'Back'}>
        <Ionicons name={selecting ? 'close' : 'chevron-back'} size={26} color={theme.text} />
      </Pressable>
      <Text style={{ color: theme.text, fontFamily: fonts2026.sansBold, fontSize: selecting ? 20 : 24 }} accessibilityLiveRegion="polite">
        {selecting ? `${selectedIds.size} selected` : 'Archive'}
      </Text>
      {selecting ? (
        <Pressable onPress={askDeleteSelected} accessibilityRole="button" accessibilityLabel="Delete selected" style={{ padding: 4 }}>
          <Ionicons name="trash-outline" size={24} color={theme.danger} />
        </Pressable>
      ) : (
        <Pressable onPress={() => setMenuOpen(true)} accessibilityRole="button" accessibilityLabel="Archive options" style={{ padding: 4 }}>
          <Ionicons name="ellipsis-horizontal" size={24} color={theme.text} />
        </Pressable>
      )}
    </View>
    {loading ? <ActivityIndicator /> : error ? <Pressable onPress={reload}><Text style={{ color: theme.accent, padding: 20 }}>Retry loading archive</Text></Pressable> :
      <FlatList key={tab} data={tab === 'stories' ? stories : []} numColumns={tab === 'stories' ? 3 : 1} keyExtractor={(item) => item.id}
        ListHeaderComponent={header} contentContainerStyle={{ paddingBottom: insets.bottom + (selecting ? 112 : 24) }}
        ListEmptyComponent={tab === 'stories' ? <Text style={{ color: theme.textMuted, textAlign: 'center', padding: 32 }}>{isMine ? 'No archived stories yet.' : 'Only the owner can see this archive.'}</Text> : null}
        renderItem={({ item }) => {
          const isSelected = selectedIds.has(item.id);
          return <Pressable
            accessibilityRole="button"
            accessibilityLabel={isSelected ? 'Selected archived story' : 'Open archived story'}
            accessibilityState={{ selected: isSelected }}
            onPress={() => onTilePress(item.id)}
            onLongPress={() => startSelection(item.id)}
            delayLongPress={2000}
            style={{ width: (width - 4) / 3, aspectRatio: 1, margin: 0.5, overflow: 'hidden', backgroundColor: theme.surface, justifyContent: 'center', transform: [{ scale: isSelected ? 0.94 : 1 }] }}>
            <StoryArchiveTile story={item} />
            {isSelected ? (
              <>
                <View pointerEvents="none" style={{ ...StyleSheetAbsoluteFill, backgroundColor: 'rgba(0,0,0,0.22)' }} />
                <View pointerEvents="none" style={{ position: 'absolute', top: 7, right: 7, width: 26, height: 26, borderRadius: 13, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: theme.background }}>
                  <Ionicons name="checkmark" size={17} color={theme.onAccent} />
                </View>
              </>
            ) : null}
          </Pressable>;
        }} />}

    {selecting ? (
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: theme.background, borderTopWidth: 1, borderTopColor: theme.border }}>
        <Pressable onPress={() => setSelectedIds(new Set())} accessibilityRole="button" accessibilityLabel="Cancel"
          style={{ flex: 1, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface }}>
          <Text style={{ color: theme.text, fontWeight: '700' }}>Cancel</Text>
        </Pressable>
        <Pressable onPress={askDeleteSelected} disabled={deleting} accessibilityRole="button" accessibilityLabel="Permanently delete selected stories"
          style={{ flex: 1.7, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.danger }}>
          <Text style={{ color: theme.onAccent, fontWeight: '700' }}>Permanently delete</Text>
        </Pressable>
      </View>
    ) : null}

    <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Archive options">
      <ListRow title="Story settings" icon="settings-outline" onPress={() => { setMenuOpen(false); go('/story/settings'); }} />
      <ListRow title="Delete all archive" icon="trash-outline" destructive onPress={() => { setMenuOpen(false); askDeleteAll(); }} />
    </Sheet>

    <ConfirmDeleteDialog state={confirm} busy={deleting} onCancel={() => setConfirm(null)} onConfirm={() => { void runDelete(); }} />
    <Notice message={notice} />
  </View>;
}

const StyleSheetAbsoluteFill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 };

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SchedulePicker } from '@/components/SchedulePicker';
import { useProjects } from '@/src/screens/TikTokStyleEditor/DraftPill';
import { loadSharedEditorDraft, type Project } from '@/src/screens/TikTokStyleEditor/editorDraft';
import { resumeSharedEditorDraft } from '@/src/navigation/createFlow';
import { formatScheduledDate, pad2 } from '@/lib/scheduleFormat';
import {
  cancelScheduledPost,
  fetchScheduledPosts,
  rescheduleScheduledPost,
  type ScheduledPost,
} from '@/lib/scheduledApi';
import { useTheme } from '@/lib/theme';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function ContentCalendarScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { projects, failed: draftsFailed, retry: retryDrafts } = useProjects();
  const [items, setItems] = useState<ScheduledPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });
  const [reschedule, setReschedule] = useState<{ id: string; value: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openingDraft, setOpeningDraft] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setItems(await fetchScheduledPosts());
    } catch {
      setError('Scheduled posts could not load.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byDay = useMemo(() => {
    const map = new Map<string, ScheduledPost[]>();
    for (const item of items) {
      const date = new Date(item.scheduled_at);
      if (!Number.isFinite(date.getTime())) continue;
      const key = dayKey(date);
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [items]);

  const days = useMemo(() => {
    const firstWeekday = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: firstWeekday }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) => new Date(cursor.getFullYear(), cursor.getMonth(), index + 1)),
    ];
  }, [cursor]);

  const selectedItems = byDay.get(dayKey(selectedDay)) ?? [];
  const monthLabel = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const today = new Date();
  const isThisMonth = cursor.getFullYear() === today.getFullYear() && cursor.getMonth() === today.getMonth();

  const cancel = (item: ScheduledPost) => {
    Alert.alert('Cancel scheduled post?', 'The post will not publish. Its media is removed from the queue.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel post',
        style: 'destructive',
        onPress: () => {
          setBusyId(item.id);
          void cancelScheduledPost(item.id)
            .then(() => setItems((current) => current.filter((entry) => entry.id !== item.id)))
            .catch(() => Alert.alert('Could not cancel', 'Try again.'))
            .finally(() => setBusyId(null));
        },
      },
    ]);
  };

  const saveReschedule = () => {
    if (!reschedule) return;
    setBusyId(reschedule.id);
    void rescheduleScheduledPost(reschedule.id, reschedule.value)
      .then(() => {
        setItems((current) =>
          current
            .map((entry) => (entry.id === reschedule.id ? { ...entry, scheduled_at: reschedule.value } : entry))
            .sort((left, right) => new Date(left.scheduled_at).getTime() - new Date(right.scheduled_at).getTime())
        );
        setReschedule(null);
      })
      .catch(() => Alert.alert('Could not reschedule', 'Choose a time from now up to 75 days ahead.'))
      .finally(() => setBusyId(null));
  };

  const openDraft = async (project: Project) => {
    if (openingDraft) return;
    setOpeningDraft(project.draftId);
    try {
      const draft = await loadSharedEditorDraft(project);
      resumeSharedEditorDraft({ ...draft, draftId: project.draftId });
    } catch {
      Alert.alert('Could not open draft', 'The draft media is missing. Delete the draft or restore its file.');
    } finally {
      setOpeningDraft(null);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          style={styles.icon}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile' as never))}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Content calendar</Text>
        <Pressable
          style={styles.icon}
          onPress={() => {
            const now = new Date();
            setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
            setSelectedDay(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
          }}
          accessibilityRole="button"
          accessibilityLabel="Jump to today">
          <Ionicons name="today-outline" size={23} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 28 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        showsVerticalScrollIndicator={false}>
        <View style={[styles.calendarCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.monthRow}>
            <Pressable
              style={styles.monthButton}
              onPress={() => setCursor((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
              accessibilityRole="button"
              accessibilityLabel="Previous month">
              <Ionicons name="chevron-back" size={20} color={theme.text} />
            </Pressable>
            <Text style={[styles.monthLabel, { color: theme.text }]}>{monthLabel}</Text>
            <Pressable
              style={styles.monthButton}
              onPress={() => setCursor((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
              accessibilityRole="button"
              accessibilityLabel="Next month">
              <Ionicons name="chevron-forward" size={20} color={theme.text} />
            </Pressable>
          </View>
          <View style={styles.weekRow}>
            {WEEKDAYS.map((day, index) => (
              <Text key={`${day}-${index}`} style={[styles.weekday, { color: theme.textMuted }]}>
                {day}
              </Text>
            ))}
          </View>
          <View style={styles.grid}>
            {days.map((day, index) => {
              if (!day) return <View key={`empty-${index}`} style={styles.dayCell} />;
              const key = dayKey(day);
              const count = byDay.get(key)?.length ?? 0;
              const selected = key === dayKey(selectedDay);
              const isToday = key === dayKey(today);
              return (
                <Pressable
                  key={key}
                  onPress={() => setSelectedDay(day)}
                  style={[
                    styles.dayCell,
                    selected && { backgroundColor: theme.accent, borderRadius: 18 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${day.toDateString()}${count ? `, ${count} scheduled` : ''}`}
                  accessibilityState={{ selected }}>
                  <Text
                    style={[
                      styles.dayText,
                      { color: selected ? theme.onAccent : theme.text },
                      isToday && !selected && { color: theme.accent, fontWeight: '800' },
                    ]}>
                    {day.getDate()}
                  </Text>
                  {count ? (
                    <View style={styles.dots}>
                      {Array.from({ length: Math.min(count, 3) }).map((_, dotIndex) => (
                        <View
                          key={dotIndex}
                          style={[
                            styles.dot,
                            { backgroundColor: selected ? theme.onAccent : theme.accent },
                          ]}
                        />
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          {isThisMonth ? (
            <Text style={[styles.calendarHint, { color: theme.textMuted }]}>
              Dots mark days with scheduled posts.
            </Text>
          ) : null}
        </View>

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {selectedItems.length ? `On ${selectedDay.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : 'Upcoming'}
          </Text>
          {selectedItems.length ? (
            <Pressable
              onPress={() => setSelectedDay(new Date(today.getFullYear(), today.getMonth(), today.getDate()))}
              accessibilityRole="button">
              <Text style={[styles.link, { color: theme.accent }]}>Show all dates</Text>
            </Pressable>
          ) : (
            <Text style={[styles.count, { color: theme.textMuted }]}>{items.length} scheduled</Text>
          )}
        </View>

        {loading && !items.length ? <ActivityIndicator color={theme.accent} style={styles.loader} /> : null}
        {!loading && !items.length ? (
          <View style={[styles.empty, { borderColor: theme.border }]}>
            <Ionicons name="calendar-outline" size={38} color={theme.textMuted} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No scheduled posts</Text>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              In the editor, open Schedule, choose a date and time, then tap Schedule.
            </Text>
          </View>
        ) : null}

        {(selectedItems.length ? selectedItems : items).map((item) => (
          <View key={item.id} style={[styles.itemCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={[styles.thumb, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {item.preview_url ? (
                <Image source={{ uri: item.preview_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : null}
              <View style={styles.badge}>
                <Ionicons name={item.media_type === 'video' ? 'videocam' : 'image'} size={12} color="#fff" />
              </View>
            </View>
            <View style={styles.itemText}>
              <Text style={[styles.itemDate, { color: theme.text }]}>{formatScheduledDate(item.scheduled_at)}</Text>
              <Text style={[styles.itemCaption, { color: theme.textMuted }]} numberOfLines={2}>
                {item.caption || 'No caption'}
              </Text>
              <View style={styles.itemActions}>
                <Pressable
                  onPress={() => setReschedule({ id: item.id, value: item.scheduled_at })}
                  disabled={busyId === item.id}
                  style={[styles.action, { backgroundColor: theme.surface }]}
                  accessibilityRole="button"
                  accessibilityLabel="Reschedule post">
                  <Ionicons name="time-outline" size={14} color={theme.text} />
                  <Text style={[styles.actionText, { color: theme.text }]}>Reschedule</Text>
                </Pressable>
                <Pressable
                  onPress={() => cancel(item)}
                  disabled={busyId === item.id}
                  style={[styles.action, { backgroundColor: theme.surface }]}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel scheduled post">
                  <Ionicons name="close-outline" size={14} color={theme.danger} />
                  <Text style={[styles.actionText, { color: theme.danger }]}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ))}

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Drafts</Text>
          <Text style={[styles.count, { color: theme.textMuted }]}>{projects.length}</Text>
        </View>
        {draftsFailed ? (
          <Pressable onPress={retryDrafts} style={[styles.draftCard, { borderColor: theme.border }]} accessibilityRole="button">
            <Text style={[styles.itemCaption, { color: theme.textMuted }]}>Drafts could not load. Tap to try again.</Text>
          </Pressable>
        ) : null}
        {!draftsFailed && projects.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>Saved drafts appear here.</Text>
        ) : null}
        {projects.map((project) => (
          <Pressable
            key={project.draftId}
            onPress={() => void openDraft(project)}
            disabled={Boolean(openingDraft)}
            style={[styles.draftCard, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={project.caption ? `Open draft ${project.caption}` : 'Open draft'}>
            <Ionicons name="document-text-outline" size={22} color={theme.textMuted} />
            <View style={styles.itemText}>
              <Text style={[styles.itemDate, { color: theme.text }]} numberOfLines={1}>
                {project.caption.trim() || 'Draft'}
              </Text>
              <Text style={[styles.itemCaption, { color: theme.textMuted }]}>
                {project.clips.length} {project.clips.length === 1 ? 'clip' : 'clips'} · saved{' '}
                {project.updatedAt ? formatScheduledDate(new Date(project.updatedAt).toISOString()) : 'earlier'}
              </Text>
            </View>
            {openingDraft === project.draftId ? (
              <ActivityIndicator color={theme.accent} />
            ) : (
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            )}
          </Pressable>
        ))}
      </ScrollView>

      <Modal
        visible={Boolean(reschedule)}
        transparent
        animationType="slide"
        onRequestClose={() => setReschedule(null)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={() => setReschedule(null)} accessibilityLabel="Close reschedule" />
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: Math.max(insets.bottom, 14) },
            ]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Reschedule post</Text>
            {reschedule ? (
              <>
                <SchedulePicker
                  value={reschedule.value}
                  onChange={(value) => setReschedule((current) => (current ? { ...current, value } : current))}
                />
                <View style={styles.modalActions}>
                  <Pressable
                    onPress={() => setReschedule(null)}
                    style={[styles.modalButton, { backgroundColor: theme.surface }]}
                    accessibilityRole="button">
                    <Text style={[styles.actionText, { color: theme.text }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={saveReschedule}
                    disabled={busyId === reschedule.id}
                    style={[styles.modalButton, { backgroundColor: theme.accent }]}
                    accessibilityRole="button">
                    <Text style={[styles.actionText, { color: theme.onAccent }]}>
                      {busyId === reschedule.id ? 'Saving…' : 'Save new time'}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 8 },
  icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '800' },
  body: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  calendarCard: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 12 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  monthButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  monthLabel: { fontSize: 16, fontWeight: '800' },
  weekRow: { flexDirection: 'row', marginBottom: 2 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center', gap: 1 },
  dayText: { fontSize: 15 },
  dots: { flexDirection: 'row', gap: 2, height: 4 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  calendarHint: { fontSize: 11, textAlign: 'center', marginTop: 4 },
  error: { fontSize: 13, paddingHorizontal: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  link: { fontSize: 13, fontWeight: '700' },
  count: { fontSize: 12 },
  loader: { paddingVertical: 20 },
  empty: { alignItems: 'center', gap: 8, padding: 24, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed' },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptyText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  itemCard: { flexDirection: 'row', gap: 12, padding: 10, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 72, height: 92, borderRadius: 10, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  badge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: { flex: 1, minWidth: 0, gap: 4 },
  itemDate: { fontSize: 14, fontWeight: '800' },
  itemCaption: { fontSize: 13, lineHeight: 18 },
  itemActions: { flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, minHeight: 30, borderRadius: 8 },
  actionText: { fontSize: 12, fontWeight: '700' },
  draftCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  modalSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
    maxHeight: '88%',
  },
  modalTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  modalActions: { flexDirection: 'row', gap: 8 },
  modalButton: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
});

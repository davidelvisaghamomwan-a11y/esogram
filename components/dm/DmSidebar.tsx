/**
 * Two-pane Direct: the thread list on the left, the open chat on the right.
 *
 * Shown only when the window is wider than 700 (a tablet, or a fold that is
 * open). The same rows as the inbox are used, so an unread dot, a pin or a
 * muted bell looks the same in both places. Tapping a row replaces the open
 * thread, which keeps the browser history short on a large screen.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sortThreads, summarizeThread, useDmStore } from '@/store/dmStore';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { ThreadRow } from '@/components/dm/ThreadRow';
import { go } from '@/utils/navigation';
import type { Href } from 'expo-router';

export function DmSidebar({ activeId }: { activeId: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const me = useProfileStore((state) => state.me);

  const rows = useMemo(
    () =>
      sortThreads(threads.filter((thread) => !(thread.request && thread.requestIncoming !== false) && !thread.archived && !thread.blocked)).map(
        (thread) => summarizeThread({ messages }, thread)
      ),
    [messages, threads]
  );

  return (
    <View
      style={[
        styles.pane,
        { backgroundColor: theme.background, borderRightColor: theme.border, paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>{me || 'Messages'}</Text>
        <Pressable
          onPress={() => go('/direct/new')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="New message">
          <Ionicons name="create-outline" size={22} color={theme.text} />
        </Pressable>
      </View>

      <Text style={[styles.sectionLabel, { color: theme.text }]}>Messages</Text>

      <ScrollView showsVerticalScrollIndicator style={styles.scroll} contentContainerStyle={styles.list}>
        {rows.map((summary) => {
          const active = summary.thread.id === activeId;
          return (
            <View
              key={summary.thread.id}
              style={active ? [styles.active, { backgroundColor: theme.surface, borderLeftColor: theme.accent }] : null}>
              <ThreadRow
                summary={summary}
                onPress={() => router.replace(`/direct/t/${summary.thread.id}` as Href)}
              />
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  pane: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 360,
    borderRightWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    minHeight: 60,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 20, fontWeight: '700', flex: 1, marginRight: 12 },
  sectionLabel: { fontSize: 15, fontWeight: '700', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
  scroll: { flex: 1, minHeight: 0 },
  list: { paddingVertical: 4 },
  active: { borderLeftWidth: 3 },
});

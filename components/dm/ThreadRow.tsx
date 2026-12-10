/**
 * One row in the direct inbox or the message request list.
 *
 * Instagram reads left to right: face (with online dot), name and preview,
 * then time and unread dot. An unread thread has a bold name, a bold preview
 * and a blue dot. A muted thread keeps the row normal and shows a crossed bell.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { DmThreadSummary } from '@/lib/dmData';
import { inboxTime } from '@/lib/dm/format';
import { useProfileStore } from '@/store/profileStore';
import { ThreadAvatar } from '@/components/dm/ui';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

export function ThreadRow({
  summary,
  onPress,
  onLongPress,
}: {
  summary: DmThreadSummary;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const { thread, name, preview, online } = summary;
  const unread = thread.unread > 0;
  const verified = Boolean(summary.other && users[summary.other]?.isVerified);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${name}${unread ? `, ${thread.unread} new messages` : ''}`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? theme.surface : 'transparent' },
      ]}>
      <ThreadAvatar thread={thread} size={56} online={online} />

      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text
            style={[styles.name, { color: theme.text, fontWeight: unread ? '700' : '600' }]}
            numberOfLines={1}>
            {name}
          </Text>
          <VerifiedBadge
            username={summary.other ?? summary.name}
            isVerified={verified}
            showUsername={false}
            size={13}
          />
        </View>
        <View style={styles.previewRow}>
          {thread.muted ? (
            <Ionicons name="notifications-off-outline" size={12} color={theme.textMuted} />
          ) : null}
          <Text
            style={[
              styles.preview,
              { color: unread ? theme.text : theme.textMuted, fontWeight: unread ? '600' : '400' },
            ]}
            numberOfLines={1}>
            {preview || 'Say hello'}
          </Text>
        </View>
      </View>

      <View style={styles.meta}>
        <Text style={[styles.time, { color: unread ? theme.text : theme.textMuted }]}>
          {inboxTime(thread.lastActivity)}
        </Text>
        {thread.pinned ? (
          <Ionicons name="pin" size={13} color={theme.textMuted} />
        ) : unread ? (
          <View style={[styles.dot, { backgroundColor: theme.dmUnread }]} />
        ) : (
          <View style={{ height: 13 }} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 72,
  },
  body: { flex: 1, justifyContent: 'center', gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { fontSize: 14, flexShrink: 1 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  preview: { fontSize: 14, flex: 1 },
  meta: { alignItems: 'flex-end', justifyContent: 'center', gap: 8, minWidth: 34 },
  time: { fontSize: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});

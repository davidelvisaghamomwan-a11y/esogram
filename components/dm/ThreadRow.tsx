/**
 * One row in the direct inbox or the message request list.
 *
 * Instagram reads left to right: face (with online dot), name and preview,
 * then time and unread dot. An unread thread has a bold name, a bold preview
 * and a blue dot. A muted thread keeps the row normal and shows a crossed bell.
 *
 * Swipe right: Mute, Archive, Delete. Swipe left: Mark unread. The row uses
 * `Swipeable`, the same gesture component as the followers list, so a swipe
 * feels the same everywhere in the app. Every action is also in the long-press
 * sheet, so a swipe is a shortcut, never the only way.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Swipeable } from 'react-native-gesture-handler';
import { useTheme } from '@/lib/theme';
import type { DmThreadSummary } from '@/lib/dmData';
import { inboxTime } from '@/lib/dm/format';
import { useProfileStore } from '@/store/profileStore';
import { ThreadAvatar } from '@/components/dm/ui';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { type } from '@/lib/typography';

type Props = {
  summary: DmThreadSummary;
  onPress: () => void;
  onLongPress?: () => void;
  onMute?: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
  onMarkUnread?: () => void;
  onBlock?: () => void;
  /** Swipe sets for the other two screens. */
  variant?: 'inbox' | 'archived' | 'muted';
  /** Archived and muted rows sit back: lower opacity, grey count. */
  dimmed?: boolean;
  /** Search results mark a row that lives in Archived. */
  archivedLabel?: boolean;
};

export function ThreadRow({
  summary,
  onPress,
  onLongPress,
  onMute,
  onArchive,
  onDelete,
  onMarkUnread,
  onBlock,
  variant = 'inbox',
  dimmed = false,
  archivedLabel = false,
}: Props) {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const { thread, name, preview, online } = summary;
  const unread = thread.unread > 0;
  const verified = Boolean(summary.other && users[summary.other]?.isVerified);
  const swipeable = useRef<Swipeable | null>(null);

  const row = (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${name}${unread ? `, ${thread.unread} new messages` : ''}`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? theme.surface : theme.background, opacity: dimmed ? 0.62 : 1 },
      ]}>
      <View>
        <ThreadAvatar thread={thread} size={56} online={online} />
        {thread.pinned ? (
          <View
            style={[
              styles.pinBadge,
              { backgroundColor: theme.background, borderColor: theme.background },
            ]}>
            <Ionicons name="pin" size={12} color={theme.accent} />
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text
            style={[styles.name, type.bodyStrong, { color: theme.text, fontWeight: unread ? '700' : '600' }]}
            numberOfLines={1}>
            {name}
          </Text>
          <VerifiedBadge
            username={summary.other ?? summary.name}
            isVerified={verified}
            showUsername={false}
            size={13}
          />
          {thread.pinned ? (
            <Text style={[styles.pinnedLabel, { color: theme.accent }]}>Pinned</Text>
          ) : null}
          {archivedLabel && thread.archived ? (
            <Text style={[styles.pinnedLabel, { color: theme.textMuted }]}>In Archived</Text>
          ) : null}
        </View>
        <View style={styles.previewRow}>
          {summary.storyLike || summary.lastMessage?.storyLike ? (
            <Ionicons name="heart" size={13} color={theme.danger} />
          ) : null}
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
        {unread ? (
          thread.muted || dimmed ? (
            // A muted chat keeps a grey count: you can see it, it does not pull.
            <View style={[styles.count, { backgroundColor: theme.dmInput }]}>
              <Text style={[styles.countText, { color: theme.text }]}>
                {thread.unread > 9 ? '9+' : thread.unread}
              </Text>
            </View>
          ) : (
            <View style={[styles.dot, { backgroundColor: theme.dmUnread }]} />
          )
        ) : (
          <View style={{ height: 13 }} />
        )}
      </View>
    </Pressable>
  );

  if (!onMute && !onArchive && !onDelete && !onMarkUnread && !onBlock) return row;

  /** Run an action, then put the row back where it was. */
  const run = (action?: () => void) => () => {
    swipeable.current?.close();
    action?.();
  };

  return (
    <Swipeable
      ref={swipeable}
      overshootLeft={false}
      overshootRight={false}
      friction={2}
      leftThreshold={40}
      rightThreshold={40}
      renderLeftActions={
        variant === 'archived'
          ? () => (
              <View style={styles.actions}>
                {onArchive ? (
                  <Action label="Unarchive" icon="archive-outline" color="#0095F6" onPress={run(onArchive)} />
                ) : null}
                {onDelete ? (
                  <Action label="Delete" icon="trash-outline" color="#ED4956" onPress={run(onDelete)} />
                ) : null}
              </View>
            )
          : onMute && onArchive && onDelete
            ? () => (
                <View style={styles.actions}>
                  <Action label="Mute" icon="notifications-off-outline" color="#7A5AF8" onPress={run(onMute)} />
                  <Action label="Archive" icon="archive-outline" color="#F0A030" onPress={run(onArchive)} />
                  <Action label="Delete" icon="trash-outline" color="#ED4956" onPress={run(onDelete)} />
                </View>
              )
            : undefined
      }
      renderRightActions={
        variant === 'archived'
          ? () => (
              <View style={styles.actions}>
                {onMute ? (
                  <Action label="Mute" icon="notifications-off-outline" color="#7A5AF8" onPress={run(onMute)} />
                ) : null}
                {onBlock ? (
                  <Action label="Block" icon="ban-outline" color="#FF3040" onPress={run(onBlock)} />
                ) : null}
              </View>
            )
          : onMarkUnread
            ? () => (
                <View style={styles.actions}>
                  <Action
                    label="Unread"
                    icon="mail-unread-outline"
                    color="#3797F0"
                    onPress={run(onMarkUnread)}
                  />
                </View>
              )
            : undefined
      }>
      {row}
    </Swipeable>
  );
}

function Action({
  label,
  icon,
  color,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.action, { backgroundColor: color, opacity: pressed ? 0.85 : 1 }]}>
      <Ionicons name={icon} size={19} color="#FFFFFF" />
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'stretch' },
  action: { width: 74, alignItems: 'center', justifyContent: 'center', gap: 3 },
  actionLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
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
  name: { fontSize: 14, flexShrink: 1, minWidth: 0 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  preview: { fontSize: 14, flex: 1 },
  meta: { alignItems: 'flex-end', justifyContent: 'center', gap: 8, minWidth: 34 },
  time: { fontSize: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pinnedLabel: { fontSize: 11, fontWeight: '700', marginLeft: 2 },
  pinBadge: {
    position: 'absolute',
    right: -2,
    top: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  countText: { fontSize: 11, fontWeight: '700' },
});

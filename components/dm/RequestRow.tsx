/**
 * One row in Message requests, Spam or Hidden.
 *
 * Design rules, in code:
 * - avatar 44, gap 12, row padding 12 — dense enough to scan, calm enough to read
 * - username 14 bold, display name and preview 14 grey, time 12 grey
 * - the row shows a preview, not the whole message: unsafe text stays short
 * - an unread request carries a blue count badge; a spam row carries a grey
 *   shield and its reason instead of mutual followers
 * - swipe right: Accept / Decline; swipe left: Block / Spam
 *
 * Every action is also in the long-press sheet, so a swipe is a shortcut.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Swipeable } from 'react-native-gesture-handler';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { PersonAvatar } from '@/components/dm/ui';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { inboxTime } from '@/lib/dm/format';
import { requestSubtitle, type RequestTab } from '@/data/mockRequests';
import type { RequestView } from '@/store/requestStore';

type Props = {
  request: RequestView;
  tab: RequestTab;
  onPress: () => void;
  onLongPress: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onBlock: () => void;
  onSpam: () => void;
  /** Spam and Hidden rows show their own pair of actions. */
  onUnspam?: () => void;
  onUnhide?: () => void;
  onDelete?: () => void;
};

export function RequestRow({
  request,
  tab,
  onPress,
  onLongPress,
  onAccept,
  onDecline,
  onBlock,
  onSpam,
  onUnspam,
  onUnhide,
  onDelete,
}: Props) {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const swipeable = useRef<Swipeable | null>(null);
  const verified = Boolean(users[request.username]?.isVerified);
  const dimmed = tab === 'hidden';
  const subtitle = requestSubtitle({
    tab,
    thread: request.thread,
    mutual: request.mutual,
    messageCount: request.messageCount,
  });

  const run = (action: () => void) => () => {
    swipeable.current?.close();
    action();
  };

  const row = (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`Request from ${request.username}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed
            ? theme.surface
            : tab === 'spam'
              ? theme.surface
              : theme.background,
          opacity: dimmed ? 0.6 : 1,
        },
      ]}>
      <PersonAvatar username={request.username} size={44} />

      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {request.username}
          </Text>
          <VerifiedBadge
            username={request.username}
            isVerified={verified}
            showUsername={false}
            size={12}
          />
          {tab === 'spam' ? (
            <Ionicons name="shield-outline" size={13} color={theme.textMuted} />
          ) : null}
        </View>
        <Text style={[styles.preview, { color: theme.textMuted }]} numberOfLines={1}>
          {request.preview}
        </Text>
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
          <Text style={[styles.metaDot, { color: theme.textMuted }]}>·</Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>
            {inboxTime(request.thread.lastActivity)} ago
          </Text>
        </View>
      </View>

      {request.unread > 0 && tab !== 'spam' ? (
        <View style={[styles.badge, { backgroundColor: theme.accent }]}>
          <Text style={[styles.badgeText, { color: theme.onAccent }]}>{request.unread}</Text>
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
      )}
    </Pressable>
  );

  /** Spam and Hidden rows swap the swipe set for the actions that fit them. */
  const left =
    tab === 'all'
      ? [
          { label: 'Accept', color: '#0095F6', icon: 'checkmark' as const, onPress: onAccept },
          { label: 'Decline', color: '#8E8E8E', icon: 'close' as const, onPress: onDecline },
        ]
      : tab === 'spam'
        ? [
            { label: 'Not spam', color: '#0095F6', icon: 'arrow-undo' as const, onPress: onUnspam ?? (() => {}) },
            { label: 'Delete', color: '#8E8E8E', icon: 'trash' as const, onPress: onDelete ?? onDecline },
          ]
        : [
            { label: 'Unhide', color: '#0095F6', icon: 'eye' as const, onPress: onUnhide ?? (() => {}) },
            { label: 'Delete', color: '#8E8E8E', icon: 'trash' as const, onPress: onDelete ?? onDecline },
          ];

  const right =
    tab === 'all'
      ? [
          { label: 'Block', color: '#FF3040', icon: 'ban' as const, onPress: onBlock },
          { label: 'Spam', color: '#737373', icon: 'shield' as const, onPress: onSpam },
        ]
      : [{ label: 'Block', color: '#FF3040', icon: 'ban' as const, onPress: onBlock }];

  return (
    <Swipeable
      ref={swipeable}
      overshootLeft={false}
      overshootRight={false}
      friction={2}
      leftThreshold={40}
      rightThreshold={40}
      renderLeftActions={() => (
        <View style={styles.actions}>
          {left.map((action) => (
            <Action
              key={action.label}
              label={action.label}
              icon={action.icon}
              color={action.color}
              onPress={run(action.onPress)}
            />
          ))}
        </View>
      )}
      renderRightActions={() => (
        <View style={styles.actions}>
          {right.map((action) => (
            <Action
              key={action.label}
              label={action.label}
              icon={action.icon}
              color={action.color}
              onPress={run(action.onPress)}
            />
          ))}
        </View>
      )}>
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
      <Ionicons name={icon} size={18} color="#FFFFFF" />
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 68,
  },
  body: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  preview: { fontSize: 14 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  meta: { fontSize: 12, flexShrink: 1 },
  metaDot: { fontSize: 12 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'stretch' },
  action: { width: 76, alignItems: 'center', justifyContent: 'center', gap: 3 },
  actionLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
});

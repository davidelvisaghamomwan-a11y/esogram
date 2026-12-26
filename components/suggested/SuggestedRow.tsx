/**
 * Vertical Discover People row: 44 px avatar, handle, name, reason, category,
 * Follow and a small dismiss X. A long press opens the action sheet.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { categoryLabel, reasonLabel, type SuggestedUser } from '@/data/mockSuggested';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { SuggestedFollowButton } from './SuggestedFollowButton';

export function SuggestedRow({
  user,
  onOpen,
  onLongPress,
  onFollow,
  onUnfollow,
  onDismiss,
  reasonOverride,
}: {
  user: SuggestedUser;
  onOpen: () => void;
  onLongPress: () => void;
  onFollow?: () => void;
  onUnfollow?: () => void;
  onDismiss: () => void;
  reasonOverride?: string;
}) {
  const palette = useSuggestedPalette();
  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]}>
      <Pressable
        onPress={onOpen}
        onLongPress={onLongPress}
        delayLongPress={280}
        accessibilityRole="button"
        accessibilityLabel={`Open ${user.username}`}
        style={styles.person}>
        <EsogramAvatar imageUrl={user.avatarUrl} username={user.username} size={44} />
        <View style={styles.body}>
          <View style={styles.handleRow}>
            <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
              {user.username}
            </Text>
            <VerifiedBadge
              username={user.username}
              isVerified={user.isVerified}
              showUsername={false}
              size={13}
            />
          </View>
          <Text style={[styles.name, { color: palette.secondary }]} numberOfLines={1}>
            {user.name}
          </Text>
          <Text style={[styles.reason, { color: palette.secondary }]} numberOfLines={1}>
            {reasonOverride ?? reasonLabel(user)}
          </Text>
          <Text style={[styles.category, { color: palette.secondary }]} numberOfLines={1}>
            {categoryLabel(user)}
          </Text>
        </View>
      </Pressable>

      <View style={styles.actions}>
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${user.username}`}
          hitSlop={8}
          style={styles.dismiss}>
          <Ionicons name="close" size={17} color={palette.dismiss} />
        </Pressable>
        <SuggestedFollowButton user={user} onFollow={onFollow} onUnfollow={onUnfollow} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  body: { flex: 1, minWidth: 0 },
  handleRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  username: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  name: { fontSize: 13, marginTop: 1 },
  reason: { fontSize: 12, lineHeight: 16, marginTop: 1 },
  category: { fontSize: 12, marginTop: 1 },
  actions: { alignItems: 'flex-end', justifyContent: 'center', gap: 4 },
  dismiss: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
});

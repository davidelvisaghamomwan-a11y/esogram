/**
 * 160 px suggested card: large avatar, handle, name, reason and full-width
 * Follow. Used by the Feed section, the Profile section and the followers list.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { categoryLabel, reasonLabel, type SuggestedUser } from '@/data/mockSuggested';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { SuggestedFollowButton } from './SuggestedFollowButton';

export function SuggestedCard({
  user,
  onOpen,
  onFollow,
  onDismiss,
  onUnfollow,
  stateOverride,
  reasonOverride,
}: {
  user: SuggestedUser;
  onOpen: () => void;
  onFollow?: () => void;
  onDismiss: () => void;
  onUnfollow?: () => void;
  stateOverride?: 'follow' | 'following' | 'requested';
  /** The followers list says "Because you follow @alex". */
  reasonOverride?: string;
}) {
  const palette = useSuggestedPalette();
  return (
    <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={`Dismiss ${user.username}`}
        hitSlop={8}
        style={styles.dismiss}>
        <Ionicons name="close" size={18} color={palette.dismiss} />
      </Pressable>

      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${user.username}`}
        style={styles.identity}>
        <Image source={{ uri: user.avatarUrl }} style={[styles.avatar, { backgroundColor: palette.skeleton }]} />
        <View style={styles.nameRow}>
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
      </Pressable>

      <Text style={[styles.reason, { color: palette.secondary }]} numberOfLines={2}>
        {reasonOverride ?? reasonLabel(user)}
      </Text>
      <Text style={[styles.category, { color: palette.secondary }]} numberOfLines={1}>
        {categoryLabel(user)}
      </Text>

      <View style={styles.spacer} />
      <SuggestedFollowButton
        user={user}
        stateOverride={stateOverride}
        onFollow={onFollow}
        onUnfollow={onUnfollow}
        fullWidth
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 160,
    minHeight: 248,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    alignItems: 'center',
  },
  dismiss: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  identity: { alignItems: 'center', alignSelf: 'stretch' },
  avatar: { width: 80, height: 80, borderRadius: 40 },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 10,
    maxWidth: '100%',
  },
  username: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  name: { fontSize: 13, marginTop: 2, maxWidth: '100%' },
  reason: { fontSize: 12, lineHeight: 15, marginTop: 8, textAlign: 'center' },
  category: { fontSize: 12, marginTop: 2, textAlign: 'center' },
  spacer: { flex: 1, minHeight: 10 },
});

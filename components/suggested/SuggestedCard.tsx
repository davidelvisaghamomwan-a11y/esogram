/**
 * 160 px suggested card: large avatar, handle, name, reason and full-width
 * Follow. Used by the Feed section, the Profile section and the followers list.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { categoryLabel, reasonLabel, type SuggestedUser } from '@/data/mockSuggested';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { SuggestedFollowButton } from './SuggestedFollowButton';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { useLayout } from '@/lib/layout';

export function SuggestedCard({
  user,
  onOpen,
  onFollow,
  onDismiss,
  onUnfollow,
  stateOverride,
  reasonOverride,
  feed = false,
  busy = false,
}: {
  user: SuggestedUser;
  onOpen: () => void;
  onFollow?: () => void;
  onDismiss: () => void;
  onUnfollow?: () => void;
  stateOverride?: 'follow' | 'following' | 'requested';
  /** The followers list says "Because you follow @alex". */
  reasonOverride?: string;
  feed?: boolean;
  busy?: boolean;
}) {
  const palette = useSuggestedPalette();
  const { mediaWidth } = useLayout();
  const cardWidth = mediaWidth * 0.58;
  const avatarSize = feed ? cardWidth * 0.7 : 80;
  return (
    <View style={[styles.card, { backgroundColor: feed ? palette.background : palette.card, borderColor: palette.border }, feed && { width: cardWidth }]}>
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
        <EsogramAvatar imageUrl={user.avatarUrl} username={user.username} size={avatarSize} />
        <View style={styles.nameRow}>
          <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
            {feed ? user.name || user.username : user.username}
          </Text>
          <VerifiedBadge
            username={user.username}
            isVerified={user.isVerified}
            showUsername={false}
            size={13}
          />
        </View>
        {!feed ? (
          <Text style={[styles.name, { color: palette.secondary }]} numberOfLines={1}>
            {user.name}
          </Text>
        ) : null}
      </Pressable>

      <Text style={[feed ? styles.feedReason : styles.reason, { color: palette.secondary }]} numberOfLines={2}>
        {reasonOverride ?? (feed && user.reason === 'popular' && !user.followsYou ? 'Suggested for you' : reasonLabel(user))}
      </Text>
      {!feed ? <Text style={[styles.category, { color: palette.secondary }]} numberOfLines={1}>
        {categoryLabel(user)}
      </Text> : null}

      <View style={styles.spacer} />
      <SuggestedFollowButton
        user={user}
        stateOverride={stateOverride}
        onFollow={onFollow}
        onUnfollow={onUnfollow}
        fullWidth
        busy={busy}
        large={feed}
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
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 10,
    maxWidth: '100%',
  },
  username: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  name: { fontSize: 13, marginTop: 2, maxWidth: '100%' },
  reason: { fontSize: 12, lineHeight: 15, marginTop: 8, textAlign: 'center' },
  feedReason: { fontSize: 13, lineHeight: 17, marginTop: 6, textAlign: 'center' },
  category: { fontSize: 12, marginTop: 2, textAlign: 'center' },
  spacer: { flex: 1, minHeight: 10 },
});

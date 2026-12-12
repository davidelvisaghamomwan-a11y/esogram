/**
 * The small menu behind the Follow button.
 *
 * Two shapes, as on Instagram:
 *   - "Following": Unfollow in red, Mute / Unmute, Close Friend / remove, Cancel.
 *   - "Requested": Cancel Request in red, Cancel.
 *
 * The sheet owns no data. The list passes the row and the actions, so a change
 * shows in the row, the profile and the store at the same time. Every colour
 * comes from `useTheme()`.
 */
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { FollowUser } from '@/data/mockFollowers';
import { ListRow, Sheet } from '@/components/profile/ui';

export function FollowManageSheet({
  row,
  visible,
  muted,
  closeFriend,
  onClose,
  onUnfollow,
  onToggleMute,
  onToggleCloseFriend,
  onCancelRequest,
}: {
  /** The row under the button, or null when the sheet is closed. */
  row: FollowUser | null;
  visible: boolean;
  muted: boolean;
  closeFriend: boolean;
  onClose: () => void;
  onUnfollow: () => void;
  onToggleMute: () => void;
  onToggleCloseFriend: () => void;
  onCancelRequest: () => void;
}) {
  const theme = useTheme();
  const requested = Boolean(row?.isRequested);
  const following = Boolean(row?.isFollowing) && !requested;

  return (
    <Sheet visible={visible} onClose={onClose}>
      {row ? (
        <View style={styles.header}>
          <Image
            source={{ uri: row.avatarUrl }}
            style={[styles.avatar, { backgroundColor: theme.skeleton }]}
          />
          <View style={styles.headerText}>
            <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
              {row.username}
            </Text>
            <Text style={[styles.state, { color: theme.textMuted }]} numberOfLines={1}>
              {requested ? 'Requested' : following ? 'Following' : 'Not following'}
            </Text>
          </View>
        </View>
      ) : null}

      {requested ? (
        <ListRow
          title="Cancel Request"
          icon="close-circle-outline"
          destructive
          chevron={false}
          onPress={onCancelRequest}
        />
      ) : null}

      {following ? (
        <>
          <ListRow
            title="Unfollow"
            icon="person-remove-outline"
            destructive
            chevron={false}
            onPress={onUnfollow}
          />
          <ListRow
            title={muted ? 'Unmute' : 'Mute'}
            icon={muted ? 'notifications-outline' : 'notifications-off-outline'}
            chevron={false}
            onPress={onToggleMute}
          />
          <ListRow
            title={closeFriend ? 'Remove from Close Friends' : 'Close Friend'}
            icon={closeFriend ? 'star' : 'star-outline'}
            iconColor={theme.closeFriend}
            chevron={false}
            onPress={onToggleCloseFriend}
          />
        </>
      ) : null}

      <ListRow title="Cancel" chevron={false} onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 14,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  headerText: { flex: 1, minWidth: 0 },
  username: { fontSize: 15, fontWeight: '700' },
  state: { fontSize: 14, marginTop: 2 },
});

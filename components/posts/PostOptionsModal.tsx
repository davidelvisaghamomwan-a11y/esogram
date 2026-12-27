import { Modal, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { PostLabels } from './types';

type Props = {
  visible: boolean;
  /** The signed-in user wrote this post. */
  isOwn: boolean;
  following: boolean;
  labels: PostLabels;
  onClose: () => void;
  onDismiss?: () => void;
  onReport: () => void;
  onUnfollow: () => void;
  /** Mute or unmute the author from this post. */
  onMute: () => void;
  /** Open the shared block confirmation. */
  onBlock: () => void;
  muted: boolean;
  onCopyLink: () => void;
  onShare: () => void;
  onNotInterested: () => void;
  onInterested?: () => void;
  onEdit: () => void;
  /** Opens the same Privacy settings sheet used in the editor. */
  onPrivacy?: () => void;
  /** Own profile only: pin or unpin this post on the profile grid. */
  pinned?: boolean;
  onTogglePin?: () => void;
  onDelete: () => void;
  onArchive: () => void;
  /** Administrator or platform moderator: may remove anyone's post. */
  canModerate?: boolean;
  /** The signed-in account is tagged in this post and may take the tag off. */
  canRemoveMe?: boolean;
  onRemoveMe?: () => void;
  canHideFromProfile?: boolean;
  onHideFromProfile?: () => void;
  /** The author is in the Home > Favorites feed. */
  isFavorite: boolean;
  onToggleFavorite: () => void;
};

/**
 * The sheet behind the three dots.
 *
 * A post by another account offers Report, Unfollow, Copy link, Share and Not
 * interested. Your own post offers Edit, Archive and Delete instead of Unfollow
 * and Report. "Go to post" and "Create reel from post" are not here: the card
 * is already the post, and the reel flow starts from the Create sheet.
 */
export function PostOptionsModal({
  visible,
  isOwn,
  following,
  labels,
  onClose,
  onDismiss,
  onReport,
  onUnfollow,
  onMute,
  onBlock,
  muted,
  onCopyLink,
  onShare,
  onNotInterested,
  onInterested,
  onEdit,
  onPrivacy,
  pinned = false,
  onTogglePin,
  onDelete,
  onArchive,
  isFavorite,
  onToggleFavorite,
  canModerate = false,
  canRemoveMe = false,
  onRemoveMe,
  canHideFromProfile = false,
  onHideFromProfile,
}: Props) {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onDismiss={onDismiss}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.scrim }]} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: theme.elevated,
              borderColor: theme.border,
              paddingBottom: 16 + safeBottom,
              maxWidth: contentMax,
            },
          ]}
          onPress={() => {}}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          {isOwn ? (
            <>
              <Row label="Edit post" onPress={onEdit} />
              {onPrivacy ? <Row label="Privacy settings" onPress={onPrivacy} /> : null}
              {onTogglePin ? (
                <Row label={pinned ? 'Unpin from profile' : 'Pin to profile'} onPress={onTogglePin} />
              ) : null}
              <Row label="Archive" onPress={onArchive} />
              <Row label={labels.deletePost} onPress={onDelete} destructive />
              <Row label="Share to…" onPress={onShare} />
              <Row label="Copy link" onPress={onCopyLink} />
              {canHideFromProfile && onHideFromProfile ? <Row label="Hide from profile" onPress={onHideFromProfile} /> : null}
              {canRemoveMe && onRemoveMe ? <Row label="Remove me from post" onPress={onRemoveMe} destructive /> : null}
            </>
          ) : (
            <>
              <Row label={labels.report} onPress={onReport} />
              {/* Staff can take the post down for everyone. */}
              {canModerate ? (
                <Row label="Delete post as moderator" onPress={onDelete} destructive />
              ) : null}
              {/* The tagged person can leave the photo. The post stays. */}
              {canHideFromProfile && onHideFromProfile ? (
                <Row label="Hide from profile" onPress={onHideFromProfile} />
              ) : null}
              {canRemoveMe && onRemoveMe ? (
                <Row label="Remove me from post" onPress={onRemoveMe} destructive />
              ) : null}
              {following ? <Row label="Unfollow" onPress={onUnfollow} destructive /> : null}
              <Row
                label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                onPress={onToggleFavorite}
              />
              <Row label={muted ? 'Unmute author' : 'Mute author'} onPress={onMute} />
              <Row label="Block author" onPress={onBlock} destructive />
              <Row label="Copy link" onPress={onCopyLink} />
              <Row label="Share to…" onPress={onShare} />
              {onInterested ? <Row label="Interested" onPress={onInterested} /> : null}
              <Row label="Not interested" onPress={onNotInterested} />
            </>
          )}

          <View style={styles.gap} />
          <Row label={labels.cancel} onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({
  label,
  onPress,
  destructive = false,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      style={[styles.row, { borderBottomColor: theme.border }]}
      onPress={onPress}
      accessibilityRole="button">
      <Text style={[styles.rowLabel, { color: destructive ? theme.danger : theme.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 8,
  },
  row: {
    minHeight: 52,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: {
    fontSize: 15,
  },
  gap: {
    height: 10,
  },
});

import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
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
  onGoToPost: () => void;
  /** Turns this photo into a reel: /create/reel?postId=… */
  onCreateReel: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onArchive: () => void;
  /** The author is in the Home > Favorites feed. */
  isFavorite: boolean;
  onToggleFavorite: () => void;
};

/**
 * The sheet behind the three dots.
 *
 * A post by another account offers Report, Unfollow, Copy link, Share, Not
 * interested and Go to post. Your own post offers Edit, Archive and Delete
 * instead of Unfollow and Report.
 */
export function PostOptionsModal({
  visible,
  isOwn,
  following,
  labels,
  onClose,
  onReport,
  onUnfollow,
  onMute,
  onBlock,
  muted,
  onCopyLink,
  onShare,
  onNotInterested,
  onGoToPost,
  onCreateReel,
  onEdit,
  onDelete,
  onArchive,
  isFavorite,
  onToggleFavorite,
}: Props) {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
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
              <Row label="Archive" onPress={onArchive} />
              <Row label={labels.deletePost} onPress={onDelete} destructive />
              <Row label="Go to post" onPress={onGoToPost} />
              <Row label="Share to…" onPress={onShare} />
              <Row label="Create reel from post" onPress={onCreateReel} />
              <Row label="Copy link" onPress={onCopyLink} />
            </>
          ) : (
            <>
              <Row label={labels.report} onPress={onReport} />
              {following ? <Row label="Unfollow" onPress={onUnfollow} destructive /> : null}
              <Row
                label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                onPress={onToggleFavorite}
              />
              <Row label={muted ? 'Unmute author' : 'Mute author'} onPress={onMute} />
              <Row label="Block author" onPress={onBlock} destructive />
              <Row label="Copy link" onPress={onCopyLink} />
              <Row label="Share to…" onPress={onShare} />
              <Row label="Create reel from post" onPress={onCreateReel} />
              <Row label="Not interested" onPress={onNotInterested} />
              <Row label="Go to post" onPress={onGoToPost} />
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

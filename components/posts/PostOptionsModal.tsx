import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { PostLabels } from './types';
import { LINE, TEXT } from './theme';

type Props = {
  visible: boolean;
  saved: boolean;
  /** True only when the signed-in user wrote this post. */
  canDelete: boolean;
  labels: Pick<
    PostLabels,
    'savePost' | 'unsavePost' | 'sharePost' | 'report' | 'cancel' | 'deletePost'
  >;
  onClose: () => void;
  onToggleSave: () => void;
  onShare: () => void;
  onReport: () => void;
  onDelete: () => void;
};

/** The sheet behind the three-dot button. */
export function PostOptionsModal({
  visible,
  saved,
  canDelete,
  labels,
  onClose,
  onToggleSave,
  onShare,
  onReport,
  onDelete,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <Row label={saved ? labels.unsavePost : labels.savePost} onPress={onToggleSave} />
          <Row label={labels.sharePost} onPress={onShare} />
          {canDelete ? (
            <Row label={labels.deletePost} onPress={onDelete} destructive />
          ) : (
            <Row label={labels.report} onPress={onReport} />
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
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button">
      <Text style={[styles.rowLabel, destructive && styles.destructive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#111111',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 26,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#4A4A4A',
    marginBottom: 8,
  },
  row: {
    height: 52,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  rowLabel: {
    color: TEXT,
    fontSize: 15,
  },
  destructive: {
    color: '#FF453A',
    fontWeight: '600',
  },
  gap: {
    height: 10,
  },
});

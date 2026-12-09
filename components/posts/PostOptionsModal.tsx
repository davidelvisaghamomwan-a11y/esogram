import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { PostLabels } from './types';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';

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
              paddingBottom: 20 + safeBottom,
              maxWidth: contentMax,
            },
          ]}
          onPress={() => {}}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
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
  const theme = useTheme();
  return (
    <Pressable
      style={[styles.row, { borderBottomColor: theme.border }]}
      onPress={onPress}
      accessibilityRole="button">
      <Text
        style={[
          styles.rowLabel,
          { color: destructive ? theme.danger : theme.text },
          destructive && styles.destructive,
        ]}>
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
  destructive: {
    fontWeight: '600',
  },
  gap: {
    height: 10,
  },
});

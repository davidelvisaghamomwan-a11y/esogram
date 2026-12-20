import { Modal, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';

type Props = {
  visible: boolean;
  username: string;
  onClose: () => void;
  onMute: () => void;
  onHide: () => void;
  onViewProfile: () => void;
};

/**
 * Long-press a story ring: Mute, Hide and View profile.
 *
 * These are the three things a viewer wants without leaving the feed. Each row
 * is 52 px high, so it is easy to hit with a thumb.
 */
export function StorySheet({ visible, username, onClose, onMute, onHide, onViewProfile }: Props) {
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
          <Text style={[styles.title, { color: theme.textMuted }]} numberOfLines={1}>
            {username}&apos;s story
          </Text>
          <Row label="Mute story" onPress={onMute} />
          <Row label="Hide story" onPress={onHide} />
          <Row label="View profile" onPress={onViewProfile} />
          <View style={styles.gap} />
          <Row label="Cancel" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      style={[styles.row, { borderBottomColor: theme.border }]}
      onPress={onPress}
      accessibilityRole="button">
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 8 },
  title: { fontSize: 12, paddingVertical: 8 },
  row: { minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { fontSize: 15 },
  gap: { height: 10 },
});

/**
 * A bottom sheet on the Reels player.
 *
 * Reels are always dark, whatever the app theme is, so this sheet is dark too:
 * `#121212` surface, white text, a `#262626` divider. Comments, share and the
 * options menu all slide up from the bottom with it.
 */
import type { ReactNode } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /** Skip the internal scroll view for a sheet with its own list. */
  scroll?: boolean;
};

export function ReelSheet({ visible, onClose, onDismiss, title, subtitle, children, scroll = true }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onDismiss={onDismiss}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.handle} />
          {title ? (
            <View style={styles.header}>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.subtitle} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
          {scroll ? (
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.body}>
              {children}
            </ScrollView>
          ) : (
            <View style={styles.body}>{children}</View>
          )}
        </View>
      </View>
    </Modal>
  );
}

/** One row of a Reels sheet: icon, label and an optional value. */
export function ReelSheetRow({
  icon,
  label,
  value,
  onPress,
  destructive = false,
}: {
  icon: ReactNode;
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}>
      <View style={styles.rowIcon}>{icon}</View>
      <Text style={[styles.rowLabel, destructive ? styles.rowDanger : null]} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: '#121212',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#262626',
    maxHeight: '84%',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3C3C3C',
    marginTop: 8,
    marginBottom: 6,
  },
  header: { paddingHorizontal: 16, paddingBottom: 8, alignItems: 'center' },
  title: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  subtitle: { color: '#D3D3D3', fontSize: 11, marginTop: 2 },
  body: { paddingHorizontal: 16, paddingBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#262626',
  },
  rowPressed: { opacity: 0.6 },
  rowIcon: { width: 24, alignItems: 'center' },
  rowLabel: { flex: 1, color: '#FFFFFF', fontSize: 15 },
  rowValue: { color: '#D3D3D3', fontSize: 12, maxWidth: 130 },
  rowDanger: { color: '#FF3040' },
});

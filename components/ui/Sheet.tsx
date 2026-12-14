/**
 * The bottom sheet every spec screen shares.
 *
 * Slides up over a dimmed backdrop, has a drag handle and a title, and closes
 * on a backdrop tap or the system back gesture. It stays above the keyboard,
 * because a sheet with a field must never hide the keys.
 */
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /** A short line under the title. */
  description?: string;
  children: ReactNode;
  /** Rows under the content, pinned to the bottom of the sheet. */
  footer?: ReactNode;
  /** True for a tall sheet that fills most of the screen. */
  tall?: boolean;
  /** Show the × in the top right. */
  closable?: boolean;
};

export function Sheet({
  visible,
  onClose,
  title,
  description,
  children,
  footer,
  tall = false,
  closable = true,
}: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => setKeyboard(event.endCoordinates?.height ?? 0)
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboard(0)
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.scrim }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View
          style={[
            styles.sheet,
            tall ? styles.tall : null,
            {
              backgroundColor: theme.elevated,
              borderColor: theme.border,
              paddingBottom: keyboard > 0 ? keyboard + SPACE.md : insets.bottom + SPACE.md,
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.borderStrong }]} />
          {title ? (
            <View style={styles.titleRow}>
              <View style={styles.titleBody}>
                <Text style={[type.h3, { color: theme.text }]}>{title}</Text>
                {description ? (
                  <Text style={[type.caption, { color: theme.textMuted }]}>{description}</Text>
                ) : null}
              </View>
              {closable ? (
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  style={styles.close}>
                  <Ionicons name="close" size={22} color={theme.textMuted} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}>
            {children}
          </ScrollView>

          {footer ? <View style={[styles.footer, { borderTopColor: theme.border }]}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

/** One tappable row inside a sheet. */
export function SheetRow({
  label,
  icon,
  onPress,
  destructive = false,
  selected = false,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  destructive?: boolean;
  selected?: boolean;
}) {
  const theme = useTheme();
  const color = destructive ? theme.danger : theme.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: theme.border, backgroundColor: pressed ? theme.surfaceAlt : 'transparent' },
      ]}>
      {icon ? <Ionicons name={icon} size={20} color={color} /> : null}
      <Text style={[type.body, { color, flex: 1 }]}>{label}</Text>
      {selected ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACE.lg,
    paddingTop: SPACE.sm,
    maxHeight: '86%',
  },
  tall: { minHeight: '70%' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: SPACE.md },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.sm, marginBottom: SPACE.sm },
  titleBody: { flex: 1, gap: SPACE.xxs },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: SPACE.sm },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACE.md, gap: SPACE.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    minHeight: SPACE.giant,
    paddingVertical: SPACE.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});

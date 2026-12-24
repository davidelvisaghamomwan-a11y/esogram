/**
 * Shared profile UI: header, bottom sheet, list row, buttons, toast.
 *
 * Instagram look: white background, black text, hairline dividers, 48-pixel
 * touch targets. Colours come from `useTheme()` (the app palette), never from a
 * local hex value.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { goBack } from '@/utils/navigation';

export function ScreenHeader({
  title,
  subtitle,
  right,
  left,
  onBack,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  left?: ReactNode;
  /** Override the default Back. */
  onBack?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.background }]}>
      <View style={styles.headerSide}>
        {left ?? (
          <Pressable
            onPress={onBack ?? (() => goBack())}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={4}>
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
        )}
      </View>
      <View style={styles.headerCenter}>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.headerSubtitle, { color: theme.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

/** A bottom sheet. Tapping the dimmed area closes it. */
export function Sheet({
  visible,
  onClose,
  onDismiss,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  title?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // A Modal opens its own window on Android, so the screen does not resize for
  // the keyboard and the keys can cover the sheet. Track the height and keep
  // the sheet content above the keys.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onChange = Keyboard.addListener(showEvent, (event) =>
      setKeyboardHeight(Math.max(0, event.endCoordinates?.height ?? 0))
    );
    const onHide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      onChange.remove();
      onHide.remove();
    };
  }, []);
  const bottomPadding = keyboardHeight > 0 ? keyboardHeight + 12 : insets.bottom + 12;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onDismiss={onDismiss}>
      <View style={styles.sheetRoot}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: bottomPadding },
          ]}>
          <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
          {title ? (
            <Text style={[styles.sheetTitle, { color: theme.text }]} numberOfLines={1}>
              {title}
            </Text>
          ) : null}
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function ListRow({
  title,
  subtitle,
  onPress,
  right,
  icon,
  iconColor,
  destructive,
  accessibilityLabel,
  chevron = true,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Overrides the icon colour, e.g. the gold Close Friend star. */
  iconColor?: string;
  destructive?: boolean;
  accessibilityLabel?: string;
  /** A short menu row keeps its text alone, with no "›" at the end. */
  chevron?: boolean;
}) {
  const theme = useTheme();
  const color = destructive ? theme.danger : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: theme.border, backgroundColor: pressed ? theme.surface : 'transparent' },
      ]}>
      {icon ? (
        <Ionicons name={icon} size={22} color={iconColor ?? color} style={styles.rowIcon} />
      ) : null}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: theme.textMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ??
        (onPress && chevron ? (
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        ) : null)}
    </Pressable>
  );
}

export function PrimaryButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  compact,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  compact?: boolean;
}) {
  const theme = useTheme();
  const background =
    variant === 'primary'
      ? theme.accent
      : variant === 'secondary'
        ? theme.surface
        : 'transparent';
  const textColor =
    variant === 'primary'
      ? theme.onAccent
      : variant === 'danger'
        ? theme.danger
        : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        compact ? styles.buttonCompact : null,
        {
          backgroundColor: background,
          borderColor: variant === 'primary' ? theme.accent : theme.border,
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        },
        variant === 'ghost' ? styles.buttonGhost : null,
      ]}>
      <Text style={[styles.buttonLabel, compact ? styles.buttonLabelCompact : null, { color: textColor }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function SectionLabel({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>{children}</Text>;
}

export function Empty({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <Text style={[styles.emptyText, { color: theme.textMuted }]}>{text}</Text>
    </View>
  );
}

/** Small toast: one message, clears itself after `ms`. */
export function useNotice(ms = 2200) {
  const [notice, setNotice] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const show = useCallback(
    (message: string) => {
      setNotice(message);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setNotice(''), ms);
    },
    [ms]
  );

  return { notice, show };
}

export function Notice({ message, icon }: { message: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (!message) return null;
  return (
    <View pointerEvents="none" style={[styles.noticeWrap, { bottom: insets.bottom + 28 }]}>
      <View style={[styles.notice, styles.noticeRow, { backgroundColor: theme.text }]}>
        {icon ? <Ionicons name={icon} size={16} color={theme.background} /> : null}
        <Text style={[styles.noticeText, { color: theme.background }]}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  headerSide: { width: 76, flexDirection: 'row', alignItems: 'center' },
  headerRight: { justifyContent: 'flex-end' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSubtitle: { fontSize: 11, marginTop: 1 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
    maxHeight: '80%',
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 10 },
  sheetTitle: { fontSize: 14, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { marginRight: 12 },
  rowBody: { flex: 1 },
  rowTitle: { fontSize: 15 },
  rowSubtitle: { fontSize: 12, marginTop: 2 },
  button: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: { minHeight: 34, borderRadius: 6, paddingHorizontal: 12 },
  buttonGhost: { borderWidth: 0 },
  buttonLabel: { fontSize: 14, fontWeight: '700' },
  buttonLabelCompact: { fontSize: 13 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 18,
    marginBottom: 6,
  },
  empty: { paddingVertical: 40, alignItems: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  noticeWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  notice: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10, maxWidth: '86%' },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noticeText: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
});

/**
 * Shared pieces for the Meta Verified screens.
 *
 * Colours come from `useTheme()`, so the screens follow the saved account
 * light/dark theme. The page is white in light mode, as the brief asks, and the blue is
 * `#0095F6` in both themes.
 *
 * Touch targets are 48. Cards use a hairline border instead of a shadow, the
 * same as the rest of the app.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRef, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import type { SettingsIcon } from '@/lib/settingsData';
import { goBack } from '@/utils/navigation';

export function VerifiedScreen({
  title,
  subtitle,
  right,
  children,
  scroll = true,
  onBack,
  contentStyle,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  onBack?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={onBack ?? (() => goBack('/settings/verified'))}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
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
        <View style={styles.headerRight}>{right}</View>
      </View>

      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scroll, contentStyle]}>
          {children}
        </ScrollView>
      ) : (
        <View style={styles.fill}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function VerifiedCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
        style,
      ]}>
      {children}
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.section, { color: theme.textMuted }]}>{children}</Text>;
}

export function VerifiedButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  icon?: SettingsIcon;
}) {
  const theme = useTheme();
  const background =
    variant === 'primary'
      ? theme.accent
      : variant === 'secondary'
        ? 'transparent'
        : 'transparent';
  const border = variant === 'secondary' ? theme.border : background;
  const color = variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? theme.danger : theme.text;
  const scale = useRef(new Animated.Value(1)).current;

  const pressIn = () =>
    Animated.spring(scale, { toValue: 0.97, useNativeDriver: true, speed: 40 }).start();
  const pressOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30 }).start();

  return (
    <Animated.View style={[styles.buttonWrap, { transform: [{ scale }] }]}>
      <Pressable
        onPress={onPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: background,
            borderColor: border,
            opacity: disabled ? 0.45 : pressed ? 0.82 : 1,
          },
        ]}>
        {icon ? <Ionicons name={icon} size={17} color={color} /> : null}
        <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

/** A small blue link line, e.g. "See why you were rejected". */
export function VerifiedLink({
  label,
  onPress,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={styles.linkRow}>
      <Text style={[styles.linkText, { color: danger ? theme.danger : theme.accent }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function VerifiedField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  maxLength,
  autoCapitalize = 'sentences',
  error,
  hint,
  multiline = false,
  editable = true,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  error?: string;
  hint?: string;
  multiline?: boolean;
  editable?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        keyboardType={keyboardType}
        maxLength={maxLength}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        multiline={multiline}
        editable={editable}
        accessibilityLabel={label}
        style={[
          styles.input,
          multiline ? styles.inputMultiline : null,
          {
            color: theme.text,
            borderColor: error ? theme.danger : theme.border,
            backgroundColor: theme.input,
          },
        ]}
      />
      {error ? (
        <Text style={[styles.fieldHint, { color: theme.danger }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.fieldHint, { color: theme.textMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function VerifiedNote({
  text,
  icon = 'information-circle-outline',
}: {
  text: string;
  icon?: SettingsIcon;
}) {
  const theme = useTheme();
  return (
    <View style={styles.note}>
      <Ionicons name={icon} size={15} color={theme.textMuted} style={styles.noteIcon} />
      <Text style={[styles.noteText, { color: theme.textMuted }]}>{text}</Text>
    </View>
  );
}

/** A row with a check: white when done, red when the requirement is missing. */
export function CheckLine({
  title,
  body,
  ok,
  fixLabel,
  onFix,
}: {
  title: string;
  body: string;
  ok: boolean;
  fixLabel?: string;
  onFix?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.checkLine}>
      <Ionicons
        name={ok ? 'checkmark-circle' : 'close-circle'}
        size={19}
        color={ok ? theme.accent : theme.danger}
        style={styles.checkIcon}
      />
      <View style={styles.checkBody}>
        <Text style={[styles.checkTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.checkText, { color: theme.textMuted }]}>{body}</Text>
      </View>
      {!ok && fixLabel && onFix ? (
        <Pressable onPress={onFix} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Fix ${title}`}>
          <Text style={[styles.fix, { color: theme.accent }]}>{fixLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 19, fontWeight: '700' },
  headerSubtitle: { fontSize: 11, marginTop: 1 },
  headerRight: { width: 48, alignItems: 'flex-end', paddingRight: 10 },
  scroll: { paddingBottom: 44 },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  section: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
    marginHorizontal: 16,
    marginTop: 22,
    marginBottom: 8,
  },
  buttonWrap: { width: '100%' },
  button: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonLabel: { fontSize: 15, fontWeight: '700' },
  linkRow: { minHeight: 24, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600' },
  field: { marginBottom: 14 },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
  },
  inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
  fieldHint: { fontSize: 11, lineHeight: 16, marginTop: 5 },
  note: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 12 },
  noteIcon: { marginTop: 1 },
  noteText: { flex: 1, fontSize: 12, lineHeight: 17 },
  checkLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
  },
  checkIcon: { marginTop: 1 },
  checkBody: { flex: 1, minWidth: 0 },
  checkTitle: { fontSize: 14, fontWeight: '600' },
  checkText: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  fix: { fontSize: 13, fontWeight: '700', paddingTop: 2 },
});

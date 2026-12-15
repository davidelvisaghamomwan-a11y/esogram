/**
 * Settings UI kit.
 *
 * One place for the grouped list look from the brief:
 *   - 13px bold grey uppercase section titles;
 *   - white rows on a #F2F2F2 page;
 *   - 28px grey circle, title 16, subtitle 14, chevron right;
 *   - 48px touch targets and a grey press highlight.
 *
 * Screens never hardcode a colour: every value comes from
 * `useSettingsPalette()`.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Sheet } from '@/components/profile/ui';
import { useSettingsPalette, type SettingsPalette } from '@/lib/settingsTheme';
import type { SettingsIcon } from '@/lib/settingsData';
import { goBack } from '@/utils/navigation';
import { type as typeStyles } from '@/lib/typography';

/* -------------------------------------------------------------------------- */
/* Page + header                                                              */
/* -------------------------------------------------------------------------- */

export function SettingsScreen({
  title,
  subtitle,
  right,
  children,
  onBack,
  scroll = true,
  contentStyle,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
  onBack?: () => void;
  /** Off for screens with their own list. */
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const palette = useSettingsPalette();
  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: palette.background }]}
      edges={['top']}>
      <View
        style={[
          styles.header,
          { backgroundColor: palette.row, borderBottomColor: palette.border },
        ]}>
        <Pressable
          onPress={onBack ?? (() => goBack('/settings'))}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={4}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: palette.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.headerSubtitle, { color: palette.secondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View style={styles.headerRight}>{right}</View>
      </View>

      <KeyboardAvoidingView
        style={styles.fill}
        enabled
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        {scroll ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            contentContainerStyle={[styles.scrollContent, contentStyle, { paddingBottom: 40 }]}>
            {children}
          </ScrollView>
        ) : (
          <View style={styles.fill}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/* -------------------------------------------------------------------------- */
/* Groups                                                                     */
/* -------------------------------------------------------------------------- */

export function SectionHeader({ title }: { title: string }) {
  const palette = useSettingsPalette();
  return <Text style={[styles.section, { color: palette.secondary }]}>{title}</Text>;
}

/** White block of rows, with an optional grey note under it. */
export function SettingsGroup({
  children,
  footer,
  style,
}: {
  children: ReactNode;
  footer?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = useSettingsPalette();
  return (
    <View>
      <View
        style={[
          styles.group,
          { backgroundColor: palette.row, borderColor: palette.border },
          style,
        ]}>
        {children}
      </View>
      {footer ? (
        <Text style={[styles.groupFooter, { color: palette.secondary }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Rows                                                                       */
/* -------------------------------------------------------------------------- */

export function SettingsRow({
  title,
  subtitle,
  icon,
  iconColor,
  value,
  right,
  onPress,
  destructive = false,
  showChevron,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  icon?: SettingsIcon;
  iconColor?: string;
  value?: string;
  right?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  showChevron?: boolean;
  accessibilityLabel?: string;
}) {
  const palette = useSettingsPalette();
  const titleColor = destructive ? palette.danger : palette.text;
  const chevron = showChevron ?? Boolean(onPress);

  const content = (
    <>
      {icon ? (
        <View style={[styles.iconCircle, { backgroundColor: palette.iconBackground }]}>
          <Ionicons name={icon} size={17} color={iconColor ?? titleColor} />
        </View>
      ) : null}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: titleColor }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: palette.secondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[styles.rowValue, { color: palette.secondary }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {chevron && !right ? (
        <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
      ) : null}
    </>
  );

  // A row without an action is a plain View. A disabled Pressable would swallow
  // the taps of the small button on its right (Log out, View, Remove).
  if (!onPress) {
    return (
      <View
        style={[
          styles.row,
          { backgroundColor: palette.row, borderBottomColor: palette.border },
        ]}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? palette.pressed : palette.row,
          borderBottomColor: palette.border,
        },
      ]}>
      {content}
    </Pressable>
  );
}

export function SettingsToggleRow({
  title,
  subtitle,
  icon,
  value,
  onChange,
  disabled = false,
}: {
  title: string;
  subtitle?: string;
  icon?: SettingsIcon;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const palette = useSettingsPalette();
  return (
    <View
      style={[
        styles.row,
        { backgroundColor: palette.row, borderBottomColor: palette.border, opacity: disabled ? 0.5 : 1 },
      ]}>
      {icon ? (
        <View style={[styles.iconCircle, { backgroundColor: palette.iconBackground }]}>
          <Ionicons name={icon} size={17} color={palette.text} />
        </View>
      ) : null}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: palette.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: palette.secondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={title}
        trackColor={{ true: palette.accent, false: palette.border }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={palette.border}
      />
    </View>
  );
}

/** A row that opens a bottom sheet with one choice. */
export function SettingsPickerRow({
  title,
  subtitle,
  icon,
  value,
  valueLabel,
  options,
  onChange,
  sheetTitle,
}: {
  title: string;
  subtitle?: string;
  icon?: SettingsIcon;
  value: string;
  valueLabel?: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  sheetTitle?: string;
}) {
  const palette = useSettingsPalette();
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <>
      <SettingsRow
        title={title}
        subtitle={subtitle}
        icon={icon}
        value={valueLabel ?? current?.label ?? value}
        onPress={() => setOpen(true)}
        accessibilityLabel={`${title}: ${valueLabel ?? current?.label ?? value}`}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={sheetTitle ?? title}>
        {options.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => {
              onChange(option.value);
              setOpen(false);
            }}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            style={[styles.sheetRow, { borderBottomColor: palette.border }]}>
            <Text
              style={[
                styles.sheetLabel,
                { color: option.value === value ? palette.accent : palette.text },
              ]}>
              {option.label}
            </Text>
            {option.value === value ? (
              <Ionicons name="checkmark" size={20} color={palette.accent} />
            ) : null}
          </Pressable>
        ))}
      </Sheet>
    </>
  );
}

/** Radio-style row for the Theme and Language lists. */
export function SettingsChoiceRow({
  title,
  subtitle,
  selected,
  onPress,
  right,
}: {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  right?: ReactNode;
}) {
  const palette = useSettingsPalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? palette.pressed : palette.row, borderBottomColor: palette.border },
      ]}>
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: palette.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: palette.secondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
      {selected ? <Ionicons name="checkmark" size={22} color={palette.accent} /> : null}
    </Pressable>
  );
}

/** Avatar + handle + name, used by every people list. */
export function SettingsUserRow({
  avatar,
  username,
  name,
  subtitle,
  right,
  onPress,
}: {
  avatar?: string;
  username: string;
  name?: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
}) {
  const palette = useSettingsPalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={username}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed && onPress ? palette.pressed : palette.row, borderBottomColor: palette.border },
      ]}>
      {avatar ? (
        <Image source={{ uri: avatar }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, { backgroundColor: palette.iconBackground }]} />
      )}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
          {username}
        </Text>
        <Text style={[styles.rowSubtitle, { color: palette.secondary }]} numberOfLines={1}>
          {subtitle ?? name ?? ' '}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* Search, buttons, empty state                                               */
/* -------------------------------------------------------------------------- */

export function SettingsSearchField({
  value,
  onChangeText,
  placeholder = 'Search',
  autoFocus = false,
  onSubmit,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onSubmit?: () => void;
}) {
  const palette = useSettingsPalette();
  return (
    <View style={[styles.search, { backgroundColor: palette.input, borderColor: palette.border }]}>
      <Ionicons name="search" size={18} color={palette.secondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.secondary}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        accessibilityLabel={placeholder}
        style={[styles.searchInput, { color: palette.text }]}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}>
          <Ionicons name="close-circle" size={18} color={palette.secondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A pressable search bar that opens /settings/search. */
export function SettingsSearchLink({ onPress, label = 'Search settings' }: { onPress: () => void; label?: string }) {
  const palette = useSettingsPalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="search"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.searchLink,
        {
          backgroundColor: pressed ? palette.pressed : palette.input,
          borderColor: palette.border,
        },
      ]}>
      <Ionicons name="search" size={18} color={palette.secondary} />
      <Text style={[styles.searchLinkText, { color: palette.secondary }]}>{label}</Text>
    </Pressable>
  );
}

export function SettingsButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}) {
  const palette = useSettingsPalette();
  const background =
    variant === 'primary' ? palette.accent : variant === 'danger' ? palette.danger : palette.row;
  const border = variant === 'secondary' ? palette.border : background;
  const color = variant === 'secondary' ? palette.text : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: background,
          borderColor: border,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
      ]}>
      <Text style={[styles.buttonLabel, { color: color }]}>{label}</Text>
    </Pressable>
  );
}

export function SettingsNote({ text, icon = 'information-circle-outline' }: { text: string; icon?: SettingsIcon }) {
  const palette = useSettingsPalette();
  return (
    <View style={styles.note}>
      <Ionicons name={icon} size={16} color={palette.secondary} style={{ marginTop: 1 }} />
      <Text style={[styles.noteText, { color: palette.secondary }]}>{text}</Text>
    </View>
  );
}

export function SettingsEmpty({
  text,
  icon = 'file-tray-outline',
}: {
  text: string;
  icon?: SettingsIcon;
}) {
  const palette = useSettingsPalette();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={34} color={palette.secondary} />
      <Text style={[styles.emptyText, { color: palette.secondary }]}>{text}</Text>
    </View>
  );
}

/** Small blue or grey text on the right of a row. */
export function SettingsLinkText({ children }: { children: string }) {
  const palette = useSettingsPalette();
  return <Text style={[styles.linkText, { color: palette.accent }]}>{children}</Text>;
}

/** A small text action inside a row: Follow, Remove, Unblock. */
export function SettingsInlineButton({
  label,
  onPress,
  destructive = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  accessibilityLabel?: string;
}) {
  const palette = useSettingsPalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={8}>
      <Text style={[styles.linkText, { color: destructive ? palette.danger : palette.accent }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function settingsPaletteStyles(palette: SettingsPalette) {
  return {
    row: { backgroundColor: palette.row },
    text: { color: palette.text },
  };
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
  headerTitle: { ...typeStyles.h3, fontSize: 20 },
  headerSubtitle: { ...typeStyles.caption, fontSize: 11, marginTop: 1 },
  headerRight: { width: 76, alignItems: 'flex-end', paddingRight: 12 },
  scrollContent: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingBottom: 44,
  },
  section: {
    ...typeStyles.overline,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
    paddingHorizontal: 16,
    paddingTop: 22,
    paddingBottom: 8,
  },
  // The last row's own bottom border closes the group, so no double line.
  group: { borderTopWidth: StyleSheet.hairlineWidth },
  groupFooter: {
    ...typeStyles.caption,
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(219, 219, 219, 0.55)',
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { ...typeStyles.bodyStrong, fontSize: 16, lineHeight: 20 },
  rowSubtitle: { ...typeStyles.caption, fontSize: 13, lineHeight: 18, marginTop: 2 },
  rowValue: { ...typeStyles.bodyStrong, fontSize: 14, maxWidth: '42%' },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { ...typeStyles.body, flex: 1, paddingVertical: 8 },
  searchLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 2,
    paddingHorizontal: 12,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchLinkText: { ...typeStyles.body },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  sheetLabel: { ...typeStyles.bodyStrong, fontSize: 16 },
  button: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: { ...typeStyles.button, fontSize: 14 },
  note: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  noteText: { ...typeStyles.caption, flex: 1, lineHeight: 17 },
  empty: { alignItems: 'center', paddingVertical: 48, gap: 10, paddingHorizontal: 24 },
  emptyText: { ...typeStyles.body, textAlign: 'center', lineHeight: 20 },
  linkText: { ...typeStyles.button, fontSize: 14 },
});

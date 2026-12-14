/**
 * A dense list row: leading icon or avatar, title, second line, trailing value
 * or chevron. One row for every settings, card, shipping and people list in
 * the spec screens, so they all have the same height and rhythm.
 */
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { BORDER, PRESSED_OPACITY, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

type Props = {
  title: string;
  subtitle?: string;
  /** A small line under the title, dimmer than `subtitle`. */
  detail?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  avatar?: string;
  /** Right-hand content. Falls back to a chevron when `onPress` is set. */
  right?: ReactNode;
  onPress?: () => void;
  selected?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  /** Draw a divider under the row. */
  divider?: boolean;
  accessibilityLabel?: string;
};

export function ListRow({
  title,
  subtitle,
  detail,
  icon,
  iconColor,
  avatar,
  right,
  onPress,
  selected = false,
  disabled = false,
  destructive = false,
  divider = true,
  accessibilityLabel,
}: Props) {
  const theme = useTheme();
  const titleColor = destructive ? theme.danger : theme.text;

  const body = (
    <>
      {avatar ? (
        <Image source={{ uri: avatar }} style={[styles.avatar, { backgroundColor: theme.surfaceAlt }]} />
      ) : null}
      {icon ? (
        <View style={[styles.iconCircle, { backgroundColor: theme.surfaceAlt }]}>
          <Ionicons name={icon} size={18} color={iconColor ?? theme.text} />
        </View>
      ) : null}

      <View style={styles.body}>
        <Text style={[type.label, { color: titleColor }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        {detail ? (
          <Text style={[type.caption, { color: theme.textMuted, opacity: 0.85 }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>

      {right ??
        (selected ? (
          <Ionicons name="checkmark" size={22} color={theme.accent} />
        ) : onPress ? (
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        ) : null)}
    </>
  );

  const skin = [
    styles.row,
    divider ? { borderBottomColor: theme.border, borderBottomWidth: BORDER.hairline } : null,
    disabled ? { opacity: 0.45 } : null,
  ];

  if (!onPress || disabled) {
    return (
      <View style={skin} accessibilityLabel={accessibilityLabel ?? title}>
        {body}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => [
        ...skin,
        { backgroundColor: pressed ? theme.surfaceAlt : 'transparent', opacity: pressed ? PRESSED_OPACITY : 1 },
      ]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    minHeight: SPACE.giant,
    paddingVertical: SPACE.md,
    paddingHorizontal: SPACE.lg,
  },
  body: { flex: 1, gap: SPACE.xxs },
  iconCircle: {
    width: SPACE.xxxl - 4,
    height: SPACE.xxxl - 4,
    borderRadius: (SPACE.xxxl - 4) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
});

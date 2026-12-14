/**
 * The top bar for the spec screens.
 *
 * Leading back arrow, a centred title with an optional second line, and up to
 * two trailing actions. It draws its own safe-area top padding, so a screen
 * never adds one. Colours come from the theme only.
 */
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

export type HeaderAction = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
};

type Props = {
  title: string;
  subtitle?: string;
  /** A text action instead of an icon, e.g. "Done". */
  textAction?: { label: string; onPress: () => void; disabled?: boolean };
  actions?: HeaderAction[];
  onBack?: () => void;
  /** Hide the back arrow for a root screen. */
  hideBack?: boolean;
  /** Draw a hairline under the bar. */
  bordered?: boolean;
  /** A centred progress track under the bar, 0 to 1. */
  progress?: number;
  left?: ReactNode;
};

export function AppHeader({
  title,
  subtitle,
  textAction,
  actions = [],
  onBack,
  hideBack = false,
  bordered = true,
  progress,
  left,
}: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        { paddingTop: insets.top, backgroundColor: theme.background },
        bordered ? { borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth } : null,
      ]}>
      <View style={styles.bar}>
        <View style={styles.side}>
          {left ??
            (hideBack ? null : (
              <Pressable
                onPress={onBack ?? (() => goBack())}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={styles.iconButton}
                hitSlop={4}>
                <Ionicons name="chevron-back" size={26} color={theme.text} />
              </Pressable>
            ))}
        </View>

        <View style={styles.center}>
          <Text style={[type.h3, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={[styles.side, styles.sideRight]}>
          {textAction ? (
            <Pressable
              onPress={textAction.disabled ? undefined : textAction.onPress}
              disabled={textAction.disabled}
              accessibilityRole="button"
              accessibilityLabel={textAction.label}
              accessibilityState={{ disabled: textAction.disabled }}
              hitSlop={6}
              style={styles.textAction}>
              <Text
                style={[
                  type.button,
                  { color: textAction.disabled ? theme.textMuted : theme.accent },
                ]}>
                {textAction.label}
              </Text>
            </Pressable>
          ) : null}
          {actions.map((action) => (
            <Pressable
              key={action.label}
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={styles.iconButton}
              hitSlop={4}>
              <Ionicons name={action.icon} size={22} color={theme.text} />
            </Pressable>
          ))}
        </View>
      </View>

      {typeof progress === 'number' ? (
        <View style={[styles.track, { backgroundColor: theme.surfaceAlt }]}>
          <View
            style={[
              styles.fill,
              {
                backgroundColor: theme.accent,
                width: `${Math.min(100, Math.max(0, progress * 100))}%`,
              },
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACE.xs,
  },
  side: { minWidth: 76, flexDirection: 'row', alignItems: 'center' },
  sideRight: { justifyContent: 'flex-end', gap: SPACE.xxs },
  center: { flex: 1, alignItems: 'center', gap: 1 },
  iconButton: { width: SPACE.giant, height: SPACE.giant, alignItems: 'center', justifyContent: 'center' },
  textAction: { minHeight: SPACE.giant, justifyContent: 'center', paddingHorizontal: SPACE.sm },
  track: { height: 2, width: '100%' },
  fill: { height: 2 },
});

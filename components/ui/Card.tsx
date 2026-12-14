/**
 * The card and the badge.
 *
 * A card is a surface with a hairline border and a low shadow. It can be a
 * plain container or a pressable row; a pressed card dims and a hovered card
 * lifts to `surfaceAlt`.
 *
 * A badge is a small pill for a state: neutral, accent, success, warning or
 * danger. The fill is the soft colour and the text is the strong one, so the
 * pair stays readable in both themes.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { BORDER, ELEVATION, PRESSED_OPACITY, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

type CardProps = {
  children: ReactNode;
  onPress?: () => void;
  /** `flat` drops the shadow for a card inside a list. */
  flat?: boolean;
  padding?: number;
  style?: ViewStyle;
  accessibilityLabel?: string;
};

export function Card({ children, onPress, flat = false, padding = SPACE.lg, style, accessibilityLabel }: CardProps) {
  const theme = useTheme();
  const skin = [
    styles.card,
    {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      padding,
      borderRadius: RADIUS.lg,
    },
    flat ? null : ELEVATION.low,
    style,
  ];

  if (!onPress) return <View style={skin}>{children}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={(state) => {
        const web = state as { hovered?: boolean };
        return [
          ...skin,
          state.pressed ? { opacity: PRESSED_OPACITY } : null,
          web.hovered ? { backgroundColor: theme.surfaceAlt } : null,
        ];
      }}>
      {children}
    </Pressable>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const theme = useTheme();
  const skin = {
    neutral: { background: theme.surfaceAlt, text: theme.textMuted },
    accent: { background: theme.accentSoft, text: theme.accent },
    success: { background: theme.successSoft, text: theme.success },
    warning: { background: theme.warningSoft, text: theme.warning },
    danger: { background: theme.danger, text: theme.onAccent },
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: skin.background }]}>
      <Text style={[type.overline, { color: skin.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: BORDER.hairline, gap: SPACE.sm },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACE.sm,
    paddingVertical: SPACE.xxs,
  },
});

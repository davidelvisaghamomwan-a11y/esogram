/**
 * The button.
 *
 * Four variants (primary, secondary, ghost, danger), three sizes, an optional
 * leading icon, a loading state and a disabled state. Every state is styled:
 * default, pressed, hovered and focused on the web, and disabled.
 *
 * The focus ring is a 2 px outline in `theme.focus`, so a keyboard user can
 * see where they are.
 */
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { BORDER, PRESSED_OPACITY, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Ionicons name, drawn before the label. */
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  /** Stretch to the width of the parent. */
  fullWidth?: boolean;
  accessibilityLabel?: string;
  style?: ViewStyle;
};

const HEIGHT: Record<ButtonSize, number> = { sm: 36, md: 44, lg: 52 };
const PADDING: Record<ButtonSize, number> = { sm: SPACE.md, md: SPACE.lg, lg: SPACE.xl };

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled = false,
  loading = false,
  fullWidth = false,
  accessibilityLabel,
  style,
}: Props) {
  const theme = useTheme();
  const off = disabled || loading;

  const skin = {
    primary: { background: theme.accent, border: theme.accent, text: theme.onAccent },
    secondary: { background: theme.surface, border: theme.border, text: theme.text },
    ghost: { background: 'transparent', border: 'transparent', text: theme.accent },
    danger: { background: theme.danger, border: theme.danger, text: theme.onAccent },
  }[variant];

  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy: loading }}
      style={(state) => {
        const web = state as { hovered?: boolean; focused?: boolean };
        return [
          styles.base,
          {
            minHeight: HEIGHT[size],
            paddingHorizontal: PADDING[size],
            borderRadius: RADIUS.pill,
            backgroundColor: skin.background,
            borderColor: web.focused ? theme.focus : skin.border,
            borderWidth: web.focused ? BORDER.focus : BORDER.thin,
            opacity: off ? 0.45 : state.pressed ? PRESSED_OPACITY : 1,
          },
          web.hovered && !off ? { backgroundColor: variant === 'ghost' ? theme.accentSoft : skin.background } : null,
          fullWidth ? styles.full : null,
          style,
        ];
      }}>
      {loading ? (
        <ActivityIndicator size="small" color={skin.text} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={skin.text} /> : null}
          <Text
            numberOfLines={1}
            style={[
              type.button,
              { color: skin.text, fontSize: size === 'sm' ? 13 : size === 'lg' ? 16 : 15 },
            ]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  full: { alignSelf: 'stretch' },
});

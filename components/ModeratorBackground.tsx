import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme, type ThemeColors } from '@/lib/theme';

export type ModeratorBackgroundVariant = 'aurora' | 'lavender' | 'mint' | 'sunset';

/**
 * The moderator background in use. Mockup of every choice:
 * designs/moderator-backgrounds.html. Change this one word to switch all
 * moderator screens: 'aurora' | 'lavender' | 'mint' | 'sunset'.
 */
export const MODERATOR_BACKGROUND: ModeratorBackgroundVariant = 'aurora';

type GlowKey = 'accent' | 'gradientPurple' | 'gradientPink' | 'gradientOrange' | 'success';

const VARIANTS: Record<ModeratorBackgroundVariant, { glow: GlowKey; glowTwo: GlowKey }> = {
  aurora: { glow: 'accent', glowTwo: 'gradientPurple' },
  lavender: { glow: 'gradientPurple', glowTwo: 'gradientPink' },
  mint: { glow: 'success', glowTwo: 'accent' },
  sunset: { glow: 'gradientOrange', glowTwo: 'gradientPink' },
};

/** Adds alpha to a theme hex colour. Other formats stay unchanged. */
function withAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return color;
  const raw = match[1].length === 3 ? match[1].split('').map((part) => part + part).join('') : match[1];
  const red = parseInt(raw.slice(0, 2), 16);
  const green = parseInt(raw.slice(2, 4), 16);
  const blue = parseInt(raw.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/**
 * Soft gradient behind every moderator screen. The colours come from the
 * saved account theme, so Light and Dark both stay readable and no screen
 * stores its own colours.
 */
export function ModeratorBackground({
  variant = MODERATOR_BACKGROUND,
  fullHeight = false,
}: {
  variant?: ModeratorBackgroundVariant;
  /** Cover the whole screen instead of the top 55%. Moderator screens keep the default. */
  fullHeight?: boolean;
}) {
  const theme: ThemeColors = useTheme();
  const { glow, glowTwo } = VARIANTS[variant];
  const first = theme[glow];
  const second = theme[glowTwo];
  const base = theme.background;
  const strong = theme.isDark ? 0.34 : 0.16;
  const soft = theme.isDark ? 0.2 : 0.09;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[withAlpha(first, strong), withAlpha(second, soft), base, base]}
        locations={[0, 0.42, 0.78, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[withAlpha(second, soft), withAlpha(second, 0), base]}
        locations={[0, 0.55, 1]}
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={fullHeight ? styles.veilFull : styles.veil}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  veil: { position: 'absolute', left: 0, right: 0, top: 0, height: '55%' },
  veilFull: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
});

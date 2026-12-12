/**
 * The centred column that every feed, profile and settings page uses.
 *
 * - The width is `100%` up to `maxWidth`, then it stops and centres. This is
 *   why an iPad shows one readable column instead of a stretched photo.
 * - SafeAreaView accounts for the notch / Dynamic Island, gesture bar, and
 *   landscape cutouts on all four edges. Set `safeTop={false}` when the screen
 *   has its own header inside; horizontal safe areas are always respected.
 * - The background fills the full window; only the content column is narrow, so
 *   the side area on a tablet is the same colour as the page.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsive } from '@/hooks/useResponsive';

export function ResponsiveContainer({
  children,
  maxWidth,
  background,
  safeTop = true,
  safeBottom = true,
  padded = false,
  style,
}: {
  children: ReactNode;
  /** Default: the feed width (600). Direct passes 1000. */
  maxWidth?: number;
  background?: string;
  safeTop?: boolean;
  safeBottom?: boolean;
  /** 16 px on a phone, 20 px on a large phone, 24 px on a tablet. */
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { maxWidth: contentMax, width, insets } = useResponsive();
  const limit = maxWidth ?? contentMax;
  // Left/right are deliberately unconditional: landscape phones and tablets
  // can have cutouts or rounded-corner insets even when top/bottom are disabled.
  const edges: ('top' | 'bottom' | 'left' | 'right')[] = [
    'left',
    'right',
    ...(safeTop ? (['top'] as const) : []),
    ...(safeBottom ? (['bottom'] as const) : []),
  ];

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.screen, background ? { backgroundColor: background } : null]}>
      <View
        style={[
          styles.column,
          { maxWidth: limit },
          padded ? { paddingHorizontal: width >= 600 ? 24 : width > 430 ? 20 : 16 } : null,
          style,
        ]}>
        {children}
      </View>
      {/* Side gutters stay part of the page colour, never a white strip on black. */}
      {background ? <View pointerEvents="none" style={[styles.filler, { backgroundColor: background }]} /> : null}
      <View style={{ height: safeBottom ? 0 : insets.bottom }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  column: { flex: 1, width: '100%', alignSelf: 'center' },
  filler: { ...StyleSheet.absoluteFillObject, zIndex: -1 },
});

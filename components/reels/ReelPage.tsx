/**
 * The dark shell every Reels sub-screen uses (likes, share, report, audio,
 * effects, saved).
 *
 * Reels are black even when the app is in light mode, so the pages a reel
 * opens stay black: no white flash between the player and the page.
 */
import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { goBack } from '@/utils/navigation';

/** The Reels palette. Kept together so every sub-screen matches the player. */
export const REEL_COLORS = {
  background: '#000000',
  surface: '#121212',
  elevated: '#1E1E1E',
  border: '#262626',
  text: '#FFFFFF',
  muted: '#D3D3D3',
  accent: '#0095F6',
  danger: '#FF3040',
  input: '#262626',
};

export function ReelPage({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={[styles.page, { backgroundColor: REEL_COLORS.background }]} edges={['top']}>
      {children}
    </SafeAreaView>
  );
}

export function ReelPageHeader({
  title,
  subtitle,
  right,
  fallback = '/reels',
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  fallback?: string;
}) {
  return (
    <View style={[styles.header, { borderBottomColor: REEL_COLORS.border }]}>
      <Pressable
        onPress={() => goBack(fallback)}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={27} color={REEL_COLORS.text} />
      </Pressable>
      <View style={styles.center}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.iconButton, styles.right]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  right: { justifyContent: 'flex-end' },
  center: { flex: 1, alignItems: 'center' },
  title: { color: REEL_COLORS.text, fontSize: 16, fontWeight: '700' },
  subtitle: { color: REEL_COLORS.muted, fontSize: 11, marginTop: 1 },
});

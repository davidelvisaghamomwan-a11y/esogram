/**
 * Profile tabs (Grid | Reels | Tagged).
 *
 * Active tab: black icon and a black underline. Inactive: grey. The parent keeps
 * the active tab in its own state and in the URL (`?tab=`), so a tab is also a
 * shareable deep link.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';

export type ProfileTabKey = 'posts' | 'reels' | 'tagged';

const TABS: { key: ProfileTabKey; label: string; icon: keyof typeof Ionicons.glyphMap; activeIcon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'posts', label: 'Posts', icon: 'grid-outline', activeIcon: 'grid' },
  { key: 'reels', label: 'Reels', icon: 'play-outline', activeIcon: 'play' },
  { key: 'tagged', label: 'Tagged', icon: 'person-outline', activeIcon: 'person' },
];

export function ProfileTabs({
  active,
  onChange,
}: {
  active: ProfileTabKey;
  onChange: (tab: ProfileTabKey) => void;
}) {
  const theme = useTheme();

  return (
    <View
      style={[styles.bar, { backgroundColor: theme.background, borderTopColor: theme.border }]}
      accessibilityRole="tablist">
      {TABS.map((item) => {
        const isActive = active === item.key;
        const color = isActive ? theme.text : theme.textMuted;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: isActive }}>
            <Ionicons name={isActive ? item.activeIcon : item.icon} size={24} color={color} />
            <Text style={[styles.label, { color }]}>{item.label}</Text>
            <View style={[styles.underline, { backgroundColor: isActive ? theme.text : 'transparent' }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tab: { flex: 1, alignItems: 'center', paddingTop: 10 },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 3,
  },
  underline: { height: 2, width: '100%', marginTop: 7 },
});

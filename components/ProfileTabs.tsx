/**
 * Profile tabs (Grid | Reels | Tagged).
 *
 * Icons only, like the reference: a grid, a reel and the tag-in-a-frame mark.
 * The active tab is the theme text colour with a 2 px underline; the other tabs
 * are muted. The parent keeps the active tab in its own state and in the URL
 * (`?tab=`), so a tab is also a shareable deep link.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { selectionHaptic } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';

export type ProfileTabKey = 'posts' | 'reels' | 'tagged' | 'reposts';

const TABS: {
  key: ProfileTabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'posts', label: 'Photos', icon: 'grid-outline' },
  { key: 'reels', label: 'Reels', icon: 'film-outline' },
  { key: 'tagged', label: 'Tagged', icon: 'person-circle-outline' },
  { key: 'reposts', label: 'Reposts', icon: 'repeat' },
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
            onPress={() => {
              if (!isActive) selectionHaptic();
              onChange(item.key);
            }}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: isActive }}>
            <View style={styles.icon}>
              <Ionicons name={item.icon} size={26} color={color} />
            </View>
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
  // 48 tall, so the icon row is the same height on every phone.
  tab: { flex: 1, alignItems: 'center', minHeight: 48 },
  icon: { height: 46, alignItems: 'center', justifyContent: 'center' },
  underline: { height: 2, width: '100%' },
});

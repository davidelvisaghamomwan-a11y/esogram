/**
 * The five Search tabs: Top, Accounts, Audio, Tags, Places.
 *
 * 40 px tall, 14 px label, a 2 px black underline on the active tab. The row
 * scrolls sideways on a narrow phone, so "Places" is never cut off.
 *
 * The selected tab also lives in the URL (`/explore/search?tab=tags`), so a
 * shared link and a tab tap open the same answer.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useExplorePalette } from '@/lib/exploreTheme';

export type DiscoverTab = 'top' | 'accounts' | 'audio' | 'tags' | 'places';

export const DISCOVER_TABS: { id: DiscoverTab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'audio', label: 'Audio' },
  { id: 'tags', label: 'Tags' },
  { id: 'places', label: 'Places' },
];

export function isDiscoverTab(value: unknown): value is DiscoverTab {
  return typeof value === 'string' && DISCOVER_TABS.some((tab) => tab.id === value);
}

export function SearchTabs({
  active,
  onSelect,
}: {
  active: DiscoverTab;
  onSelect: (tab: DiscoverTab) => void;
}) {
  const palette = useExplorePalette();
  return (
    <View style={[styles.wrap, { borderBottomColor: palette.border }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.row}>
        {DISCOVER_TABS.map((tab) => {
          const selected = tab.id === active;
          return (
            <Pressable
              key={tab.id}
              onPress={() => onSelect(tab.id)}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${tab.label} results`}>
              <Text
                style={[
                  styles.label,
                  { color: selected ? palette.text : palette.secondary },
                  selected ? styles.labelActive : null,
                ]}>
                {tab.label}
              </Text>
              <View
                style={[
                  styles.underline,
                  { backgroundColor: selected ? palette.text : 'transparent' },
                ]}
              />
            </Pressable>
          );
        })}
        <View style={styles.spacer}>
          <Ionicons name="funnel-outline" size={16} color={palette.secondary} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: { alignItems: 'stretch', paddingHorizontal: 2 },
  tab: {
    minHeight: 40,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  label: { fontSize: 14, paddingBottom: 9 },
  labelActive: { fontWeight: '700' },
  underline: { height: 2, width: '100%', borderRadius: 1 },
  spacer: { flex: 1, minWidth: 40, alignItems: 'center', justifyContent: 'center' },
});

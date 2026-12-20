/**
 * The six Search tabs: Top, Accounts, Hashtags, Places, Reels, Audio.
 *
 * The selected tab is a white pill with a black underline inside it; the others
 * are grey pills. The row scrolls sideways on a narrow phone, so "Hashtags" and
 * "Audio" are never cut off.
 *
 * The tab id stays `tags`, because `?tab=tags` links are already shared; the
 * label is what the person reads, and that says Hashtags. `audio` stays last so
 * the footer keeps its place at the end of the row.
 */
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { selectionHaptic } from '@/lib/haptics';
import { useExplorePalette } from '@/lib/exploreTheme';

export type DiscoverTab = 'top' | 'accounts' | 'audio' | 'tags' | 'places' | 'reels';

export const DISCOVER_TABS: { id: DiscoverTab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'tags', label: 'Hashtags' },
  { id: 'places', label: 'Places' },
  { id: 'reels', label: 'Reels' },
  { id: 'audio', label: 'Audio' },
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
              onPress={() => {
                if (!selected) selectionHaptic();
                onSelect(tab.id);
              }}
              style={[
                styles.tab,
                { backgroundColor: selected ? palette.background : palette.searchBg },
                selected ? { borderColor: palette.border } : null,
              ]}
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
  row: { alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
  tab: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 15, fontWeight: '600' },
  labelActive: { fontWeight: '700' },
  underline: { height: 2, width: '74%', borderRadius: 1, marginTop: 3, marginBottom: 1 },
  spacer: { minWidth: 36, alignItems: 'center', justifyContent: 'center' },
});

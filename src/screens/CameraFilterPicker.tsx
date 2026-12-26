import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { BackHandler, I18nManager, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { filterPickerLayout } from '@/lib/filterPickerLayout';
import { filterPickerStrings, useLanguage } from '@/lib/i18n';
import type { OnlineFilter } from '@/lib/onlineFilters';
import { FILTER_PRESETS, FILTER_SECTIONS } from '../data/editorPresets';
import type { FilterName } from '../types/create';
import { OnlineFiltersPanel } from './TikTokStyleEditor/OnlineFiltersPanel';

const presets = new Map(FILTER_PRESETS.map((preset) => [preset.name, preset]));
const hitSlop = { top: 8, bottom: 8, left: 6, right: 6 };
type Category = number | 'online';

export default function CameraFilterPicker({
  selected,
  selectedOnlineId,
  onSelect,
  onSelectOnline,
  onClearOnline,
  onClose,
}: {
  selected: FilterName | null;
  selectedOnlineId?: string;
  onSelect: (name: FilterName) => void;
  onSelectOnline: (filter: OnlineFilter, lutText: string) => void;
  onClearOnline: () => void;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const labels = filterPickerStrings(language.code);
  const rtl = I18nManager.isRTL || language.code === 'ar';
  const { cardWidth, bottomPadding } = filterPickerLayout(width, height, insets.top, insets.bottom);
  const [category, setCategory] = useState<Category>(() => selectedOnlineId
    ? 'online'
    : Math.max(0, FILTER_SECTIONS.findIndex(({ names }) => names.includes(selected ?? 'Normal'))));
  const builtInSelected = selectedOnlineId ? null : selected;
  const names: FilterName[] = category === 'online'
    ? []
    : ['Normal', ...FILTER_SECTIONS[category].names.filter((name) => name !== 'Fisheye')];

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => subscription.remove();
  }, [onClose]);

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close camera filters" />
      <View style={[styles.dock, { paddingBottom: bottomPadding }]}>
        <View style={styles.header}>
          <ScrollView style={styles.categoryScroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.tabs, rtl && styles.rtl]}>
            {FILTER_SECTIONS.map((section, index) => (
              <Pressable key={section.tab} style={[styles.tab, category === index && styles.tabActive]}
                accessibilityRole="tab" accessibilityState={{ selected: category === index }}
                hitSlop={hitSlop} onPress={() => setCategory(index)}>
                <Text style={[styles.tabText, category === index && styles.selected]}>{labels.tabs[index]}</Text>
              </Pressable>
            ))}
            <Pressable style={[styles.tab, category === 'online' && styles.tabActive]}
              accessibilityRole="tab" accessibilityLabel="Online Filters"
              accessibilityState={{ selected: category === 'online' }}
              hitSlop={hitSlop} onPress={() => setCategory('online')}>
              <Text style={[styles.tabText, category === 'online' && styles.selected]}>Online Filters</Text>
            </Pressable>
          </ScrollView>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Done with camera filters"
            hitSlop={hitSlop} style={styles.done}>
            <Ionicons name="checkmark" size={25} color="white" />
          </Pressable>
        </View>
        {category === 'online' ? (
          <OnlineFiltersPanel
            selectedId={selectedOnlineId}
            intensity={100}
            onSelect={onSelectOnline}
            onClear={onClearOnline}
          />
        ) : (
          <ScrollView key={category} horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.cards, rtl && styles.rtl]}>
            {names.map((name) => {
              const preset = presets.get(name);
              const label = name === 'Normal' ? labels.none : preset?.label ?? name;
              return (
                <Pressable key={name} style={{ width: cardWidth }} hitSlop={hitSlop}
                  accessibilityRole="button" accessibilityLabel={label}
                  accessibilityState={{ selected: name === builtInSelected }} onPress={() => onSelect(name)}>
                  <View style={[styles.swatch, {
                    backgroundColor: preset?.tint === 'transparent' || !preset ? '#3C3C3C' : preset.tint,
                  }, name === builtInSelected && styles.swatchActive]}>
                    <Ionicons name={name === 'Normal' ? 'ban-outline' : 'color-filter-outline'} size={26} color="white" />
                  </View>
                  <Text style={[styles.label, name === builtInSelected && styles.selected]} numberOfLines={1}>{label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 30, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  dock: { backgroundColor: '#1E1E1E', paddingHorizontal: 12, paddingTop: 10, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  header: { flexDirection: 'row', gap: 8 },
  categoryScroll: { flex: 1 },
  done: { width: 44, alignItems: 'center', justifyContent: 'center' },
  tabs: { gap: 20, height: 44 },
  tab: { justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: '#FFFFFF' },
  tabText: { color: 'rgba(255,255,255,0.65)', fontSize: 15, fontWeight: '600' },
  cards: { gap: 10, paddingTop: 8 },
  rtl: { direction: 'rtl' },
  swatch: { height: 60, borderRadius: 10, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatchActive: { borderColor: '#FFFFFF' },
  label: { color: 'rgba(255,255,255,0.75)', fontSize: 12, textAlign: 'center', marginTop: 6 },
  selected: { color: '#FFFFFF' },
});

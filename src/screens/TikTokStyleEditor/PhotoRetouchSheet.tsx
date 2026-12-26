import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { DEFAULT_PHOTO_RETOUCH, PHOTO_RETOUCH_KEYS, normalizePhotoRetouch, type PhotoRetouch } from '@/lib/media/photoRetouch';

type RetouchKey = keyof PhotoRetouch;
type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { key: RetouchKey; label: string; icon: IconName }[] = [
  { key: 'smooth', label: 'Smooth', icon: 'water-outline' },
  { key: 'clearance', label: 'Clearance', icon: 'sparkles-outline' },
  { key: 'contrast', label: 'Contrast', icon: 'contrast-outline' },
  { key: 'tooth', label: 'Tooth', icon: 'happy-outline' },
  { key: 'foundation', label: 'Foundation', icon: 'person-circle-outline' },
];

/** Dark bottom panel with round category tabs, like the TikTok Retouch filter. */
export function PhotoRetouchSheet({ value, onChange, onInteractionChange, onClose }: {
  value?: PhotoRetouch;
  onChange: (value: PhotoRetouch) => void;
  onInteractionChange?: (active: boolean) => void;
  onClose: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const current = normalizePhotoRetouch(value);
  const [activeKey, setActiveKey] = useState<RetouchKey>('smooth');
  const active = TABS.find((tab) => tab.key === activeKey) ?? TABS[0];
  const changed = PHOTO_RETOUCH_KEYS.some((key) => current[key] !== 0);
  const update = (key: RetouchKey, amount: number) => onChange(normalizePhotoRetouch({ ...current, [key]: amount }));
  return (
    <View style={styles.backdrop} pointerEvents="box-none">
      <Pressable style={styles.dismiss} accessibilityRole="button" accessibilityLabel="Close Retouch" onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: Math.max(bottom, 12) + 8 }]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close Retouch" onPress={onClose} style={styles.iconButton}>
            <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>Retouch</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Reset retouch" disabled={!changed}
            accessibilityState={{ disabled: !changed }} onPress={() => onChange(DEFAULT_PHOTO_RETOUCH)}
            style={[styles.iconButton, !changed && styles.disabled]}>
            <Ionicons name="refresh" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={styles.valueRow}>
          <Text style={styles.activeLabel}>{active.label}</Text>
          <Text style={styles.value}>{current[activeKey]}</Text>
        </View>
        <CustomSlider label={`${active.label} strength`} value={current[activeKey]} min={0} max={100} step={1}
          trackColor="rgba(255,255,255,0.25)" fillColor="#FFFFFF" thumbColor="#FFFFFF"
          onInteractionChange={onInteractionChange}
          onChange={(amount) => update(activeKey, amount)} onChangeEnd={(amount) => update(activeKey, amount)} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map((tab) => {
            const selected = tab.key === activeKey;
            return (
              <Pressable key={tab.key} accessibilityRole="button" accessibilityLabel={tab.label}
                accessibilityState={{ selected }} onPress={() => setActiveKey(tab.key)} style={styles.tab}>
                <View style={[styles.tabIcon, selected && styles.tabIconSelected]}>
                  <Ionicons name={tab.icon} size={24} color="#FFFFFF" />
                </View>
                <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 8, justifyContent: 'flex-end' },
  dismiss: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.12)' },
  sheet: {
    backgroundColor: 'rgba(14,14,14,0.82)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.35 },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  valueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 4 },
  activeLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  value: { color: 'rgba(255,255,255,0.8)', fontSize: 14, fontVariant: ['tabular-nums'] },
  tabs: { gap: 10, paddingHorizontal: 4, paddingTop: 10, paddingBottom: 2 },
  tab: { alignItems: 'center', width: 64, gap: 5 },
  tabIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconSelected: { borderColor: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.26)' },
  tabLabel: { color: 'rgba(255,255,255,0.78)', fontSize: 12 },
  tabLabelSelected: { color: '#FFFFFF', fontWeight: '700' },
});

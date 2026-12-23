/**
 * Camera effects strip and bottom sheet picker.
 *
 * Self-contained dark UI for the camera screen: a horizontal circle strip, an
 * "All effects" pill, and a 58%-height modal with search, category tabs and a
 * 4-column grid.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EffectItem } from '@/src/lib/effects';

type Props = {
  effects: EffectItem[];
  selectedId: string | null;
  onSelect: (effect: EffectItem | null) => void;
  onToggleSave?: (id: string) => void;
};

type CategoryTab = 'Trending' | 'Beauty' | 'Color' | 'Saved';

const CATEGORY_TABS: CategoryTab[] = ['Trending', 'Beauty', 'Color', 'Saved'];

export function CameraEffectsUI({ effects, selectedId, onSelect, onToggleSave }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<CategoryTab>('Trending');

  const activeEffect = useMemo(
    () => effects.find((effect) => effect.id === selectedId) ?? null,
    [effects, selectedId],
  );

  const visibleEffects = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return effects.filter((effect) => {
      if (tab === 'Saved' && !effect.is_saved) return false;
      if (tab !== 'Trending' && tab !== 'Saved' && effect.category.toLowerCase() !== tab.toLowerCase()) return false;
      if (!needle) return true;
      return `${effect.name} ${effect.creator_handle}`.toLowerCase().includes(needle);
    });
  }, [effects, query, tab]);

  const choose = (effect: EffectItem | null) => {
    onSelect(effect);
    if (sheetOpen) setSheetOpen(false);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripContent}
        style={styles.strip}>
        <Pressable
          onPress={() => choose(null)}
          style={[styles.circle, selectedId === null && styles.circleSelected]}
          accessibilityRole="button"
          accessibilityLabel="No effect"
          accessibilityState={{ selected: selectedId === null }}>
          <Text style={styles.noneGlyph}>⊘</Text>
        </Pressable>
        {effects.map((effect) => {
          const selected = effect.id === selectedId;
          return (
            <Pressable
              key={effect.id}
              onPress={() => choose(effect)}
              style={[styles.circle, styles.imageCircle, selected && styles.circleSelected]}
              accessibilityRole="button"
              accessibilityLabel={`${effect.name} effect`}
              accessibilityState={{ selected }}>
              <Image
                source={effect.thumbnail_url ? { uri: effect.thumbnail_url } : undefined}
                style={styles.circleImage}
                contentFit="cover"
                transition={120}
              />
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        onPress={() => setSheetOpen(true)}
        style={styles.allPill}
        accessibilityRole="button"
        accessibilityLabel="Open all effects">
        <Text style={styles.allPillText}>✦ All effects</Text>
      </Pressable>

      <Modal
        visible={sheetOpen}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={() => setSheetOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setSheetOpen(false)}
            accessibilityLabel="Close effects sheet"
          />
          <View style={[styles.sheet, { height: Math.round(height * 0.58) + insets.bottom }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {activeEffect?.name ?? 'Effects'}
              </Text>
              <View style={styles.sheetHeaderActions}>
                {activeEffect && onToggleSave ? (
                  <Pressable
                    onPress={() => onToggleSave(activeEffect.id)}
                    style={[styles.saveChip, activeEffect.is_saved && styles.saveChipActive]}
                    accessibilityRole="button"
                    accessibilityLabel={activeEffect.is_saved ? 'Saved effect' : 'Save effect'}>
                    <Text style={[styles.saveChipText, activeEffect.is_saved && styles.saveChipTextActive]}>
                      {activeEffect.is_saved ? 'Saved' : 'Save'}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setSheetOpen(false)}
                  style={styles.closeButton}
                  accessibilityRole="button"
                  accessibilityLabel="Close">
                  <Text style={styles.closeText}>✕</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.searchWrap}>
              <Ionicons name="search" size={17} color="#8E8E8E" />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search effects or creators"
                placeholderTextColor="#8E8E8E"
                style={styles.searchInput}
                autoCorrect={false}
                autoCapitalize="none"
                accessibilityLabel="Search effects"
              />
            </View>

            <View style={styles.tabs}>
              {CATEGORY_TABS.map((item) => {
                const active = item === tab;
                return (
                  <Pressable
                    key={item}
                    onPress={() => setTab(item)}
                    style={[styles.tab, active && styles.tabActive]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}>
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>{item}</Text>
                  </Pressable>
                );
              })}
            </View>

            <FlatList
              data={visibleEffects}
              keyExtractor={(item) => item.id}
              numColumns={4}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[styles.gridContent, { paddingBottom: 20 + insets.bottom }]}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Text style={styles.emptyText}>No effects found.</Text>
                </View>
              }
              renderItem={({ item }) => {
                const selected = item.id === selectedId;
                return (
                  <Pressable
                    onPress={() => choose(item)}
                    style={styles.gridItem}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name} effect`}
                    accessibilityState={{ selected }}>
                    <View style={[styles.gridThumbWrap, selected && styles.gridThumbSelected]}>
                      <Image
                        source={item.thumbnail_url ? { uri: item.thumbnail_url } : undefined}
                        style={styles.gridThumb}
                        contentFit="cover"
                        transition={120}
                      />
                    </View>
                    <Text style={styles.gridLabel} numberOfLines={1}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default CameraEffectsUI;

const styles = StyleSheet.create({
  container: { alignSelf: 'stretch' },
  strip: { flexGrow: 0 },
  stripContent: { gap: 10, paddingHorizontal: 14, paddingVertical: 6, alignItems: 'center' },
  circle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: 'transparent',
  },
  imageCircle: { overflow: 'hidden', backgroundColor: '#222222' },
  circleSelected: { borderColor: '#FFFFFF', transform: [{ scale: 1.08 }] },
  circleImage: { width: '100%', height: '100%', borderRadius: 28 },
  noneGlyph: { color: '#FFFFFF', fontSize: 24, fontWeight: '700', lineHeight: 28 },
  allPill: {
    alignSelf: 'center',
    marginTop: 6,
    minHeight: 36,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  allPillText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: '#141414',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    paddingTop: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 10,
  },
  sheetTitle: { flex: 1, color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  sheetHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  saveChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveChipActive: { backgroundColor: '#FFFFFF' },
  saveChipText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  saveChipTextActive: { color: '#141414' },
  closeButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 10,
    paddingHorizontal: 12,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: '#1F1F1F',
  },
  searchInput: { flex: 1, color: '#FFFFFF', fontSize: 14, paddingVertical: 8 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  tab: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: '#1F1F1F',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  tabActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#C7C7C7', fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#141414' },
  gridContent: { paddingHorizontal: 10, paddingTop: 2 },
  gridItem: { width: '25%', alignItems: 'center', marginBottom: 14, paddingHorizontal: 4 },
  gridThumbWrap: {
    width: 64,
    height: 64,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#222222',
  },
  gridThumbSelected: { borderColor: '#FFFFFF' },
  gridThumb: { width: '100%', height: '100%' },
  gridLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', marginTop: 5, maxWidth: 72 },
  emptyWrap: { paddingTop: 36, alignItems: 'center' },
  emptyText: { color: '#8E8E8E', fontSize: 14 },
});

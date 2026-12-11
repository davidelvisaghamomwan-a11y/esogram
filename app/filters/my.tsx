/**
 * My filters — /filters/my (instaclone://filters/my)
 *
 * The filters this account made and the filters it kept. Each row shows the
 * look on the sample photo, so two custom filters with close names are still
 * easy to tell apart. Swipe-free actions: favorite, share, delete.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FilterPreview } from '@/components/filters/FilterPreview';
import { FILTER_SAMPLE_MEDIA, filterCategoryLabel } from '@/config/filters';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { Filter } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { go, goBack } from '@/utils/navigation';

export default function MyFiltersScreen() {
  const theme = useTheme();
  const { gutter } = useLayout();
  const allFilters = useFilterStore((state) => state.allFilters);
  const customFilters = useFilterStore((state) => state.customFilters);
  const favorites = useFilterStore((state) => state.favorites);
  const toggleFavorite = useFilterStore((state) => state.toggleFavorite);
  const deleteCustomFilter = useFilterStore((state) => state.deleteCustomFilter);
  const loadFilters = useFilterStore((state) => state.loadFilters);
  const [toast, setToast] = useState('');

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  const mine = useMemo(() => customFilters, [customFilters]);
  const saved = useMemo(
    () => allFilters.filter((filter) => favorites.includes(filter.id) && !filter.isCustom),
    [allFilters, favorites]
  );

  const share = (filter: Filter) => {
    Haptics.selectionAsync().catch(() => {});
    void Share.share({ message: `Try the ${filter.name} filter on Esogram: esogram://filters/${filter.id}` });
  };

  const remove = (filter: Filter) => {
    const removeIt = async () => {
      const ok = await deleteCustomFilter(filter.id);
      setToast(ok ? 'Filter deleted' : 'Could not delete the filter');
      setTimeout(() => setToast(''), 1800);
    };
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(`Delete “${filter.name}”?`)) void removeIt();
      return;
    }
    Alert.alert('Delete filter', `Delete “${filter.name}”?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeIt() },
    ]);
  };

  const row = (filter: Filter) => (
    <View key={filter.id} style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        onPress={() => go(`/filters/${filter.id}`)}
        style={styles.previewTap}
        accessibilityRole="button"
        accessibilityLabel={`Open ${filter.name}`}>
        <FilterPreview
          media={{ uri: FILTER_SAMPLE_MEDIA, type: 'image' }}
          params={filter.params}
          aspect="square"
          width={64}
          height={64}
          radius={10}
        />
      </Pressable>
      <Pressable style={{ flex: 1 }} onPress={() => go(`/filters/${filter.id}`)} accessibilityRole="button">
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {filter.name}
        </Text>
        <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
          {filter.isCustom ? 'Custom' : filterCategoryLabel(filter.category)} · {filter.usesCount} use
          {filter.usesCount === 1 ? '' : 's'}
          {filter.isPublic ? '' : ' · Private'}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => void toggleFavorite(filter.id)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={favorites.includes(filter.id) ? 'Remove from favorites' : 'Add to favorites'}>
        <Ionicons
          name={favorites.includes(filter.id) ? 'star' : 'star-outline'}
          size={19}
          color={favorites.includes(filter.id) ? '#FFC107' : theme.textMuted}
        />
      </Pressable>
      <Pressable onPress={() => share(filter)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Share">
        <Ionicons name="share-outline" size={19} color={theme.text} />
      </Pressable>
      {filter.isCustom ? (
        <Pressable onPress={() => remove(filter)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete">
          <Ionicons name="trash-outline" size={19} color={theme.danger} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/filters')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>My filters</Text>
        <Pressable onPress={() => go('/filters/create')} style={styles.icon} accessibilityLabel="Create a filter">
          <Ionicons name="add" size={24} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: gutter }}>
          <Text style={[styles.section, { color: theme.textMuted }]}>MY CUSTOM FILTERS</Text>
        </View>
        {mine.length ? (
          mine.map(row)
        ) : (
          <View style={styles.empty}>
            <Ionicons name="sparkles-outline" size={34} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>No custom filters yet.</Text>
            <Pressable
              onPress={() => go('/filters/create')}
              style={[styles.createButton, { backgroundColor: theme.accent }]}
              accessibilityRole="button">
              <Text style={[styles.createText, { color: theme.onAccent }]}>Create a filter</Text>
            </Pressable>
          </View>
        )}

        <View style={{ paddingHorizontal: gutter, marginTop: 18 }}>
          <Text style={[styles.section, { color: theme.textMuted }]}>FAVORITES</Text>
        </View>
        {saved.length ? (
          saved.map(row)
        ) : (
          <Text style={[styles.emptyLine, { color: theme.textMuted }]}>
            Long-press a filter in the tray, or tap the star on a card.
          </Text>
        )}
      </ScrollView>

      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  section: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4, marginTop: 16, marginBottom: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingRight: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingLeft: 16,
  },
  previewTap: { width: 64, height: 64, borderRadius: 10, overflow: 'hidden' },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 11, marginTop: 2 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 26 },
  emptyText: { fontSize: 13 },
  emptyLine: { fontSize: 13, paddingHorizontal: 16, paddingVertical: 14 },
  createButton: { minHeight: 40, borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  createText: { fontSize: 13, fontWeight: '700' },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 28,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.85)',
    borderRadius: 12,
    paddingVertical: 12,
  },
  toastText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});

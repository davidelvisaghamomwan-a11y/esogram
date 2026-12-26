import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import {
  downloadOnlineFilterLut, fetchOnlineFilters, getCachedOnlineFilterLut, cubeToOnlineLook, cubeSwatch,
  type OnlineFilter, type OnlineFilterPage,
} from '@/lib/onlineFilters';

type Props = {
  selectedId?: string;
  intensity: number;
  busy?: boolean;
  onSelect: (filter: OnlineFilter, lutText: string) => void;
  onClear: () => void;
};

const PAGE_SIZE = 24;

/** Online Filters tab body inside the existing TikTok-style filter picker. */
export function OnlineFiltersPanel({ selectedId, intensity, busy, onSelect, onClear }: Props) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OnlineFilterPage | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [swatches, setSwatches] = useState<Record<string, string[]>>({});
  const [offlineIds, setOfflineIds] = useState<Record<string, boolean>>({});
  const [reloadToken, setReloadToken] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debounced, category]);

  useEffect(() => {
    const current = ++requestId.current;
    setStatus('loading');
    setError('');
    void fetchOnlineFilters({ search: debounced, category, page, limit: PAGE_SIZE }).then(async (result) => {
      if (current !== requestId.current) return;
      setData(result);
      setStatus('ready');
      // Show a colour preview only for LUTs already cached on this device; never bulk download.
      const cachedEntries = await Promise.all(result.filters.map(async (filter) => {
        const cached = await getCachedOnlineFilterLut(filter.id).catch(() => null);
        return cached ? [filter.id, { swatch: cubeSwatch(cached.parsed), offline: true }] as const : null;
      }));
      if (current !== requestId.current) return;
      setSwatches((previous) => {
        const next = { ...previous };
        const offlineNext = { ...offlineIds };
        for (const entry of cachedEntries) {
          if (!entry) continue;
          next[entry[0]] = entry[1].swatch;
          offlineNext[entry[0]] = entry[1].offline;
        }
        setOfflineIds(offlineNext);
        return next;
      });
    }).catch((reason: unknown) => {
      if (current !== requestId.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not load online filters.');
      setStatus('error');
    });
  }, [debounced, category, page, reloadToken]);

  const categories = data?.categories ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const choose = async (filter: OnlineFilter) => {
    if (busy || downloadingId) return;
    setDownloadError('');
    setDownloadingId(filter.id);
    try {
      const lut = await downloadOnlineFilterLut(filter);
      const look = cubeToOnlineLook(lut.parsed, intensity);
      setSwatches((previous) => ({ ...previous, [filter.id]: look.swatch }));
      setOfflineIds((previous) => ({ ...previous, [filter.id]: true }));
      onSelect(filter, lut.text);
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : 'Could not download this filter.');
    } finally {
      setDownloadingId(null);
    }
  };

  const categoryRow = useMemo(() => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: !category }} onPress={() => setCategory('')}
        style={[styles.chip, !category && styles.chipActive]}>
        <Text style={[styles.chipText, !category && styles.chipTextActive]}>All</Text>
      </Pressable>
      {categories.map((item) => (
        <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }}
          onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipActive]}>
          <Text style={[styles.chipText, category === item && styles.chipTextActive]}>{item}</Text>
        </Pressable>
      ))}
    </ScrollView>
  ), [categories, category]);

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={17} color="#B8B8BE" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search PhotDev filters"
          placeholderTextColor="#77777E"
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search online filters"
        />
        {search ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color="#8A8A8A" />
          </Pressable>
        ) : null}
      </View>
      {categoryRow}
      {downloadError ? <Text style={styles.downloadError}>{downloadError}</Text> : null}

      {status === 'loading' && !data ? (
        <View style={styles.stateBox}>
          <ActivityIndicator color="#FFFFFF" />
          <Text style={styles.stateText}>Loading online filters…</Text>
        </View>
      ) : status === 'error' ? (
        <View style={styles.stateBox}>
          <Ionicons name="cloud-offline-outline" size={26} color="#B8B8BE" />
          <Text style={styles.stateText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => setReloadToken((value) => value + 1)} style={styles.retryButton}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : data && data.filters.length === 0 ? (
        <View style={styles.stateBox}>
          <Ionicons name="color-filter-outline" size={26} color="#B8B8BE" />
          <Text style={styles.stateText}>No online filters match your search.</Text>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
          <Pressable accessibilityRole="button" accessibilityLabel="Original, remove filter" onPress={onClear} disabled={busy}
            style={styles.card}>
            <View style={[styles.thumb, styles.noneThumb, !selectedId && styles.thumbSelected]}>
              <Ionicons name="ban-outline" size={34} color="#FFFFFF" />
            </View>
            <Text numberOfLines={1} style={styles.cardName}>Original</Text>
          </Pressable>
          {(data?.filters ?? []).map((filter) => {
            const selected = selectedId === filter.id;
            const swatch = swatches[filter.id];
            const loading = downloadingId === filter.id;
            return (
              <Pressable key={filter.id} accessibilityRole="button" accessibilityLabel={`Online filter ${filter.name}`}
                accessibilityState={{ selected }} disabled={busy} onPress={() => void choose(filter)} style={styles.card}>
                <View style={[styles.thumb, selected && styles.thumbSelected, swatch && {
                  backgroundColor: swatch[1],
                }]}>
                  {swatch ? (
                    <View style={StyleSheet.absoluteFill}>
                      <View style={[styles.swatchBand, { backgroundColor: swatch[0] }]} />
                      <View style={[styles.swatchBand, { backgroundColor: swatch[1] }]} />
                      <View style={[styles.swatchBand, { backgroundColor: swatch[2] }]} />
                    </View>
                  ) : (
                    <Ionicons name="color-filter" size={24} color="rgba(255,255,255,0.85)" />
                  )}
                  {loading ? <View style={styles.loadingOverlay}><ActivityIndicator color="#FFFFFF" /></View> : null}
                  {offlineIds[filter.id] ? <Ionicons name="cloud-done-outline" size={14} color="#FFFFFF" style={styles.offlineMark} /> : null}
                </View>
                <Text numberOfLines={1} style={[styles.cardName, selected && styles.cardNameSelected]}>{filter.name}</Text>
              </Pressable>
            );
          })}
          {data && page < totalPages ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Load more online filters" onPress={() => setPage((value) => value + 1)}
              disabled={status === 'loading'} style={styles.card}>
              <View style={[styles.thumb, styles.moreThumb]}>
                {status === 'loading' ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="add" size={28} color="#FFFFFF" />}
              </View>
              <Text style={styles.cardName}>More</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      )}
      <Text style={styles.credit}>Filters by PhotDev · approved Film Scans keep CC BY-SA 4.0 attribution</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: 6, gap: 6 },
  searchRow: {
    marginHorizontal: 2, height: 36, borderRadius: 10, backgroundColor: '#242426',
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 8,
  },
  searchInput: { flex: 1, color: '#FFFFFF', fontSize: 14, paddingVertical: 0 },
  chips: { gap: 6, paddingHorizontal: 2, paddingVertical: 2 },
  chip: { paddingHorizontal: 11, height: 28, borderRadius: 14, backgroundColor: '#242426', justifyContent: 'center' },
  chipActive: { backgroundColor: '#FFFFFF' },
  chipText: { color: '#C7C7CC', fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#111111' },
  cards: { gap: 10, paddingTop: 4, paddingHorizontal: 2, alignItems: 'flex-start' },
  card: { width: 68, alignItems: 'center', gap: 5 },
  thumb: {
    width: 64, height: 64, borderRadius: 9, overflow: 'hidden', backgroundColor: '#2A2A2D',
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent',
  },
  thumbSelected: { borderColor: '#FFFFFF', borderWidth: 3 },
  noneThumb: { backgroundColor: '#1C1C1E' },
  moreThumb: { backgroundColor: '#242426' },
  swatchBand: { flex: 1, width: '100%' },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  offlineMark: { position: 'absolute', right: 3, bottom: 3, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 8, padding: 1 },
  cardName: { color: '#B8B8BE', fontSize: 11, maxWidth: 68 },
  cardNameSelected: { color: '#FFFFFF', fontWeight: '700' },
  stateBox: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  stateText: { color: '#B8B8BE', fontSize: 13, textAlign: 'center' },
  retryButton: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: '#FFFFFF' },
  retryText: { color: '#111111', fontSize: 12, fontWeight: '700' },
  downloadError: { color: '#FF9A9A', fontSize: 12, paddingHorizontal: 4 },
  credit: { color: '#6E6E73', fontSize: 10, paddingHorizontal: 4, paddingTop: 2 },
});

import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { FilterThumbnail } from '@/components/filters/FilterThumbnail';
import {
  addOnlineFilterFavorite, addOnlineFilterRecent, downloadOnlineFilterLut,
  fetchOnlineFilterFavorites, fetchOnlineFilterRecent, fetchOnlineFilters,
  getCachedOnlineFilterLook, loadOnlineFilterLook, onlineFilterPreviewUri,
  removeOnlineFilterFavorite,
  type OnlineFilter, type OnlineFilterPage, type OnlineLook,
} from '@/lib/onlineFilters';

type Props = {
  selectedId?: string;
  intensity: number;
  busy?: boolean;
  /** 'open' shows the verified open-source LUTs downloaded by the Worker. */
  initialSource?: string;
  /** True while the search keyboard is open; hides the footer credit to save height. */
  compact?: boolean;
  onSelect: (filter: OnlineFilter, lutText: string) => void;
  onClear: () => void;
};

type Mode = 'all' | 'favorites' | 'recent';
const PAGE_SIZE = 48;
const SOURCE_LABELS: Record<string, string> = {
  open: 'Open LUTs', photdev: 'PhotDev', stripedpurple: 'Striped Purple', daedal: 'DAEDAL', slay: 'Slay', gtg: 'GTG',
};
const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

/** One online card: catalogue image first, otherwise the cached LUT look on the shared sample photo. */
const OnlineFilterCard = memo(function OnlineFilterCard({
  filter, selected, compact, busy, favorite, downloading, onPress, onToggleFavorite,
}: {
  filter: OnlineFilter;
  selected: boolean;
  compact: boolean;
  busy: boolean;
  favorite: boolean;
  downloading: boolean;
  onPress: (filter: OnlineFilter) => void;
  onToggleFavorite: (filter: OnlineFilter) => void;
}) {
  const previewUri = onlineFilterPreviewUri(filter);
  const [imageFailed, setImageFailed] = useState(false);
  const [look, setLook] = useState<OnlineLook | null>(null);
  const [loadingLook, setLoadingLook] = useState(false);
  const showPreview = Boolean(previewUri && !imageFailed);

  useEffect(() => {
    if (showPreview) return;
    let alive = true;
    void (async () => {
      const cached = await getCachedOnlineFilterLook(filter.id);
      if (!alive) return;
      if (cached) { setLook(cached); return; }
      setLoadingLook(true);
      try {
        const next = await loadOnlineFilterLook(filter);
        if (alive && next) setLook(next);
      } catch {
        // Keep the untouched sample photo visible when the LUT cannot load.
      } finally {
        if (alive) setLoadingLook(false);
      }
    })();
    return () => { alive = false; };
  }, [filter, showPreview]);

  const thumbSize = compact ? 48 : 72;
  return (
    <View style={styles.gridCell}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Online filter ${filter.name} by ${filter.maker}`}
        accessibilityHint={favorite ? 'Saved' : undefined}
        accessibilityState={{ selected, disabled: Boolean(busy) }} disabled={busy} onPress={() => onPress(filter)}
        onLongPress={() => onToggleFavorite(filter)} delayLongPress={320}
        style={[styles.gridThumbWrap, selected && styles.gridThumbSelected]}>
        <FilterThumbnail
          size={thumbSize}
          borderRadius={compact ? 7 : 10}
          selected={false}
          selectedBorderWidth={0}
          imageUri={showPreview ? previewUri : null}
          onlineLook={look}
          loading={downloading || loadingLook}
          onImageError={() => setImageFailed(true)}
        />
      </Pressable>
    </View>
  );
});

/** Online Filters tab body inside the existing TikTok-style filter picker. */
export function OnlineFiltersPanel({ selectedId, intensity, busy, initialSource, compact = false, onSelect, onClear }: Props) {
  const [mode, setMode] = useState<Mode>('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('');
  const [source, setSource] = useState(() => (initialSource ?? '').trim());
  const [sources, setSources] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OnlineFilterPage | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => { setPage(1); }, [debounced, category, mode, source]);

  useEffect(() => {
    void fetchOnlineFilterFavorites().then((filters) => setFavoriteIds(filters.map((item) => item.id)));
  }, []);

  useEffect(() => {
    const current = ++requestId.current;
    setStatus('loading');
    setError('');
    const load = async () => {
      let result: OnlineFilterPage;
      if (mode === 'all') {
        result = await fetchOnlineFilters({ search: debounced, category, source, page, limit: PAGE_SIZE });
        if (current !== requestId.current) return;
        if (result.categories.length) setCategories(result.categories);
        if (result.sources?.length) setSources(result.sources);
      } else {
        const list = mode === 'favorites' ? await fetchOnlineFilterFavorites() : await fetchOnlineFilterRecent();
        if (current !== requestId.current) return;
        const needle = debounced.toLowerCase();
        const filtered = list.filter((item) => {
          if (category && item.category !== category) return false;
          if (source === 'open' ? item.source === 'photdev' : source && item.source !== source) return false;
          if (!needle) return true;
          return `${item.name} ${item.maker} ${item.source} ${item.category}`.toLowerCase().includes(needle);
        });
        result = {
          filters: filtered.slice(0, 100),
          total: filtered.length,
          page: 1,
          limit: 100,
          categories: Array.from(new Set(list.map((item) => item.category))).sort(),
          makers: [],
          offline: false,
        };
        if (result.categories.length) setCategories(result.categories);
      }
      setData(result);
      setStatus('ready');
    };
    void load().catch((reason: unknown) => {
      if (current !== requestId.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not load online filters.');
      setStatus('error');
    });
  }, [debounced, category, page, mode, source, reloadToken]);

  const choose = useCallback(async (filter: OnlineFilter) => {
    if (busy || downloadingId) return;
    setDownloadError('');
    setDownloadingId(filter.id);
    try {
      const lut = await downloadOnlineFilterLut(filter);
      onSelect(filter, lut.text);
      void addOnlineFilterRecent(filter.id);
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : 'Could not download this filter.');
    } finally {
      setDownloadingId(null);
    }
  }, [busy, downloadingId, onSelect]);

  const toggleFavorite = useCallback(async (filter: OnlineFilter) => {
    const isFavorite = favoriteIds.includes(filter.id);
    const next = isFavorite
      ? favoriteIds.filter((id) => id !== filter.id)
      : [...favoriteIds, filter.id];
    setFavoriteIds(next);
    const ok = isFavorite ? await removeOnlineFilterFavorite(filter.id) : await addOnlineFilterFavorite(filter.id);
    if (!ok) setFavoriteIds(favoriteIds);
    if (mode === 'favorites' && isFavorite) {
      setData((previous) => previous ? { ...previous, filters: previous.filters.filter((item) => item.id !== filter.id), total: Math.max(0, previous.total - 1) } : previous);
    }
  }, [favoriteIds, mode]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const selected = data?.filters.find((item) => item.id === selectedId);
  const thumbSize = compact ? 48 : 72;
  const listData: Array<{ key: string; filter: OnlineFilter | null }> = [
    { key: '__original__', filter: null },
    ...(data?.filters ?? []).map((filter) => ({ key: filter.id, filter })),
  ];

  const chip = (label: string, active: boolean, onPress: () => void, key?: string) => (
    <Pressable key={key ?? label} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
      style={[styles.chip, compact && styles.chipCompact, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <View style={[styles.searchRow, compact && styles.searchRowCompact]}>
        <Ionicons name="search-outline" size={17} color="#B8B8BE" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search free filters"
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {chip('All', mode === 'all', () => setMode('all'))}
        {chip('Favourites', mode === 'favorites', () => setMode('favorites'))}
        {chip('Recent', mode === 'recent', () => setMode('recent'))}
        {sources.length ? <View style={styles.chipDivider} /> : null}
        {sources.some((item) => item !== 'photdev') ? chip('Open LUTs', source === 'open', () => setSource(source === 'open' ? '' : 'open'), 'open') : null}
        {sources.map((item) => chip(sourceLabel(item), source === item, () => setSource(source === item ? '' : item), item))}
        {category ? <View style={styles.chipDivider} /> : null}
        {categories.map((item) => chip(item, category === item, () => setCategory(category === item ? '' : item), item))}
      </ScrollView>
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
          <Text style={styles.stateText}>{mode === 'all' ? 'No online filters match your search.' : 'No saved filters here yet. Tap the heart on a filter to save it.'}</Text>
        </View>
      ) : (
        <FlatList
          data={listData}
          keyExtractor={(item) => item.key}
          numColumns={4}
          style={styles.list}
          showsVerticalScrollIndicator={false}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={[styles.gridContent, compact && styles.cardsCompact]}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={5}
          renderItem={({ item }) => {
            if (!item.filter) {
              return (
                <View style={styles.gridCell}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Original, remove filter" onPress={onClear} disabled={busy}
                    accessibilityState={{ selected: !selectedId }} style={[styles.gridThumbWrap, !selectedId && styles.gridThumbSelected]}>
                    <FilterThumbnail
                      size={thumbSize}
                      borderRadius={compact ? 7 : 10}
                      selected={false}
                      selectedBorderWidth={0}
                      noFilter
                    />
                  </Pressable>
                </View>
              );
            }
            const filter = item.filter;
            return (
              <OnlineFilterCard
                filter={filter}
                selected={selectedId === filter.id}
                compact={compact}
                busy={Boolean(busy)}
                favorite={favoriteIds.includes(filter.id)}
                downloading={downloadingId === filter.id}
                onPress={(next) => { void choose(next); }}
                onToggleFavorite={(next) => { void toggleFavorite(next); }}
              />
            );
          }}
          ListFooterComponent={mode === 'all' && data && page < totalPages ? (
            <View style={styles.gridRow}>
              <Pressable accessibilityRole="button" accessibilityLabel="Load more online filters" onPress={() => setPage((value) => value + 1)}
                disabled={status === 'loading'} style={[styles.gridCell, styles.gridThumbWrap, styles.moreThumb]}>
                {status === 'loading' ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="add" size={28} color="#FFFFFF" />}
              </Pressable>
            </View>
          ) : null}
        />
      )}
      {compact ? null : (
        <Text numberOfLines={1} style={styles.credit}>
          {selected ? `${selected.name} · ${selected.licence.attribution}` : 'Free filters: Striped Purple (MIT) · Slay (CC BY 4.0) · DAEDAL & GTG (CC0) · PhotDev'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: 6, gap: 6 },
  containerCompact: { paddingTop: 2, gap: 4 },
  searchRow: {
    marginHorizontal: 2, height: 36, borderRadius: 10, backgroundColor: '#242426',
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 8,
  },
  searchRowCompact: { height: 32 },
  searchInput: { flex: 1, color: '#FFFFFF', fontSize: 14, paddingVertical: 0 },
  chips: { gap: 6, paddingHorizontal: 2, paddingVertical: 2, alignItems: 'center' },
  chip: { paddingHorizontal: 11, height: 28, borderRadius: 14, backgroundColor: '#242426', justifyContent: 'center' },
  chipCompact: { height: 26, paddingHorizontal: 9 },
  chipActive: { backgroundColor: '#FFFFFF' },
  chipText: { color: '#C7C7CC', fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#111111' },
  chipDivider: { width: 1, height: 16, backgroundColor: '#3A3A3C', marginHorizontal: 2 },
  list: { flexGrow: 0, maxHeight: 220 },
  gridContent: { paddingTop: 6, paddingBottom: 4 },
  cardsCompact: { paddingTop: 2 },
  gridRow: { paddingHorizontal: 2 },
  gridCell: { width: '25%', alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  gridThumbWrap: { borderRadius: 15, borderWidth: 2, borderColor: 'transparent', padding: 2 },
  gridThumbSelected: { borderColor: '#FFFFFF' },
  moreThumb: {
    height: 72, marginVertical: 4, borderRadius: 10, backgroundColor: '#242426',
    alignItems: 'center', justifyContent: 'center', borderWidth: 0, padding: 0,
  },
  stateBox: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  stateText: { color: '#B8B8BE', fontSize: 13, textAlign: 'center' },
  retryButton: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: '#FFFFFF' },
  retryText: { color: '#111111', fontSize: 12, fontWeight: '700' },
  downloadError: { color: '#FF9A9A', fontSize: 12, paddingHorizontal: 4 },
  credit: { color: '#6E6E73', fontSize: 10, paddingHorizontal: 4, paddingTop: 2 },
});

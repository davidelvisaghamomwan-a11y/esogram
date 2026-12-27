import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import {
  addOnlineFilterFavorite, addOnlineFilterRecent, cubeSwatch, cubeToOnlineLook,
  downloadOnlineFilterLut, fetchOnlineFilterFavorites, fetchOnlineFilterRecent, fetchOnlineFilters,
  getCachedOnlineFilterLut, onlineFilterPreviewUri, removeOnlineFilterFavorite,
  type OnlineFilter, type OnlineFilterPage,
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
  const [swatches, setSwatches] = useState<Record<string, string[]>>({});
  const [offlineIds, setOfflineIds] = useState<Record<string, boolean>>({});
  const [previewFailed, setPreviewFailed] = useState<Record<string, boolean>>({});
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
          categories: categories.length ? categories : Array.from(new Set(list.map((item) => item.category))).sort(),
          makers: [],
          offline: false,
        };
      }
      setData(result);
      setStatus('ready');
      const cachedEntries = await Promise.all(result.filters.map(async (filter) => {
        const cached = await getCachedOnlineFilterLut(filter.id).catch(() => null);
        return cached ? [filter.id, cubeSwatch(cached.parsed)] as const : null;
      }));
      if (current !== requestId.current) return;
      const found = cachedEntries.filter((entry): entry is readonly [string, string[]] => Boolean(entry));
      if (found.length) {
        setSwatches((previous) => {
          const next = { ...previous };
          for (const [id, swatch] of found) next[id] = swatch;
          return next;
        });
        setOfflineIds((previous) => {
          const next = { ...previous };
          for (const [id] of found) next[id] = true;
          return next;
        });
      }
    };
    void load().catch((reason: unknown) => {
      if (current !== requestId.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not load online filters.');
      setStatus('error');
    });
  }, [debounced, category, page, mode, source, reloadToken]);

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
      void addOnlineFilterRecent(filter.id);
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : 'Could not download this filter.');
    } finally {
      setDownloadingId(null);
    }
  };

  const toggleFavorite = async (filter: OnlineFilter) => {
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
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const selected = data?.filters.find((item) => item.id === selectedId);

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
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.cards, compact && styles.cardsCompact]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Original, remove filter" onPress={onClear} disabled={busy}
            style={[styles.card, compact && styles.cardCompact]}>
            <View style={[styles.thumb, compact && styles.thumbCompact, styles.noneThumb, !selectedId && styles.thumbSelected]}>
              <Ionicons name="ban-outline" size={compact ? 28 : 34} color="#FFFFFF" />
            </View>
            <Text numberOfLines={1} style={[styles.cardName, compact && styles.cardNameCompact]}>Original</Text>
          </Pressable>
          {(data?.filters ?? []).map((filter) => {
            const isSelected = selectedId === filter.id;
            const swatch = swatches[filter.id];
            const loading = downloadingId === filter.id;
            const previewUri = onlineFilterPreviewUri(filter);
            const showPreview = Boolean(previewUri && !previewFailed[filter.id]);
            const isFavorite = favoriteIds.includes(filter.id);
            return (
              <View key={filter.id} style={[styles.cardWrap, compact && styles.cardWrapCompact]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Online filter ${filter.name} by ${filter.maker}`}
                  accessibilityState={{ selected: isSelected }} disabled={busy} onPress={() => void choose(filter)} style={[styles.card, compact && styles.cardCompact]}>
                  <View style={[styles.thumb, compact && styles.thumbCompact, isSelected && styles.thumbSelected, swatch && !showPreview && { backgroundColor: swatch[1] }]}>
                    {showPreview ? (
                      <Image source={{ uri: previewUri! }} style={StyleSheet.absoluteFill} contentFit="cover"
                        onError={() => setPreviewFailed((previous) => ({ ...previous, [filter.id]: true }))} />
                    ) : swatch ? (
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
                  <Text numberOfLines={1} style={[styles.cardName, compact && styles.cardNameCompact, isSelected && styles.cardNameSelected]}>{filter.name}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={isFavorite ? `Remove ${filter.name} from favourites` : `Save ${filter.name} to favourites`}
                  accessibilityState={{ selected: isFavorite }} hitSlop={8} onPress={() => void toggleFavorite(filter)} style={styles.heartButton}>
                  <Ionicons name={isFavorite ? 'heart' : 'heart-outline'} size={14} color={isFavorite ? '#FE2C55' : '#FFFFFF'} />
                </Pressable>
              </View>
            );
          })}
          {mode === 'all' && data && page < totalPages ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Load more online filters" onPress={() => setPage((value) => value + 1)}
              disabled={status === 'loading'} style={[styles.card, compact && styles.cardCompact]}>
              <View style={[styles.thumb, compact && styles.thumbCompact, styles.moreThumb]}>
                {status === 'loading' ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="add" size={28} color="#FFFFFF" />}
              </View>
              <Text style={[styles.cardName, compact && styles.cardNameCompact]}>More</Text>
            </Pressable>
          ) : null}
        </ScrollView>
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
  cards: { gap: 10, paddingTop: 6, paddingHorizontal: 2, alignItems: 'flex-start' },
  cardsCompact: { gap: 8, paddingTop: 2 },
  cardWrap: { width: 68 },
  cardWrapCompact: { width: 52 },
  card: { width: 68, alignItems: 'center', gap: 5 },
  cardCompact: { width: 52, gap: 3 },
  thumb: {
    width: 64, height: 64, borderRadius: 9, overflow: 'hidden', backgroundColor: '#2A2A2D',
    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent',
  },
  thumbCompact: { width: 48, height: 48, borderRadius: 7 },
  thumbSelected: { borderColor: '#FFFFFF', borderWidth: 3 },
  noneThumb: { backgroundColor: '#1C1C1E' },
  moreThumb: { backgroundColor: '#242426' },
  swatchBand: { flex: 1, width: '100%' },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  offlineMark: { position: 'absolute', right: 3, bottom: 3, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 8, padding: 1 },
  heartButton: { position: 'absolute', top: 2, right: 2, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  cardName: { color: '#B8B8BE', fontSize: 11, maxWidth: 68 },
  cardNameCompact: { maxWidth: 52 },
  cardNameSelected: { color: '#FFFFFF', fontWeight: '700' },
  stateBox: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  stateText: { color: '#B8B8BE', fontSize: 13, textAlign: 'center' },
  retryButton: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: '#FFFFFF' },
  retryText: { color: '#111111', fontSize: 12, fontWeight: '700' },
  downloadError: { color: '#FF9A9A', fontSize: 12, paddingHorizontal: 4 },
  credit: { color: '#6E6E73', fontSize: 10, paddingHorizontal: 4, paddingTop: 2 },
});

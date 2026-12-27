import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { FILTER_SAMPLE_PHOTO, FilterThumbnail } from '@/components/filters/FilterThumbnail';
import { TikTokPickerSheet, type PickerAction, type PickerGridItem, type PickerTab } from '@/components/camera/TikTokPickerSheet';
import {
  addOnlineFilterFavorite,
  addOnlineFilterRecent,
  downloadOnlineFilterLut,
  fetchOnlineFilterFavorites,
  fetchOnlineFilters,
  getCachedOnlineFilterLook,
  loadOnlineFilterLook,
  onlineFilterPreviewUri,
  removeOnlineFilterFavorite,
  type OnlineFilter,
  type OnlineLook,
} from '@/lib/onlineFilters';
import { getCameraFilterFavorites, toggleCameraFilterFavorite } from '@/lib/cameraFilterFavorites';
import { FILTER_PRESETS, FILTER_SECTIONS } from '../data/editorPresets';
import type { FilterName } from '../types/create';

const PRESETS = new Map(FILTER_PRESETS.map((preset) => [preset.name, preset]));
const SECTION_TABS = FILTER_SECTIONS.filter((section) => section.tab !== 'Trending');
const BUILTIN_NAMES: FilterName[] = Array.from(new Set(
  FILTER_SECTIONS.flatMap((section) => section.names).filter((name) => name !== 'Fisheye'),
));
const ALL_BUILTIN = BUILTIN_NAMES.map((name) => ({ name, label: PRESETS.get(name)?.label ?? name }));
const TABS: PickerTab[] = [
  { key: 'none', icon: 'ban', accessibilityLabel: 'No filter' },
  { key: 'search', icon: 'search', accessibilityLabel: 'Search filters' },
  { key: 'saved', icon: 'bookmark', accessibilityLabel: 'Saved filters' },
  { key: 'trending', label: 'Trending' },
  { key: 'online', label: 'Online Filters' },
  ...SECTION_TABS.map((section) => ({ key: `section:${section.tab}`, label: section.tab })),
];

/** One online filter thumbnail: catalogue image first, otherwise the cached LUT on the sample face. */
const OnlineThumb = memo(function OnlineThumb({
  filter, size, downloading,
}: {
  filter: OnlineFilter;
  size: number;
  downloading: boolean;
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

  return (
    <FilterThumbnail
      size={size}
      borderRadius={10}
      selectedBorderWidth={0}
      imageUri={showPreview ? previewUri : null}
      onlineLook={look}
      loading={downloading || loadingLook}
      onImageError={() => setImageFailed(true)}
    />
  );
});

export default function CameraFilterPicker({
  selected,
  selectedOnlineId,
  selectedOnlineName,
  intensity = 100,
  onSelect,
  onSelectOnline,
  onClearOnline,
  onIntensityChange,
  onClose,
  floatingAction,
}: {
  selected: FilterName | null;
  selectedOnlineId?: string;
  selectedOnlineName?: string;
  intensity?: number;
  onSelect: (name: FilterName) => void;
  onSelectOnline: (filter: OnlineFilter, lutText: string) => void;
  onClearOnline: () => void;
  onIntensityChange?: (value: number) => void;
  onClose: () => void;
  floatingAction?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const thumbSize = Math.max(56, Math.floor((width - 24 - 18) / 4) - 8);
  const [activeTab, setActiveTab] = useState('trending');
  const [query, setQuery] = useState('');
  const [builtinFavorites, setBuiltinFavorites] = useState<string[]>([]);
  const [onlineFilters, setOnlineFilters] = useState<OnlineFilter[]>([]);
  const [onlineFavorites, setOnlineFavorites] = useState<OnlineFilter[]>([]);
  const [onlineFavoriteIds, setOnlineFavoriteIds] = useState<string[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineLoaded, setOnlineLoaded] = useState(false);
  const [favoritesLoaded, setFavoritesLoaded] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getCameraFilterFavorites().then((ids) => { if (alive) setBuiltinFavorites(ids); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (activeTab !== 'online' && activeTab !== 'saved') return;
    let alive = true;
    if (activeTab === 'online' && !onlineLoaded) {
      setOnlineLoading(true);
      void fetchOnlineFilters({ limit: 100 })
        .then((page) => { if (alive) { setOnlineFilters(page.filters); setOnlineLoaded(true); } })
        .catch((reason: unknown) => {
          if (alive) setError(reason instanceof Error ? reason.message : 'Could not load online filters.');
        })
        .finally(() => { if (alive) setOnlineLoading(false); });
    }
    if (!favoritesLoaded) {
      void fetchOnlineFilterFavorites()
        .then((list) => {
          if (!alive) return;
          setOnlineFavorites(list);
          setOnlineFavoriteIds(list.map((item) => item.id));
          setFavoritesLoaded(true);
        })
        .catch(() => { if (alive) setFavoritesLoaded(true); });
    }
    return () => { alive = false; };
  }, [activeTab, favoritesLoaded, onlineLoaded]);

  const builtinSelected = selectedOnlineId ? null : selected;
  const savedIds = useMemo(() => [
    ...builtinFavorites.map((name) => `builtin:${name}`),
    ...onlineFavoriteIds.map((id) => `online:${id}`),
  ], [builtinFavorites, onlineFavoriteIds]);

  const toggleBuiltinFavorite = useCallback(async (name: string) => {
    if (name === 'Normal') return;
    try {
      const next = await toggleCameraFilterFavorite(name);
      setBuiltinFavorites(next);
    } catch {
      setError('Could not update Saved filters.');
    }
  }, []);

  const toggleOnlineFavorite = useCallback(async (filter: OnlineFilter) => {
    const isFavorite = onlineFavoriteIds.includes(filter.id);
    const nextIds = isFavorite
      ? onlineFavoriteIds.filter((id) => id !== filter.id)
      : [...onlineFavoriteIds, filter.id];
    setOnlineFavoriteIds(nextIds);
    setOnlineFavorites((current) => isFavorite
      ? current.filter((item) => item.id !== filter.id)
      : [...current, filter]);
    const ok = isFavorite
      ? await removeOnlineFilterFavorite(filter.id)
      : await addOnlineFilterFavorite(filter.id);
    if (!ok) {
      setOnlineFavoriteIds(onlineFavoriteIds);
      setOnlineFavorites((current) => isFavorite ? [...current, filter] : current.filter((item) => item.id !== filter.id));
      setError('Could not update Saved filters.');
    }
  }, [onlineFavoriteIds]);

  const chooseOnline = useCallback(async (filter: OnlineFilter) => {
    if (downloadingId) return;
    setError(null);
    setDownloadingId(filter.id);
    try {
      const lut = await downloadOnlineFilterLut(filter);
      onSelectOnline(filter, lut.text);
      void addOnlineFilterRecent(filter.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not download this filter.');
    } finally {
      setDownloadingId(null);
    }
  }, [downloadingId, onSelectOnline]);

  const removeFilter = () => {
    setError(null);
    if (selectedOnlineId) onClearOnline();
    else onSelect('Normal');
    setActiveTab('none');
  };

  const needle = activeTab === 'search' ? query.trim().toLowerCase() : '';
  const builtinList = useMemo(() => {
    if (activeTab === 'saved') return ALL_BUILTIN.filter((item) => builtinFavorites.includes(item.name));
    if (activeTab === 'search') {
      if (!needle) return ALL_BUILTIN;
      return ALL_BUILTIN.filter((item) => `${item.name} ${item.label}`.toLowerCase().includes(needle));
    }
    if (activeTab.startsWith('section:')) {
      const tab = activeTab.slice('section:'.length);
      return ALL_BUILTIN.filter((item) => FILTER_SECTIONS.find((section) => section.tab === tab)?.names.includes(item.name));
    }
    return ALL_BUILTIN;
  }, [activeTab, builtinFavorites, needle]);

  const onlineList = useMemo(() => {
    if (activeTab === 'saved') return onlineFavorites;
    if (activeTab === 'online') return onlineFilters;
    if (activeTab === 'search' && needle) {
      const seen = new Set<string>();
      return [...onlineFavorites, ...onlineFilters].filter((filter) => {
        if (seen.has(filter.id)) return false;
        seen.add(filter.id);
        return `${filter.name} ${filter.maker} ${filter.category}`.toLowerCase().includes(needle);
      });
    }
    return [];
  }, [activeTab, needle, onlineFavorites, onlineFilters]);

  const showNoEffect = activeTab !== 'saved' && (activeTab !== 'search' || !needle
    || 'no filter'.includes(needle) || 'none'.includes(needle) || 'normal'.includes(needle));
  const selectedNoFilter = !selectedOnlineId && (selected ?? 'Normal') === 'Normal';

  const getActions = useCallback((item: PickerGridItem): PickerAction[] => {
    if (item.key === 'no-effect') return [];
    if (item.key.startsWith('builtin:')) {
      const name = item.key.slice('builtin:'.length);
      const saved = builtinFavorites.includes(name);
      return [{
        key: 'save',
        label: saved ? 'Remove from Saved' : 'Save',
        icon: 'bookmark-outline',
        onPress: () => void toggleBuiltinFavorite(name),
      }];
    }
    if (item.key.startsWith('online:')) {
      const id = item.key.slice('online:'.length);
      const filter = [...onlineFavorites, ...onlineFilters].find((entry) => entry.id === id);
      if (!filter) return [];
      const saved = onlineFavoriteIds.includes(id);
      return [{
        key: 'save',
        label: saved ? 'Remove from Saved' : 'Save',
        icon: 'bookmark-outline',
        onPress: () => void toggleOnlineFavorite(filter),
      }];
    }
    return [];
  }, [builtinFavorites, onlineFavoriteIds, onlineFavorites, onlineFilters, toggleBuiltinFavorite, toggleOnlineFavorite]);

  const items = useMemo<PickerGridItem[]>(() => {
    const rows: PickerGridItem[] = [];
    if (showNoEffect) {
      rows.push({
        key: 'no-effect',
        label: 'No filter',
        selected: selectedNoFilter,
        onPress: removeFilter,
        thumbnail: (
          <View style={StyleSheet.absoluteFill}>
            <Image source={FILTER_SAMPLE_PHOTO} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={0} />
            <View style={styles.noFilterSlash}>
              <Ionicons name="ban" size={34} color="rgba(255,255,255,0.92)" />
            </View>
          </View>
        ),
      });
    }
    for (const item of builtinList) {
      rows.push({
        key: `builtin:${item.name}`,
        label: item.label,
        selected: builtinSelected === item.name,
        onPress: () => { setError(null); onSelect(item.name); },
        thumbnail: item.name === 'Normal' ? (
          <View style={StyleSheet.absoluteFill}>
            <Image source={FILTER_SAMPLE_PHOTO} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={0} />
            <View style={styles.noFilterSlash}>
              <Ionicons name="ban" size={34} color="rgba(255,255,255,0.92)" />
            </View>
          </View>
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <FilterThumbnail presetName={item.name} size={thumbSize} borderRadius={10} selectedBorderWidth={0} />
          </View>
        ),
      });
    }
    for (const filter of onlineList) {
      const selectedNow = selectedOnlineId === filter.id;
      rows.push({
        key: `online:${filter.id}`,
        label: filter.name,
        selected: selectedNow,
        onPress: () => { void chooseOnline(filter); },
        thumbnail: (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <OnlineThumb filter={filter} size={thumbSize} downloading={downloadingId === filter.id} />
          </View>
        ),
      });
    }
    return rows;
  }, [builtinList, builtinSelected, chooseOnline, downloadingId, onSelect, onlineList, removeFilter, selectedNoFilter, selectedOnlineId, showNoEffect, thumbSize]);

  const activeFilterName = selectedOnlineId
    ? selectedOnlineName
      ?? onlineFilters.find((filter) => filter.id === selectedOnlineId)?.name
      ?? onlineFavorites.find((filter) => filter.id === selectedOnlineId)?.name
      ?? 'Online filter'
    : null;
  const activeBuiltinName = !selectedOnlineId && selected && selected !== 'Normal' ? PRESETS.get(selected)?.label ?? selected : null;
  const activeName = activeFilterName ?? activeBuiltinName;
  const hasActiveFilter = Boolean(activeName);

  const changeTab = (key: string) => {
    setError(null);
    if (key === 'none') {
      removeFilter();
      return;
    }
    if (key !== 'search') setQuery('');
    setActiveTab(key);
  };

  const topOverlay = hasActiveFilter ? (
    <View style={styles.aboveSheet}>
      <Text style={styles.aboveName} numberOfLines={1}>{activeName}</Text>
      <View style={styles.sliderRow}>
        <Text style={styles.sliderLabel}>Intensity</Text>
        <View style={styles.sliderWrap}>
          <CustomSlider
            label="Filter intensity"
            value={intensity}
            min={0}
            max={100}
            onChange={(value) => onIntensityChange?.(value)}
            onChangeEnd={(value) => onIntensityChange?.(value)}
            trackColor="rgba(255,255,255,0.35)"
            fillColor="#FE2C55"
            thumbColor="#FFFFFF"
          />
        </View>
        <Text style={styles.sliderValue}>{Math.round(intensity)}%</Text>
      </View>
    </View>
  ) : null;

  return (
    <>
      <TikTokPickerSheet
        visible
        onClose={onClose}
        tabs={TABS}
        activeTab={activeTab}
        onTabChange={changeTab}
        items={items}
        searchOpen={activeTab === 'search'}
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder="Search filters"
        emptyMessage={activeTab === 'saved'
          ? 'No saved filters yet. Long-press any filter to save it.'
          : onlineLoading ? 'Loading online filters…' : 'No filters found.'}
        notice={error}
        floatingAction={floatingAction}
        topOverlay={topOverlay}
        getActions={getActions}
        testID="camera-filter-sheet"
      />
      {onlineLoading ? (
        <View pointerEvents="none" style={styles.loadingPill}>
          <ActivityIndicator size="small" color="#FFFFFF" />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  noFilterSlash: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  aboveSheet: {
    alignSelf: 'center',
    maxWidth: 340,
    minWidth: 240,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(22,22,25,0.86)',
    gap: 4,
  },
  aboveName: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sliderLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: '600' },
  sliderWrap: { flex: 1, minWidth: 120, justifyContent: 'center' },
  sliderValue: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', minWidth: 36, textAlign: 'right', fontVariant: ['tabular-nums'] },
  loadingPill: {
    position: 'absolute',
    top: '45%',
    alignSelf: 'center',
    padding: 12,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    zIndex: 80,
  },
});

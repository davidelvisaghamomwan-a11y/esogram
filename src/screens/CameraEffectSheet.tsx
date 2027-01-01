import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ArEffectThumbnail } from '@/components/effects/ArEffectThumbnail';
import { EffectArtwork } from '@/components/effects/EffectArtwork';
import { TikTokPickerSheet, type PickerAction, type PickerGridItem, type PickerTab } from '@/components/camera/TikTokPickerSheet';
import {
  downloadArEffect,
  getFavouriteArEffectIds,
  listDownloadedArEffects,
  removeDownloadedArEffect,
  setArEffectFavourite,
  type ArEffect,
} from '@/lib/arEffects';
import { AR_EFFECTS as AR_CATALOG } from '@/lib/arEffectCatalog.js';
import { useEffectFavorites } from '@/lib/hooks/useEffectFavorites';
import { REEL_EFFECTS, REEL_EFFECT_CATEGORIES, type ReelEffectItem } from '@/lib/reelEffects';
import { GILDED_MOTH_EFFECT, GILDED_MOTH_ENGINE_SOURCE, GILDED_MOTH_ID, GILDED_MOTH_MANIFEST } from './CameraEffects';

const SAMPLE_FACE = require('@/assets/images/filter-sample.jpg');
const AR_EFFECTS = AR_CATALOG as unknown as ArEffect[];

type SheetEffect =
  | { key: string; name: string; source: 'builtin'; effect: ReelEffectItem; category: string }
  | { key: string; name: string; source: 'ar'; effect: ArEffect; category: string };

const BUILTIN_EFFECTS = REEL_EFFECTS.filter((effect) => effect.id !== 'normal');
const BUILTIN_CATEGORIES = REEL_EFFECT_CATEGORIES.filter((category) => category.id !== 'forYou');
const AR_CATEGORIES = Array.from(new Set(AR_EFFECTS.map((effect) => effect.category)));
const ALL_EFFECTS: SheetEffect[] = [
  ...AR_EFFECTS.map((effect): SheetEffect => ({
    key: effect.id, name: effect.name, source: 'ar', effect, category: effect.category,
  })),
  { key: GILDED_MOTH_ID, name: GILDED_MOTH_EFFECT.name, source: 'ar', effect: GILDED_MOTH_EFFECT, category: GILDED_MOTH_EFFECT.category },
  ...BUILTIN_EFFECTS.map((effect): SheetEffect => ({
    key: effect.id, name: effect.name, source: 'builtin', effect, category: effect.category ?? 'fun',
  })),
];

const TABS: PickerTab[] = [
  { key: 'none', icon: 'ban', accessibilityLabel: 'No effect' },
  { key: 'search', icon: 'search', accessibilityLabel: 'Search effects' },
  { key: 'saved', icon: 'bookmark', accessibilityLabel: 'Saved effects' },
  { key: 'trending', label: 'Trending' },
  { key: 'games', label: 'Games' },
  ...AR_CATEGORIES.filter((name) => name !== 'Trending').map((name) => ({ key: `ar:${name}`, label: name })),
  ...BUILTIN_CATEGORIES.map((category) => ({ key: `bi:${category.id}`, label: category.label })),
];

/** Unified TikTok-style camera effects sheet: real preview thumbnails, 4 columns, saved + search. */
export function CameraEffectSheet({
  visible,
  effectId,
  arPackageId,
  onClose,
  onSelectEffect,
  onActivate,
  onDeleted,
  onSavedIdsChange,
  floatingAction,
  builtinOnly = false,
}: {
  visible: boolean;
  effectId: string;
  arPackageId?: string | null;
  onClose: () => void;
  onSelectEffect: (id: string) => void;
  onActivate: (pkg: Awaited<ReturnType<typeof downloadArEffect>>) => void;
  onDeleted?: (id: string) => void;
  onSavedIdsChange?: (ids: string[]) => void;
  floatingAction?: ReactNode;
  /** Hide AR effects where the camera cannot render them (for example the picker camera). */
  builtinOnly?: boolean;
}) {
  const availableEffects = useMemo(
    () => (builtinOnly ? ALL_EFFECTS.filter((entry) => entry.source === 'builtin') : ALL_EFFECTS),
    [builtinOnly],
  );
  const sheetTabs = useMemo(
    () => (builtinOnly ? TABS.filter((tab) => !tab.key.startsWith('ar:')) : TABS),
    [builtinOnly],
  );
  const { favorites: builtinFavorites, busy: builtinBusy, error: builtinError, toggle: toggleBuiltin } = useEffectFavorites();
  const [arFavorites, setArFavorites] = useState<string[]>([]);
  const [downloaded, setDownloaded] = useState<string[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('trending');
  const [query, setQuery] = useState('');
  const aliveRef = useRef(true);
  const savedCallbackRef = useRef(onSavedIdsChange);
  savedCallbackRef.current = onSavedIdsChange;

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  useEffect(() => {
    if (!visible) return;
    setActiveTab('trending');
    setQuery('');
    setError(null);
    // Ensure Gilded Moth and all AR effects are visible in story camera picker
    // by forcing the 'trending' tab which shows the full effect list
    let alive = true;
    void (async () => {
      const [favs, saved] = await Promise.all([
        getFavouriteArEffectIds().catch(() => [] as string[]),
        listDownloadedArEffects().catch(() => [] as ArEffect[]),
      ]);
      if (!alive) return;
      setArFavorites(favs);
      setDownloaded(saved.map((effect) => effect.id));
    })();
    return () => { alive = false; };
  }, [visible]);

  const savedIds = useMemo(
    () => (builtinOnly ? builtinFavorites : [...builtinFavorites, ...arFavorites]),
    [arFavorites, builtinFavorites, builtinOnly],
  );

  useEffect(() => {
    savedCallbackRef.current?.(savedIds);
  }, [savedIds]);

  const toggleArFavorite = useCallback(async (id: string) => {
    const next = !arFavorites.includes(id);
    setArFavorites((current) => next ? [...current, id] : current.filter((item) => item !== id));
    try {
      await setArEffectFavourite(id, next);
    } catch {
      // Keep the local Saved state so the bookmark tab still works offline.
    }
  }, [arFavorites]);

  const deleteArEffect = useCallback(async (id: string) => {
    try {
      await removeDownloadedArEffect(id);
      if (!aliveRef.current) return;
      setDownloaded((current) => current.filter((item) => item !== id));
      onDeleted?.(id);
    } catch (reason) {
      if (aliveRef.current) setError(reason instanceof Error ? reason.message : 'The effect could not be deleted.');
    }
  }, [onDeleted]);

  const getActions = useCallback((item: PickerGridItem): PickerAction[] => {
    if (item.key === 'no-effect') return [];
    const entry = availableEffects.find((effect) => effect.key === item.key);
    if (!entry) return [];
    const saved = savedIds.includes(item.key);
    const actions: PickerAction[] = [{
      key: 'save',
      label: saved ? 'Remove from Saved' : 'Save',
      icon: saved ? 'bookmark-outline' : 'bookmark-outline',
      onPress: () => {
        if (entry.source === 'ar') void toggleArFavorite(entry.key);
        else void toggleBuiltin(entry.key);
      },
    }];
    if (entry.source === 'ar' && downloaded.includes(entry.key)) {
      actions.push({
        key: 'delete',
        label: 'Delete',
        icon: 'trash-outline',
        destructive: true,
        onPress: () => void deleteArEffect(entry.key),
      });
    }
    return actions;
  }, [availableEffects, deleteArEffect, downloaded, savedIds, toggleArFavorite, toggleBuiltin]);

  const selectEntry = useCallback(async (entry: SheetEffect) => {
    if (!visible) return;
    if (entry.source === 'builtin') {
      setError(null);
      onSelectEffect(entry.effect.id);
      return;
    }
    if (busyKey) return;
    setError(null);
    setBusyKey(entry.key);
    try {
      const pkg = entry.key === GILDED_MOTH_ID
        ? (() => downloadArEffect(GILDED_MOTH_ENGINE_SOURCE).then((enginePackage) => ({
            ...enginePackage,
            effect: GILDED_MOTH_EFFECT,
            manifest: GILDED_MOTH_MANIFEST,
          })))()
        : await downloadArEffect(entry.effect);
      if (!aliveRef.current) return;
      if (entry.key !== GILDED_MOTH_ID) {
        setDownloaded((current) => current.includes(entry.key) ? current : [...current, entry.key]);
      }
      onActivate(pkg);
    } catch (reason) {
      if (aliveRef.current) setError(reason instanceof Error ? reason.message : 'The effect could not be opened.');
    } finally {
      if (aliveRef.current) setBusyKey(null);
    }
  }, [busyKey, onActivate, onSelectEffect, visible]);

  const needle = activeTab === 'search' ? query.trim().toLowerCase() : '';
  const filtered = useMemo(() => {
    if (activeTab === 'saved') return availableEffects.filter((entry) => savedIds.includes(entry.key));
    if (activeTab === 'search') {
      if (!needle) return availableEffects;
      return availableEffects.filter((entry) => `${entry.name} ${entry.key} ${entry.category}`.toLowerCase().includes(needle));
    }
    if (activeTab === 'trending' || activeTab === 'none') return availableEffects;
    if (activeTab === 'games') {
      return availableEffects.filter((entry) => entry.source === 'builtin'
        ? entry.category === 'fun'
        : entry.effect.category === 'Interactive Effects');
    }
    if (activeTab.startsWith('ar:')) {
      const category = activeTab.slice(3);
      return availableEffects.filter((entry) => entry.source === 'ar' && entry.effect.category === category);
    }
    if (activeTab.startsWith('bi:')) {
      const category = activeTab.slice(3);
      return availableEffects.filter((entry) => entry.source === 'builtin' && entry.category === category);
    }
    return availableEffects;
  }, [activeTab, availableEffects, needle, savedIds]);

  const showNoEffect = activeTab !== 'saved' && (activeTab !== 'search' || !needle
    || 'no effect'.includes(needle) || 'none'.includes(needle) || 'normal'.includes(needle));
  const selectedNoEffect = effectId === 'normal' && !arPackageId;

  const items = useMemo<PickerGridItem[]>(() => {
    const rows: PickerGridItem[] = [];
    if (showNoEffect) {
      rows.push({
        key: 'no-effect',
        label: 'No effect',
        selected: selectedNoEffect,
        onPress: () => { setError(null); onSelectEffect('normal'); },
        thumbnail: (
          <View style={StyleSheet.absoluteFill}>
            <Image source={SAMPLE_FACE} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={0} />
            <View style={styles.noEffectSlash}>
              <Ionicons name="ban" size={34} color="rgba(255,255,255,0.92)" />
            </View>
          </View>
        ),
      });
    }
    for (const entry of filtered) {
      const isAr = entry.source === 'ar';
      const selected = isAr ? arPackageId === entry.key : !arPackageId && effectId === entry.key;
      const busy = busyKey === entry.key;
      rows.push({
        key: entry.key,
        label: entry.name,
        selected,
        onPress: () => { void selectEntry(entry); },
        thumbnail: (
          <View style={StyleSheet.absoluteFill}>
            {isAr ? (
              <ArEffectThumbnail effect={entry.effect} fallbackUri={entry.effect.thumbnailUrl} style={StyleSheet.absoluteFill} />
            ) : (
              <EffectArtwork effect={entry.effect} style={StyleSheet.absoluteFill} />
            )}
            {busy ? (
              <View style={styles.busyOverlay}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            ) : null}
          </View>
        ),
      });
    }
    return rows;
  }, [arPackageId, busyKey, effectId, filtered, onSelectEffect, selectEntry, selectedNoEffect, showNoEffect]);

  const changeTab = (key: string) => {
    setError(null);
    if (key === 'none') {
      onSelectEffect('normal');
      setActiveTab('none');
      return;
    }
    if (key !== 'search') setQuery('');
    setActiveTab(key);
  };

  return (
    <TikTokPickerSheet
      visible={visible}
      onClose={onClose}
      tabs={sheetTabs}
      activeTab={activeTab}
      onTabChange={changeTab}
      items={items}
      searchOpen={activeTab === 'search'}
      searchValue={query}
      onSearchChange={setQuery}
      searchPlaceholder="Search effects"
      emptyMessage={activeTab === 'saved'
        ? 'No saved effects yet. Long-press any effect to save it.'
        : 'No effects found.'}
      notice={error ?? builtinError ?? null}
      floatingAction={floatingAction}
      getActions={getActions}
      testID="camera-effect-sheet"
    />
  );
}

const styles = StyleSheet.create({
  noEffectSlash: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.18)',
  },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
});

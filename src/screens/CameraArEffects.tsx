import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import {
  AR_EFFECT_CATEGORY_NAMES,
  downloadArEffect,
  fetchArEffectCategories,
  fetchArEffects,
  fetchArFavourites,
  getFavouriteArEffectIds,
  listDownloadedArEffects,
  removeDownloadedArEffect,
  setArEffectFavourite,
  type ArEffect,
  type ArEffectCategory,
  type ArEffectPackage,
} from '@/lib/arEffects';

type LibraryTab = 'all' | 'favourites' | 'offline';

function fallbackCategoryList(): ArEffectCategory[] {
  return AR_EFFECT_CATEGORY_NAMES.map((name) => ({ name, count: 0 }));
}

function matchesQuery(effect: ArEffect, category: string, query: string) {
  if (category && effect.category !== category) return false;
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${effect.name} ${effect.description} ${effect.category} ${effect.tags.join(' ')}`.toLowerCase().includes(needle);
}

function EffectTile({ effect, selected, offline, busy, action, onOpen, onDownload, onRemove, onFavourite, favouriteBusy }: {
  effect: ArEffect;
  selected: boolean;
  offline: boolean;
  busy: boolean;
  action: 'download' | 'open' | null;
  onOpen: () => void;
  onDownload: () => void;
  onRemove: () => void;
  onFavourite: () => void;
  favouriteBusy: boolean;
}) {
  const theme = useTheme();
  const accent = effect.palette[0] || theme.accent;
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: selected ? theme.accent : theme.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Use ${effect.name} AR effect`}
        accessibilityState={{ selected, disabled: busy }} disabled={busy} onPress={onOpen} style={styles.cardPreview}>
        <View style={[styles.thumb, { backgroundColor: accent }]}>
          {effect.thumbnailUrl ? (
            <Image source={{ uri: effect.thumbnailUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} cachePolicy="memory-disk" />
          ) : null}
          {busy ? (
            <View style={styles.thumbBusy}>
              <ActivityIndicator color="#fff" size="small" />
              <Text style={styles.thumbBusyText}>{action === 'open' ? 'Loading…' : 'Downloading…'}</Text>
            </View>
          ) : null}
          {effect.isNew && !busy ? <View style={styles.newBadge}><Text style={styles.newBadgeText}>NEW</Text></View> : null}
          {offline && !busy ? (
            <View style={styles.offlineBadge}><Ionicons name="cloud-done" size={13} color="#fff" /></View>
          ) : null}
          {selected && !busy ? (
            <View style={styles.selectedBadge}><Ionicons name="checkmark" size={14} color="#111" /></View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={[styles.cardName, { color: theme.text }]}>{effect.name}</Text>
        <Text numberOfLines={1} style={[styles.cardCategory, { color: theme.textMuted }]}>{effect.category}</Text>
      </Pressable>
      <View style={styles.cardActions}>
        <Pressable accessibilityRole="button"
          accessibilityLabel={effect.favourited ? `Remove ${effect.name} from favourites` : `Save ${effect.name} to favourites`}
          accessibilityState={{ selected: effect.favourited, disabled: favouriteBusy }}
          disabled={favouriteBusy} onPress={onFavourite}
          style={styles.cardAction}>
          <Ionicons name={effect.favourited ? 'heart' : 'heart-outline'} size={20}
            color={effect.favourited ? '#ff3b6b' : theme.textMuted} />
        </Pressable>
        {offline ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${effect.name} from offline effects`}
            accessibilityState={{ disabled: busy }} disabled={busy} onPress={onRemove}
            style={styles.cardAction}>
            <Ionicons name="trash-outline" size={19} color={theme.textMuted} />
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={`Download ${effect.name} for offline use`}
            accessibilityState={{ disabled: busy }} disabled={busy} onPress={onDownload}
            style={styles.cardAction}>
            <Ionicons name="cloud-download-outline" size={20} color={theme.accent} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Full AR Effects Library panel shown inside the existing "All effects" sheet. */
export function CameraArEffects({ selectedId, onActivate }: {
  selectedId?: string | null;
  onActivate: (pkg: ArEffectPackage) => void;
}) {
  const theme = useTheme();
  const [tab, setTab] = useState<LibraryTab>('all');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [effects, setEffects] = useState<ArEffect[]>([]);
  const [categories, setCategories] = useState<ArEffectCategory[]>(fallbackCategoryList);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [favouriteIds, setFavouriteIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'download' | 'open' | null>(null);
  const [favouriteBusy, setFavouriteBusy] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [cats, favs, saved] = await Promise.all([
        fetchArEffectCategories().catch(() => fallbackCategoryList()),
        getFavouriteArEffectIds().catch(() => [] as string[]),
        listDownloadedArEffects().catch(() => [] as ArEffect[]),
      ]);
      if (!alive) return;
      setCategories(cats.length ? cats : fallbackCategoryList());
      setFavouriteIds(new Set(favs));
      setDownloadedIds(new Set(saved.map((effect) => effect.id)));
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      setMessage(null);
      try {
        let nextEffects: ArEffect[] = [];
        let nextOffline = false;
        if (tab === 'offline') {
          nextEffects = await listDownloadedArEffects();
          nextOffline = true;
        } else if (tab === 'favourites') {
          nextEffects = await fetchArFavourites();
        } else {
          const page = await fetchArEffects({ category: category || undefined, search: query, limit: 60 });
          nextEffects = page.effects;
          nextOffline = Boolean(page.offline);
        }
        if (!alive) return;
        setOffline(nextOffline);
        setEffects(nextEffects.filter((effect) => tab === 'all' ? matchesQuery(effect, category, query) : matchesQuery(effect, category, query)));
      } catch (error) {
        if (alive) setMessage(error instanceof Error ? error.message : 'Effects could not be loaded.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [tab, category, query, refreshToken]);

  const refresh = useCallback(async () => {
    setMessage(null);
    setRefreshToken((value) => value + 1);
  }, []);

  const openEffect = useCallback(async (effect: ArEffect) => {
    if (busyId) return;
    setBusyId(effect.id);
    setBusyAction('open');
    setMessage(null);
    try {
      const pkg = await downloadArEffect(effect);
      if (!aliveRef.current) return;
      setDownloadedIds((current) => new Set(current).add(effect.id));
      onActivate(pkg);
    } catch (error) {
      if (aliveRef.current) setMessage(error instanceof Error ? error.message : 'The effect could not be opened.');
    } finally {
      if (aliveRef.current) {
        setBusyId(null);
        setBusyAction(null);
      }
    }
  }, [busyId, onActivate]);

  const download = useCallback(async (effect: ArEffect) => {
    if (busyId) return;
    setBusyId(effect.id);
    setBusyAction('download');
    setMessage(null);
    try {
      await downloadArEffect(effect);
      if (!aliveRef.current) return;
      setDownloadedIds((current) => new Set(current).add(effect.id));
      setMessage(`${effect.name} is saved for offline use.`);
    } catch (error) {
      if (aliveRef.current) setMessage(error instanceof Error ? error.message : 'The download failed.');
    } finally {
      if (aliveRef.current) {
        setBusyId(null);
        setBusyAction(null);
      }
    }
  }, [busyId]);

  const remove = useCallback(async (effect: ArEffect) => {
    if (busyId) return;
    setBusyId(effect.id);
    setBusyAction('download');
    setMessage(null);
    try {
      await removeDownloadedArEffect(effect.id);
      if (!aliveRef.current) return;
      setDownloadedIds((current) => {
        const next = new Set(current);
        next.delete(effect.id);
        return next;
      });
      if (tab === 'offline') setEffects((current) => current.filter((item) => item.id !== effect.id));
      setMessage(`${effect.name} was removed from offline effects.`);
    } catch (error) {
      if (aliveRef.current) setMessage(error instanceof Error ? error.message : 'The effect could not be removed.');
    } finally {
      if (aliveRef.current) {
        setBusyId(null);
        setBusyAction(null);
      }
    }
  }, [busyId, tab]);

  const toggleFavourite = useCallback(async (effect: ArEffect) => {
    if (favouriteBusy) return;
    setFavouriteBusy(effect.id);
    setMessage(null);
    const nextFavourite = !favouriteIds.has(effect.id);
    try {
      await setArEffectFavourite(effect.id, nextFavourite);
      if (!aliveRef.current) return;
      setFavouriteIds((current) => {
        const next = new Set(current);
        if (nextFavourite) next.add(effect.id);
        else next.delete(effect.id);
        return next;
      });
      setEffects((current) => current.map((item) => item.id === effect.id ? { ...item, favourited: nextFavourite } : item));
      if (tab === 'favourites' && !nextFavourite) setEffects((current) => current.filter((item) => item.id !== effect.id));
    } catch (error) {
      if (aliveRef.current) setMessage(error instanceof Error ? error.message : 'Favourites could not be updated.');
    } finally {
      if (aliveRef.current) setFavouriteBusy(null);
    }
  }, [favouriteBusy, favouriteIds, tab]);

  const displayed = useMemo(
    () => effects.map((effect) => ({ ...effect, favourited: favouriteIds.has(effect.id) })),
    [effects, favouriteIds],
  );

  return (
    <View>
      <View style={styles.tabs}>
        {(['all', 'favourites', 'offline'] as const).map((item) => (
          <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }}
            onPress={() => setTab(item)}
            style={[styles.tab, { borderBottomColor: tab === item ? theme.accent : theme.border }]}>
            <Text style={{ color: tab === item ? theme.text : theme.textMuted, fontWeight: '700' }}>
              {item === 'all' ? 'All AR' : item === 'favourites' ? 'Favourites' : 'Offline'}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Search AR effects"
        placeholder="Search AR effects" placeholderTextColor={theme.textMuted}
        style={[styles.search, { color: theme.text, backgroundColor: theme.input, borderColor: theme.border }]} />
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryRow} accessibilityLabel="AR effect categories">
        <Pressable accessibilityRole="button" accessibilityState={{ selected: category === '' }} onPress={() => setCategory('')}
          style={[styles.chip, { backgroundColor: category === '' ? theme.accent : theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.chipText, { color: category === '' ? '#111' : theme.text }]}>All</Text>
        </Pressable>
        {categories.map((item) => {
          const selected = category === item.name;
          return (
            <Pressable key={item.name} accessibilityRole="button" accessibilityState={{ selected }}
              onPress={() => setCategory(selected ? '' : item.name)}
              style={[styles.chip, { backgroundColor: selected ? theme.accent : theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.chipText, { color: selected ? '#111' : theme.text }]}>
                {item.name}{item.count ? ` ${item.count}` : ''}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.metaRow}>
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
          {loading ? 'Loading…' : `${displayed.length} effect${displayed.length === 1 ? '' : 's'}`}
          {offline && tab === 'all' ? ' · Offline catalogue' : ''}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Browse new effects online" onPress={() => void refresh()}
          style={styles.refreshButton}>
          <Ionicons name="refresh-outline" size={16} color={theme.accent} />
          <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>Browse new effects online</Text>
        </Pressable>
      </View>
      {message ? <Text accessibilityRole="alert" style={[styles.message, { color: theme.danger }]}>{message}</Text> : null}
      {loading ? (
        <View style={styles.loadingBox}><ActivityIndicator color={theme.accent} /></View>
      ) : displayed.length ? (
        <View style={styles.grid} accessibilityLabel="AR effects catalogue">
          {displayed.map((effect) => (
            <EffectTile key={effect.id} effect={effect} selected={selectedId === effect.id}
              offline={downloadedIds.has(effect.id)} busy={busyId === effect.id}
              action={busyId === effect.id ? busyAction : null}
              onOpen={() => void openEffect(effect)}
              onDownload={() => void download(effect)}
              onRemove={() => void remove(effect)}
              onFavourite={() => void toggleFavourite(effect)}
              favouriteBusy={favouriteBusy === effect.id} />
          ))}
        </View>
      ) : (
        <Text style={{ color: theme.textMuted, paddingVertical: 14 }}>
          {tab === 'favourites'
            ? 'No favourite AR effects yet. Tap the heart on an effect after signing in.'
            : tab === 'offline'
              ? 'No offline AR effects yet. Tap download on an effect to save it.'
              : offline
                ? 'No saved catalogue on this device yet. Connect to the internet to browse new AR effects.'
                : 'No AR effects found.'}
        </Text>
      )}
      <Text style={[styles.licenceNote, { color: theme.textMuted }]}>
        Face tracking: Jeeliz FaceFilter (Apache-2.0, free commercial use). Effects: Esogram original procedural art.
      </Text>
    </View>
  );
}

function MiniEffect({ effect, onPress }: { effect: ArEffect; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Switch to ${effect.name}`} onPress={onPress} style={styles.miniCell}>
      <View style={[styles.miniThumb, { backgroundColor: effect.palette[0] || theme.surface, borderColor: theme.border }]}>
        {effect.thumbnailUrl ? (
          <Image source={{ uri: effect.thumbnailUrl }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        ) : null}
      </View>
      <Text numberOfLines={1} style={styles.miniLabel}>{effect.name}</Text>
    </Pressable>
  );
}

/** Camera shutter carousel: tap neighbours or swipe the shutter to change AR effect. */
export function ArEffectCarousel({ effects, selectedId, onSelect, onBrowse, children }: {
  effects: ArEffect[];
  selectedId?: string | null;
  onSelect: (effect: ArEffect) => void;
  onBrowse: () => void;
  children: ReactNode;
}) {
  const list = effects.length ? effects : [];
  const index = Math.max(0, list.findIndex((effect) => effect.id === selectedId));
  const prev = list.length > 1 ? list[(index - 1 + list.length) % list.length] : null;
  const next = list.length > 1 ? list[(index + 1) % list.length] : null;
  const handlersRef = useRef({ prev, next, onSelect });
  handlersRef.current = { prev, next, onSelect };
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 26 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx < -46 && handlersRef.current.next) handlersRef.current.onSelect(handlersRef.current.next);
      if (gesture.dx > 46 && handlersRef.current.prev) handlersRef.current.onSelect(handlersRef.current.prev);
    },
  }), []);
  return (
    <View style={styles.carousel} accessibilityLabel="AR effect quick carousel">
      <View style={styles.carouselSide}>
        {prev ? <MiniEffect effect={prev} onPress={() => onSelect(prev)} /> : (
          <Pressable accessibilityRole="button" accessibilityLabel="Browse AR effects" onPress={onBrowse} style={styles.miniCell}>
            <View style={styles.miniBrowse}><Ionicons name="sparkles" size={21} color="#fff" /></View>
            <Text style={styles.miniLabel}>AR</Text>
          </Pressable>
        )}
      </View>
      <View {...pan.panHandlers}>{children}</View>
      <View style={styles.carouselSide}>
        {next ? <MiniEffect effect={next} onPress={() => onSelect(next)} /> : (
          <Pressable accessibilityRole="button" accessibilityLabel="Browse AR effects" onPress={onBrowse} style={styles.miniCell}>
            <View style={styles.miniBrowse}><Ionicons name="grid-outline" size={20} color="#fff" /></View>
            <Text style={styles.miniLabel}>More</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', marginBottom: 10 },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
  search: { minHeight: 48, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, marginBottom: 8 },
  categoryRow: { gap: 7, paddingVertical: 4, paddingRight: 12 },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 12, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 8 },
  refreshButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  message: { fontSize: 12, fontWeight: '600', paddingVertical: 6 },
  loadingBox: { paddingVertical: 26, alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  card: { width: '48.5%', borderRadius: 14, borderWidth: 1, padding: 6, marginBottom: 2 },
  cardPreview: { gap: 4 },
  thumb: { width: '100%', aspectRatio: 1, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  thumbBusy: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', gap: 4 },
  thumbBusyText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  newBadge: { position: 'absolute', top: 6, left: 6, backgroundColor: '#ff3b6b', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  newBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  offlineBadge: { position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.62)', borderRadius: 12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  selectedBadge: { position: 'absolute', bottom: 6, right: 6, backgroundColor: '#fff', borderRadius: 12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  cardName: { fontSize: 13, fontWeight: '700' },
  cardCategory: { fontSize: 10, fontWeight: '600' },
  cardActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  cardAction: { minWidth: 44, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  licenceNote: { fontSize: 11, lineHeight: 16, paddingTop: 12 },
  carousel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  carouselSide: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  miniCell: { width: 56, alignItems: 'center', gap: 3 },
  miniThumb: { width: 52, height: 52, borderRadius: 15, borderWidth: 1, overflow: 'hidden' },
  miniBrowse: { width: 52, height: 52, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  miniLabel: { color: '#fff', fontSize: 11, fontWeight: '600', maxWidth: '100%', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 },
});

import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, PanResponder, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { ArEffectThumbnail } from '@/components/effects/ArEffectThumbnail';
import { EffectArtwork } from '@/components/effects/EffectArtwork';
import { AR_EFFECTS as AR_CATALOG } from '@/lib/arEffectCatalog.js';
import type { ArEffect, ArEffectManifest } from '@/lib/arEffects';
import { REEL_EFFECTS, type ReelEffectItem } from '@/lib/reelEffects';
import { ReelEffectThumbnail } from '@/src/components/reel/ReelEffectThumbnail';
import { useEffectFavorites } from '@/lib/hooks/useEffectFavorites';
import { cameraEffectSwatches, editorChromeColors, useTheme } from '@/lib/theme';

const QUICK_AR: ArEffect[] = AR_CATALOG as unknown as ArEffect[];
export const GILDED_MOTH_ID = 'gilded-moth';
export const GILDED_MOTH_EFFECT: ArEffect = {
  id: GILDED_MOTH_ID,
  name: 'Gilded Moth',
  description: 'A sculpted 3D gilded moth masquerade mask that follows your head pose.',
  category: 'Face Masks',
  kind: 'mask3d',
  style: 'gilded-moth',
  palette: ['#F5A623', '#5B2A86', '#23A6A6'],
  tags: ['mask', '3d', 'moth', 'gilded', 'glb'],
  isNew: true,
  trendingRank: 0,
  sortOrder: 0,
  version: 1,
  engine: 'jeeliz-facefilter',
  engineVersion: '3.4.3',
  interactive: true,
  thumbnailUrl: null,
  downloadUrl: '',
  favourited: false,
  licence: {
    name: 'Esogram original procedural effect',
    redistribution: 'Bundled prototype GLB generated for this test mask.',
    commercialUse: 'Allowed inside Esogram; generated geometry, no third-party model or texture.',
    attribution: 'Esogram',
    attributionRequired: false,
  },
};
export const GILDED_MOTH_MANIFEST: ArEffectManifest = {
  id: GILDED_MOTH_EFFECT.id,
  name: GILDED_MOTH_EFFECT.name,
  category: GILDED_MOTH_EFFECT.category,
  kind: GILDED_MOTH_EFFECT.kind,
  style: GILDED_MOTH_EFFECT.style,
  palette: GILDED_MOTH_EFFECT.palette,
  interactive: true,
  version: 1,
  engine: { name: 'jeeliz-facefilter', version: '3.4.3', network: 'NN_4EXPR_1' },
  render: { kind: 'gltf', style: GILDED_MOTH_EFFECT.style, palette: GILDED_MOTH_EFFECT.palette, maxFaces: 1, targetFps: 30 },
  performance: { resolution: '720x1280', maxFaces: 1, preferFrontCamera: true },
  licence: GILDED_MOTH_EFFECT.licence,
};
export const GILDED_MOTH_ENGINE_SOURCE: ArEffect = QUICK_AR.find((item) => item.id === 'mask-cat') ?? QUICK_AR[0];
const QUICK_FACE_IDS = [
  'trending-neon-shades', 'mask-cat', 'animal-puppy', 'beauty-rose',
  'trending-pulse-hearts', 'new-aurora-butterflies', 'new-golden-halo',
  'mask-superhero', 'animal-bunny', 'beauty-glow',
];
const QUICK_BUILTIN_ORDER = [
  'vintage', 'glow', 'sparkle', 'normal', 'sunset', 'neon', 'prism',
  'blur', 'dreamy', 'film', 'confetti', 'aurora',
];
const GOLD_COAST_ID = 'gold-coast';
const QUICK_FACE_SIZE = 58;
const QUICK_FACE_GAP = 14;
const QUICK_NAME_HEIGHT = 24;
const QUICK_STAGE_HEIGHT = 92;

type QuickFace =
  | { key: string; kind: 'ar'; effect: ArEffect }
  | { key: string; kind: 'builtin'; effect: ReelEffectItem }
  | { key: string; kind: 'special'; id: typeof GOLD_COAST_ID; name: string };

const QUICK_ITEMS: QuickFace[] = [];
for (const id of QUICK_BUILTIN_ORDER) {
  const effect = REEL_EFFECTS.find((item) => item.id === id);
  if (effect) QUICK_ITEMS.push({ key: id, kind: 'builtin', effect });
}
QUICK_ITEMS.push({ key: GOLD_COAST_ID, kind: 'special', id: GOLD_COAST_ID, name: 'Gold Coast' });
let gildedMothInserted = false;
for (const id of QUICK_FACE_IDS) {
  const effect = QUICK_AR.find((item) => item.id === id);
  if (effect) QUICK_ITEMS.push({ key: `ar-${id}`, kind: 'ar', effect });
  if (!gildedMothInserted && id === 'mask-cat') {
    QUICK_ITEMS.push({ key: `ar-${GILDED_MOTH_ID}`, kind: 'ar', effect: GILDED_MOTH_EFFECT });
    gildedMothInserted = true;
  }
}
if (!gildedMothInserted) {
  QUICK_ITEMS.push({ key: `ar-${GILDED_MOTH_ID}`, kind: 'ar', effect: GILDED_MOTH_EFFECT });
}

function quickItemLabel(item: QuickFace): string {
  return item.kind === 'special' ? item.name : item.effect.name;
}

function findQuickIndex(
  items: QuickFace[],
  selected: string,
  selectedArId?: string | null,
  selectedSpecialId?: string | null,
  loadingArId?: string | null,
): number {
  if (loadingArId) {
    const loading = items.findIndex((item) => item.kind === 'ar' && item.effect.id === loadingArId);
    if (loading >= 0) return loading;
  }
  if (selectedSpecialId) {
    const special = items.findIndex((item) => item.kind === 'special' && item.id === selectedSpecialId);
    if (special >= 0) return special;
  }
  if (selectedArId) {
    const ar = items.findIndex((item) => item.kind === 'ar' && item.effect.id === selectedArId);
    if (ar >= 0) return ar;
  }
  if (selected && selected !== 'normal') {
    const builtin = items.findIndex((item) => item.kind === 'builtin' && item.effect.id === selected);
    if (builtin >= 0) return builtin;
  }
  const normal = items.findIndex((item) => item.kind === 'builtin' && item.effect.id === 'normal');
  return normal >= 0 ? normal : 0;
}

function GildedMothTrayIcon() {
  const theme = useTheme();
  return (
    <View pointerEvents="none" style={styles.mothIcon}>
      <LinearGradient colors={[theme.ai, editorChromeColors.surface]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.mothWing, styles.mothWingLeft, { backgroundColor: editorChromeColors.effectGold }]} />
      <View style={[styles.mothWing, styles.mothWingRight, { backgroundColor: editorChromeColors.effectGold }]} />
      <View style={[styles.mothWingInner, styles.mothWingInnerLeft, { backgroundColor: editorChromeColors.filterBlue }]} />
      <View style={[styles.mothWingInner, styles.mothWingInnerRight, { backgroundColor: editorChromeColors.filterBlue }]} />
      <View style={[styles.mothBridge, { backgroundColor: theme.accent }]} />
      <View style={[styles.mothJewel, { backgroundColor: editorChromeColors.text }]} />
    </View>
  );
}

/** TikTok-style one-row filter circles. One swipe moves one circle to the centre. */
export function CameraEffectCarousel({ selected, selectedArId, selectedSpecialId, loadingArId, onSelect, onSelectAr, onSelectSpecial, showEffects, children }: {
  selected: string;
  selectedArId?: string | null;
  selectedSpecialId?: string | null;
  loadingArId?: string | null;
  onSelect: (id: string) => void;
  onSelectAr?: (effect: ArEffect) => void;
  onSelectSpecial?: (id: string) => void;
  narrow?: boolean;
  showEffects: boolean;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const step = QUICK_FACE_SIZE + QUICK_FACE_GAP;
  const sidePadding = Math.max(12, width / 2 - QUICK_FACE_SIZE / 2);
  const extraArId = loadingArId || selectedArId;
  const items = useMemo(() => {
    if (!extraArId || QUICK_ITEMS.some((item) => item.kind === 'ar' && item.effect.id === extraArId)) return QUICK_ITEMS;
    const effect = QUICK_AR.find((item) => item.id === extraArId);
    if (!effect) return QUICK_ITEMS;
    return [...QUICK_ITEMS, { key: `ar-${effect.id}`, kind: 'ar' as const, effect }];
  }, [extraArId]);
  const targetIndex = findQuickIndex(items, selected, selectedArId, selectedSpecialId, loadingArId);
  const [displayIndex, setDisplayIndex] = useState(targetIndex);
  const indexRef = useRef(targetIndex);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const callbacksRef = useRef({ onSelect, onSelectAr, onSelectSpecial });
  callbacksRef.current = { onSelect, onSelectAr, onSelectSpecial };
  const stepRef = useRef(step);
  stepRef.current = step;
  const showEffectsRef = useRef(showEffects);
  showEffectsRef.current = showEffects;
  const translateX = useRef(new Animated.Value(-targetIndex * step)).current;
  const currentXRef = useRef(-targetIndex * step);
  const dragBaseRef = useRef(-targetIndex * step);

  useEffect(() => {
    const id = translateX.addListener(({ value }) => { currentXRef.current = value; });
    return () => translateX.removeListener(id);
  }, [translateX]);

  const selectItem = useCallback((item: QuickFace) => {
    if (item.kind === 'special') callbacksRef.current.onSelectSpecial?.(item.id);
    else if (item.kind === 'ar') callbacksRef.current.onSelectAr?.(item.effect);
    else callbacksRef.current.onSelect(item.effect.id);
  }, []);

  const snapTo = useCallback((nextIndex: number, notify: boolean) => {
    const list = itemsRef.current;
    const clamped = Math.max(0, Math.min(list.length - 1, nextIndex));
    const changed = clamped !== indexRef.current;
    indexRef.current = clamped;
    setDisplayIndex(clamped);
    if (notify && changed && list[clamped]) selectItem(list[clamped]);
    const targetX = -clamped * stepRef.current;
    translateX.stopAnimation();
    Animated.spring(translateX, {
      toValue: targetX,
      useNativeDriver: Platform.OS !== 'web',
      tension: 120,
      friction: 12,
      overshootClamping: true,
    }).start(() => { translateX.setValue(targetX); });
  }, [selectItem, translateX]);
  const snapToRef = useRef(snapTo);
  snapToRef.current = snapTo;

  // Lock the circle row to a selection made from the effects sheet or clear button.
  useEffect(() => {
    if (targetIndex === indexRef.current) return;
    indexRef.current = targetIndex;
    setDisplayIndex(targetIndex);
    const targetX = -targetIndex * step;
    translateX.stopAnimation();
    Animated.spring(translateX, {
      toValue: targetX,
      useNativeDriver: Platform.OS !== 'web',
      tension: 120,
      friction: 12,
      overshootClamping: true,
    }).start();
  }, [targetIndex, step, translateX]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => showEffectsRef.current
      && Math.abs(gesture.dx) > 10
      && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
    onMoveShouldSetPanResponderCapture: (_event, gesture) => showEffectsRef.current
      && Math.abs(gesture.dx) > 10
      && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
    onPanResponderGrant: () => {
      translateX.stopAnimation();
      dragBaseRef.current = currentXRef.current;
    },
    onPanResponderMove: (_event, gesture) => {
      const list = itemsRef.current;
      const currentStep = stepRef.current;
      const min = -(list.length - 1) * currentStep;
      let next = dragBaseRef.current + gesture.dx;
      if (next > 0) next *= 0.25;
      if (next < min) next = min + (next - min) * 0.25;
      translateX.setValue(next);
    },
    onPanResponderRelease: (_event, gesture) => {
      const current = indexRef.current;
      const threshold = stepRef.current * 0.22;
      const horizontal = Math.abs(gesture.dx) > Math.abs(gesture.dy);
      let next = current;
      if (horizontal && (gesture.dx < -threshold || gesture.vx < -0.35)) next = Math.min(itemsRef.current.length - 1, current + 1);
      else if (horizontal && (gesture.dx > threshold || gesture.vx > 0.35)) next = Math.max(0, current - 1);
      snapToRef.current(next, true);
    },
    onPanResponderTerminate: () => { snapToRef.current(indexRef.current, false); },
    onPanResponderTerminationRequest: () => false,
  }), [translateX]);

  const centerItem = items[Math.max(0, Math.min(items.length - 1, displayIndex))];
  const centerLabel = centerItem ? quickItemLabel(centerItem) : 'Normal';

  if (!showEffects) return <View style={styles.carouselPlain}>{children}</View>;

  return (
    <View style={styles.carousel} accessibilityLabel="Camera effects">
      <View pointerEvents="none" style={styles.quickNameWrap}>
        <Text style={styles.quickName} numberOfLines={1}>{centerLabel}</Text>
      </View>
      <View style={styles.carouselStage} {...pan.panHandlers}>
        <Animated.View style={[styles.quickTrack, {
          paddingLeft: sidePadding,
          paddingRight: sidePadding,
          transform: [{ translateX }],
        }]}>
          {items.map((item, index) => {
            const active = index === displayIndex;
            if (item.kind === 'special') {
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                  accessibilityState={{ selected: active }}
                  onPress={() => { if (!active) snapToRef.current(index, true); }}
                  style={styles.quickCell}>
                  <View style={[styles.quickFace, active && styles.quickFaceSelected]}>
                    <LinearGradient colors={['#2B8CFF', '#57B8FF', '#F7C948']} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={StyleSheet.absoluteFill} />
                    <View style={styles.goldSun} />
                    <Text style={styles.goldCoastText}>Gold{`\n`}Coast</Text>
                  </View>
                </Pressable>
              );
            }
            if (item.kind === 'ar') {
              const busy = loadingArId === item.effect.id;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.effect.name}
                  accessibilityState={{ selected: active }}
                  onPress={() => { if (!active) snapToRef.current(index, true); }}
                  style={styles.quickCell}>
                  <View style={[styles.quickFace, active && styles.quickFaceSelected]}>
                    {item.effect.id === GILDED_MOTH_ID
                      ? <GildedMothTrayIcon />
                      : <ArEffectThumbnail effect={item.effect} fallbackUri={item.effect.thumbnailUrl} style={StyleSheet.absoluteFill} />}
                    {busy ? <View style={styles.quickBusy}><ActivityIndicator size="small" color="#FFFFFF" /></View> : null}
                  </View>
                </Pressable>
              );
            }
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={item.effect.name}
                accessibilityState={{ selected: active }}
                onPress={() => { if (!active) snapToRef.current(index, true); }}
                style={styles.quickCell}>
                <View style={[styles.quickFace, active && styles.quickFaceSelected]}>
                  {item.effect.id === 'normal'
                    ? <View style={styles.quickNormal}><Ionicons name="ban" size={22} color="#FFFFFF" /></View>
                    : <EffectArtwork effect={item.effect} style={StyleSheet.absoluteFill} />}
                </View>
              </Pressable>
            );
          })}
        </Animated.View>
        <View pointerEvents="box-none" style={styles.shutterOverlay}>{children}</View>
      </View>
    </View>
  );
}

export function CameraEffectStrip({ selected, onSelect, onPhotoBackground, onVideoBackground, photoBackgroundSelected = false, videoBackgroundSelected = false }: {
  selected: string;
  onSelect: (id: string) => void;
  onPhotoBackground?: () => void;
  onVideoBackground?: () => void;
  photoBackgroundSelected?: boolean;
  videoBackgroundSelected?: boolean;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'favorites'>('all');
  const { favorites, busy, error, toggle } = useEffectFavorites();
  const needle = query.trim().toLowerCase();
  const effects = REEL_EFFECTS.filter((effect) =>
    (tab === 'all' || favorites.includes(effect.id)) &&
    (!needle || effect.name.toLowerCase().includes(needle) || effect.id.includes(needle)));
  const onBackground = onVideoBackground ?? onPhotoBackground;
  const isVideoBackground = Boolean(onVideoBackground);
  const backgroundSelected = isVideoBackground ? videoBackgroundSelected : photoBackgroundSelected;
  const showBackground = Boolean(onBackground) && tab === 'all' &&
    (!needle || `${isVideoBackground ? 'video' : 'photo'} background green screen`.includes(needle));
  return (
    <View>
      <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Search camera effects"
        placeholder="Search effects" placeholderTextColor={theme.textMuted}
        style={[styles.search, { color: theme.text, backgroundColor: theme.input, borderColor: theme.border }]} />
      <View style={styles.tabs}>
        {(['all', 'favorites'] as const).map((item) => (
          <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }}
            onPress={() => setTab(item)} style={[styles.tab, { borderBottomColor: tab === item ? theme.accent : theme.border }]}>
            <Text style={{ color: tab === item ? theme.text : theme.textMuted, fontWeight: '700' }}>
              {item === 'all' ? 'All' : 'Favorites'}
            </Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text> : null}
      {!busy && !effects.length && !showBackground ? <Text style={{ color: theme.textMuted }}>
        {needle ? 'No effects found.' : 'Your favorite effects will appear here.'}
      </Text> : null}
      <View style={styles.effectGrid} accessibilityLabel="Camera effects">
        {showBackground ? (
          <View style={styles.effectItem}>
            <Pressable accessibilityRole="button"
              accessibilityLabel={isVideoBackground
                ? (backgroundSelected ? 'Change video green screen background' : 'Choose video green screen background')
                : 'Choose photo background, photos only'}
              accessibilityState={{ selected: backgroundSelected }} onPress={onBackground} style={styles.effectChoice}>
              <View style={[styles.tile, { width: 64, height: 64, borderColor: backgroundSelected ? theme.accent : theme.border,
                borderWidth: backgroundSelected ? 3 : 1 }]}>
                <LinearGradient colors={cameraEffectSwatches.aurora} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill} />
                <Ionicons name="images" size={30} color={editorChromeColors.text} style={styles.tileIcon} />
              </View>
              <Text numberOfLines={1} style={[styles.effectName, { color: theme.text }]}>{isVideoBackground ? 'Video' : 'Photo'}</Text>
            </Pressable>
            <Text style={[styles.backgroundCaption, { color: theme.textMuted }]}>Background</Text>
          </View>
        ) : null}
        {effects.map((effect) => (
          <View key={effect.id} style={styles.effectItem}>
            <Pressable accessibilityRole="button" accessibilityLabel={effect.id === 'normal' ? 'No effect' : effect.name}
              accessibilityState={{ selected: effect.id === selected }} onPress={() => onSelect(effect.id)}
              style={styles.effectChoice}>
              <ReelEffectThumbnail effect={effect} selected={effect.id === selected} size={64}
                borderColor={theme.border} selectedColor={theme.accent} />
              <Text numberOfLines={1} style={[styles.effectName, { color: theme.text }]}>
                {effect.id === 'normal' ? 'None' : effect.name}
              </Text>
            </Pressable>
            {effect.id !== 'normal' ? (
              <Pressable accessibilityRole="button"
                accessibilityLabel={favorites.includes(effect.id) ? `Remove ${effect.name} from favorites` : `Save ${effect.name} to favorites`}
                accessibilityState={{ disabled: busy, selected: favorites.includes(effect.id) }}
                disabled={busy} onPress={() => void toggle(effect.id)} style={styles.favorite}>
                <Ionicons name={favorites.includes(effect.id) ? 'heart' : 'heart-outline'} size={23}
                  color={favorites.includes(effect.id) ? theme.accent : theme.textMuted} />
              </Pressable>
            ) : <View style={styles.favorite} />}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  search: { minHeight: 48, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, marginBottom: 8 },
  tabs: { flexDirection: 'row', marginBottom: 12 },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
  effectGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start' },
  effectItem: { width: '25%', alignItems: 'center' },
  effectChoice: { alignItems: 'center', minHeight: 90, minWidth: 48, maxWidth: '100%', gap: 5 },
  effectName: { fontSize: 13, fontWeight: '700' },
  favorite: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  backgroundCaption: { minHeight: 48, fontSize: 11, textAlign: 'center', paddingTop: 12 },
  carousel: { width: '100%', height: QUICK_NAME_HEIGHT + QUICK_STAGE_HEIGHT, justifyContent: 'flex-end' },
  carouselPlain: {
    height: QUICK_NAME_HEIGHT + QUICK_STAGE_HEIGHT, paddingTop: QUICK_NAME_HEIGHT,
    alignItems: 'center', justifyContent: 'center',
  },
  quickNameWrap: { height: QUICK_NAME_HEIGHT, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  quickName: {
    color: '#FFFFFF', fontSize: 14, fontWeight: '800', textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 4,
  },
  carouselStage: { width: '100%', height: QUICK_STAGE_HEIGHT, justifyContent: 'center' },
  quickTrack: { flexDirection: 'row', alignItems: 'center', gap: QUICK_FACE_GAP, height: QUICK_STAGE_HEIGHT },
  quickRow: { alignItems: 'center', gap: QUICK_FACE_GAP },
  quickCell: { width: QUICK_FACE_SIZE, height: QUICK_FACE_SIZE, alignItems: 'center', justifyContent: 'center' },
  quickFace: {
    width: QUICK_FACE_SIZE, height: QUICK_FACE_SIZE, borderRadius: QUICK_FACE_SIZE / 2,
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: '#1C1C1E',
  },
  quickFaceSelected: { borderWidth: 3, borderColor: '#FFFFFF', transform: [{ scale: 1.5 }], zIndex: 2 },
  mothIcon: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  mothWing: { position: 'absolute', top: '27%', width: '34%', height: '24%', borderRadius: 999 },
  mothWingLeft: { left: '10%', transform: [{ rotate: '-24deg' }] },
  mothWingRight: { right: '10%', transform: [{ rotate: '24deg' }] },
  mothWingInner: { position: 'absolute', top: '33%', width: '17%', height: '11%', borderRadius: 999, opacity: 0.92 },
  mothWingInnerLeft: { left: '20%', transform: [{ rotate: '-18deg' }] },
  mothWingInnerRight: { right: '20%', transform: [{ rotate: '18deg' }] },
  mothBridge: { position: 'absolute', top: '30%', width: '8%', height: '34%', borderRadius: 999 },
  mothJewel: { position: 'absolute', top: '41%', width: '10%', height: '10%', borderRadius: 999 },
  quickNormal: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2C2C2E' },
  quickBusy: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  shutterOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  goldSun: { position: 'absolute', top: 8, right: 10, width: 12, height: 12, borderRadius: 6, backgroundColor: '#FFE28A' },
  goldCoastText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', fontStyle: 'italic', textAlign: 'center', lineHeight: 11, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 2 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  cell: { width: 56, alignItems: 'center', gap: 3 },
  tile: { borderRadius: 15, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileIcon: { textShadowColor: editorChromeColors.iconShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  label: { color: editorChromeColors.text, fontSize: 11, fontWeight: '600', maxWidth: '100%' },
});

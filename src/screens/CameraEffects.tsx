import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { ArEffectThumbnail } from '@/components/effects/ArEffectThumbnail';
import { EffectArtwork } from '@/components/effects/EffectArtwork';
import { AR_EFFECTS as AR_CATALOG } from '@/lib/arEffectCatalog.js';
import type { ArEffect } from '@/lib/arEffects';
import { REEL_EFFECTS, type ReelEffectItem } from '@/lib/reelEffects';
import { ReelEffectThumbnail } from '@/src/components/reel/ReelEffectThumbnail';
import { useEffectFavorites } from '@/lib/hooks/useEffectFavorites';
import { cameraEffectSwatches, editorChromeColors, useTheme } from '@/lib/theme';

const QUICK_AR: ArEffect[] = AR_CATALOG as unknown as ArEffect[];
const QUICK_FACE_IDS = [
  'trending-neon-shades', 'mask-cat', 'animal-puppy', 'beauty-rose',
  'trending-pulse-hearts', 'new-aurora-butterflies', 'new-golden-halo',
  'mask-superhero', 'animal-bunny', 'beauty-glow',
];
const QUICK_BUILTIN_IDS = ['sparkle', 'glow', 'vintage', 'sunset', 'neon', 'prism'];
const GOLD_COAST_ID = 'gold-coast';
const QUICK_FACE_SIZE = 58;
const QUICK_FACE_GAP = 10;
const QUICK_CENTER_INDEX = 2;

type QuickFace =
  | { key: string; kind: 'ar'; effect: ArEffect }
  | { key: string; kind: 'builtin'; effect: ReelEffectItem }
  | { key: string; kind: 'special'; id: typeof GOLD_COAST_ID; name: string };

const QUICK_ITEMS: QuickFace[] = [
  ...QUICK_BUILTIN_IDS.slice(0, 4).map((id): QuickFace => ({
    key: id, kind: 'builtin', effect: REEL_EFFECTS.find((effect) => effect.id === id) ?? REEL_EFFECTS[0],
  })),
  { key: GOLD_COAST_ID, kind: 'special', id: GOLD_COAST_ID, name: 'Gold Coast' },
  ...QUICK_FACE_IDS.map((id): QuickFace => ({
    key: id, kind: 'ar', effect: QUICK_AR.find((effect) => effect.id === id) ?? QUICK_AR[0],
  })),
  ...QUICK_BUILTIN_IDS.slice(4).map((id): QuickFace => ({
    key: id, kind: 'builtin', effect: REEL_EFFECTS.find((effect) => effect.id === id) ?? REEL_EFFECTS[0],
  })),
];

/** Swipeable circular AR and face-filter thumbnails with the Gold Coast location filter. */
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
  const scrollRef = useRef<ScrollView>(null);
  const centered = useRef(false);
  const step = QUICK_FACE_SIZE + QUICK_FACE_GAP;
  const sidePadding = Math.max(12, width / 2 - QUICK_FACE_SIZE / 2);

  useEffect(() => {
    if (!showEffects || centered.current) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ x: step * QUICK_CENTER_INDEX, animated: false });
      centered.current = true;
    }, 40);
    return () => clearTimeout(timer);
  }, [showEffects, step]);

  if (!showEffects) return <View style={styles.carouselPlain}>{children}</View>;

  return (
    <View style={styles.carousel} accessibilityLabel="Camera effects">
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={[styles.quickRow, { paddingHorizontal: sidePadding }]}>
        {QUICK_ITEMS.map((item) => {
          if (item.kind === 'special') {
            const active = selectedSpecialId === item.id;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={item.name}
                accessibilityState={{ selected: active }}
                onPress={() => onSelectSpecial?.(item.id)}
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
            const active = selectedArId === item.effect.id;
            const busy = loadingArId === item.effect.id;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={item.effect.name}
                accessibilityState={{ selected: active }}
                onPress={() => onSelectAr?.(item.effect)}
                style={styles.quickCell}>
                <View style={[styles.quickFace, active && styles.quickFaceSelected]}>
                  <ArEffectThumbnail effect={item.effect} fallbackUri={item.effect.thumbnailUrl} style={StyleSheet.absoluteFill} />
                  {busy ? <View style={styles.quickBusy}><ActivityIndicator size="small" color="#FFFFFF" /></View> : null}
                </View>
              </Pressable>
            );
          }
          const active = !selectedArId && !selectedSpecialId && selected === item.effect.id;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.effect.name}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(item.effect.id)}
              style={styles.quickCell}>
              <View style={[styles.quickFace, active && styles.quickFaceSelected]}>
                <EffectArtwork effect={item.effect} style={StyleSheet.absoluteFill} />
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <View pointerEvents="box-none" style={styles.shutterOverlay}>{children}</View>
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
  carousel: { width: '100%', height: 92, justifyContent: 'center' },
  carouselPlain: { alignItems: 'center', justifyContent: 'center' },
  quickRow: { alignItems: 'center', gap: QUICK_FACE_GAP },
  quickCell: { width: QUICK_FACE_SIZE, height: QUICK_FACE_SIZE, alignItems: 'center', justifyContent: 'center' },
  quickFace: {
    width: QUICK_FACE_SIZE, height: QUICK_FACE_SIZE, borderRadius: QUICK_FACE_SIZE / 2,
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: '#1C1C1E',
  },
  quickFaceSelected: { borderWidth: 3, borderColor: '#FFFFFF' },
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

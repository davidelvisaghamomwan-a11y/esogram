import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { REEL_EFFECTS, type ReelEffectItem } from '@/lib/reelEffects';
import { ReelEffectThumbnail } from '@/src/components/reel/ReelEffectThumbnail';
import { useEffectFavorites } from '@/lib/hooks/useEffectFavorites';
import { cameraEffectSwatches, editorChromeColors, useTheme } from '@/lib/theme';

function EffectButton({ effect, selected, onSelect, withLabel = false }: {
  effect: ReelEffectItem;
  selected: boolean;
  onSelect: (id: string) => void;
  withLabel?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={effect.id === 'normal' ? 'No effect' : effect.name}
      accessibilityState={{ selected }} onPress={() => onSelect(effect.id)} style={styles.cell}>
      <ReelEffectThumbnail effect={effect} selected={selected} size={52} borderColor={theme.border} selectedColor={theme.accent} />
      {withLabel ? <Text numberOfLines={1} style={styles.label}>{effect.id === 'normal' ? 'None' : effect.name}</Text> : null}
    </Pressable>
  );
}

/** Keep the active effect in the shutter and show neighboring effects on either side. */
export function CameraEffectCarousel({ selected, onSelect, narrow, showEffects, children }: {
  selected: string;
  onSelect: (id: string) => void;
  narrow: boolean;
  showEffects: boolean;
  children: ReactNode;
}) {
  const index = Math.max(0, REEL_EFFECTS.findIndex((effect) => effect.id === selected));
  const count = REEL_EFFECTS.length;
  const neighbors = narrow ? 1 : 2;
  const button = (offset: number) => {
    const effect = REEL_EFFECTS[(index + count + offset) % count];
    return <EffectButton key={effect.id} effect={effect} selected={false} onSelect={onSelect} />;
  };
  return (
    <View style={styles.carousel} accessibilityLabel="Camera effects">
      <View style={styles.side}>{showEffects && neighbors > 1 ? button(-2) : null}{showEffects ? button(-1) : null}</View>
      {children}
      <View style={styles.side}>{showEffects ? button(1) : null}{showEffects && neighbors > 1 ? button(2) : null}</View>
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
  carousel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  cell: { width: 56, alignItems: 'center', gap: 3 },
  tile: { borderRadius: 15, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileIcon: { textShadowColor: editorChromeColors.iconShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  label: { color: editorChromeColors.text, fontSize: 11, fontWeight: '600', maxWidth: '100%' },
});

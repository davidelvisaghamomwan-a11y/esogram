import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { REEL_EFFECTS, type ReelEffectItem } from '@/lib/reelEffects';
import EffectOverlay from '../components/reel/EffectOverlay';

function EffectButton({ effect, selected, onSelect, withLabel = false }: {
  effect: ReelEffectItem;
  selected: boolean;
  onSelect: (id: string) => void;
  withLabel?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={effect.id === 'normal' ? 'No effect' : effect.name}
      accessibilityState={{ selected }} onPress={() => onSelect(effect.id)} style={styles.cell}>
      <View style={[styles.circle, selected && styles.active]}>
        <EffectOverlay effect={effect} frameWidth={52} rounded={26} />
        <Ionicons name={effect.id === 'normal' ? 'camera-outline' : 'sparkles-outline'} size={21} color="#FFFFFF" />
      </View>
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

export function CameraEffectStrip({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      accessibilityLabel="Camera effects" contentContainerStyle={styles.strip}>
      {REEL_EFFECTS.map((effect) => (
        <EffectButton key={effect.id} effect={effect} selected={effect.id === selected} onSelect={onSelect} withLabel />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { gap: 10, paddingHorizontal: 14, paddingVertical: 4, backgroundColor: "#252525", borderRadius: 12 },
  carousel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  cell: { width: 56, alignItems: 'center', gap: 3 },
  circle: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: 'transparent', backgroundColor: '#343434', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  active: { borderColor: '#FFFFFF' },
  label: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', maxWidth: '100%' },
});

import { View, Text, StyleSheet, ScrollView, Pressable, PanResponder } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { buildMagicPlan, MAGIC_STYLES, type MagicLook } from './magicStyles';

export function MagicSheet({ look, uri, onChange, onClose, onSliding }: {
  look: MagicLook; uri?: string;
  onChange: (look: MagicLook) => void; onClose: () => void; onSliding: (active: boolean) => void;
}) {
  const dismiss = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderRelease: (_, gesture) => { if (gesture.dy > 32 || gesture.vy > 0.6) onClose(); },
  }), [onClose]);
  return (
    <View style={styles.sheet} accessibilityLabel="Magic styles">
      <View style={styles.grabber} {...dismiss.panHandlers}><View style={styles.handle} /></View>
      <View style={styles.heading}>
        <Ionicons name="sparkles" color="#FFFFFF" size={23} />
        <Text style={styles.title}>Magic</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Reset Magic" onPress={() => onChange({ ...look, style: 'None' })}>
          <Text style={styles.label}>Reset</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {MAGIC_STYLES.map((style) => {
          const selected = look.style === style;
          return (
            <Pressable key={style} accessibilityRole="button" accessibilityLabel={`Magic ${style}`}
              accessibilityState={{ selected }} onPress={() => onChange({ ...look, style })} style={styles.item}>
              <View style={[styles.tile, selected && styles.selected]}>
                {style !== 'None' && uri ? <Image source={{ uri }} contentFit="cover" style={[StyleSheet.absoluteFill, { transform: [{ scale: style === 'Beat Zoom' || style === 'Viral' ? 1.2 : 1 }] }]} /> : null}
                {style === 'None' ? <Ionicons name="ban" size={29} color="#999999" /> :
                  <MagicArtwork look={{ style, intensity: 100 }} />}
              </View>
              <Text style={[styles.label, selected && styles.bold]}>{style}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.intensity}>
        <View style={styles.level}><Text style={styles.label}>Intensity</Text><Text style={styles.label}>{look.intensity}</Text></View>
        <CustomSlider label="Magic intensity" value={look.intensity} min={0} max={100} disabled={look.style === 'None'}
          trackColor="#4E4E4E" fillColor="#FFFFFF" thumbColor="#FFFFFF" onInteractionChange={onSliding}
          onChange={(intensity) => onChange({ ...look, intensity })} onChangeEnd={(intensity) => onChange({ ...look, intensity })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 96, backgroundColor: '#161616', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 16, zIndex: 10 },
  grabber: { height: 22, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#676767' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  title: { flex: 1, color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  row: { gap: 16, paddingHorizontal: 16, paddingBottom: 8 },
  item: { width: 76, alignItems: 'center', gap: 5 },
  tile: { width: 72, height: 96, borderRadius: 12, overflow: 'hidden', backgroundColor: '#2B2B2B', borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: '#FFFFFF' },
  label: { color: '#FFFFFF', fontSize: 14, textAlign: 'center' },
  bold: { fontWeight: '700' },
  intensity: { gap: 4, paddingHorizontal: 16 },
  level: { flexDirection: 'row', justifyContent: 'space-between' },
});

/** Shared art used by the live preview, thumbnails and exported PNG overlays. */
export function MagicArtwork({ look }: { look: MagicLook }) {
  const { opacity, tint } = buildMagicPlan(look, 1);
  if (!opacity) return null;
  const marks = look.style === 'Retro' ? 40 : look.style === 'Dream' ? 12 : 0;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity }]} />
      {look.style === 'Retro' ? <View style={[StyleSheet.absoluteFill, { borderWidth: 10, borderColor: 'black', opacity: opacity * 0.72 }]} /> : null}
      {look.style === 'Neon' ? <View style={[StyleSheet.absoluteFill, { borderWidth: 3, borderColor: '#F94DFF', opacity: opacity * 2 }]} /> : null}
      {look.style === 'Glitch' ? <>
        <View style={{ position: 'absolute', top: '32%', width: '100%', height: '3%', backgroundColor: '#00E5FF', opacity }} />
        <View style={{ position: 'absolute', top: '69%', width: '100%', height: '4%', backgroundColor: '#FF335B', opacity }} />
      </> : null}
      {Array.from({ length: marks }, (_, i) => (
        <Text key={i} style={{ position: 'absolute', left: `${(i * 39 + 17) % 95}%`, top: `${(i * 67 + 11) % 97}%`,
          color: '#FFFFFF', opacity: opacity * 1.5, fontSize: look.style === 'Dream' ? 15 : 7 }}>
          {look.style === 'Dream' ? '✦' : '·'}
        </Text>
      ))}
    </View>
  );
}

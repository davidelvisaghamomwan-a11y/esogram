import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { useFonts } from 'expo-font';
import { useTheme } from '@/lib/theme';
import type { StorySticker } from '@/lib/storyData';
import type { StoryMentionStyle } from '@/types/StoryMention';

type Mention = Extract<StorySticker, { type: 'mention' }>;
const STYLES: StoryMentionStyle[] = ['gradient', 'white', 'black', 'rainbow'];
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function mix(a: string, b: string, amount: number) {
  const part = (value: string, n: number) => parseInt(value.slice(n, n + 2), 16);
  return `rgb(${[1, 3, 5].map((n) => Math.round(part(a, n) * (1 - amount) + part(b, n) * amount)).join(',')})`;
}

export function MentionPill({ mention, onPress }: { mention: Mention; onPress?: () => void }) {
  const theme = useTheme();
  const [fontsReady] = useFonts({ 'Poppins-Bold': Poppins_700Bold });
  const style = mention.style ?? 'gradient';
  const background = style === 'white' ? theme.onAccent : style === 'black' ? theme.mediaBackground : theme.tagRadioTo;
  const foreground = style === 'white' ? theme.mediaBackground : theme.onAccent;
  const stops = style === 'rainbow'
    ? [theme.tagRadioTo, theme.accent, theme.closeFriend, theme.giftAccent, theme.tagRadioFrom]
    : [theme.tagRadioTo, theme.tagRadioFrom];
  const pill = (
    <View style={[styles.pill, { backgroundColor: background }]}>
      {style === 'gradient' || style === 'rainbow' ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={styles.strips}>
            {Array.from({ length: 20 }, (_, i) => {
              const position = (i / 19) * (stops.length - 1);
              const index = Math.min(stops.length - 2, Math.floor(position));
              return <View key={i} style={{ flex: 1, backgroundColor: mix(stops[index], stops[index + 1], position - index) }} />;
            })}
          </View>
        </View>
      ) : null}
      <Text numberOfLines={1} style={[styles.label, fontsReady && styles.bold, { color: foreground }]}>@{mention.username}</Text>
    </View>
  );
  return onPress ? <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Open @${mention.username}`} onPress={onPress}>{pill}</TouchableOpacity> : pill;
}

export function MentionSticker({ mention, width, height, onChange }: {
  mention: Mention;
  width: number;
  height: number;
  onChange: (patch: Partial<Mention>) => void;
}) {
  const latest = useRef(mention);
  latest.current = mention;
  const change = useRef(onChange);
  change.current = onChange;
  const origin = useRef({ x: mention.x, y: mention.y, scale: mention.scale ?? 1 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const gestures = useMemo(() => {
    const pan = Gesture.Pan().minDistance(4).runOnJS(true)
      .onStart(() => { origin.current = { x: latest.current.x, y: latest.current.y, scale: latest.current.scale ?? 1 }; })
      .onUpdate((event) => {
        const patch = { x: clamp(origin.current.x + event.translationX / Math.max(1, width), 0.03, 0.97), y: clamp(origin.current.y + event.translationY / Math.max(1, height), 0.03, 0.97) };
        latest.current = { ...latest.current, ...patch };
        change.current(patch);
      });
    const pinch = Gesture.Pinch().runOnJS(true)
      .onStart(() => { origin.current.scale = latest.current.scale ?? 1; })
      .onUpdate((event) => {
        const scale = clamp(origin.current.scale * event.scale, 0.4, 3);
        latest.current = { ...latest.current, scale };
        change.current({ scale });
      });
    const tap = Gesture.Tap().maxDistance(6).runOnJS(true).onEnd((_event, success) => {
      if (!success) return;
      const current = STYLES.indexOf(latest.current.style ?? 'gradient');
      const style = STYLES[(current + 1) % STYLES.length];
      latest.current = { ...latest.current, style };
      change.current({ style });
    });
    return Gesture.Simultaneous(pan, pinch, tap);
  }, [width, height]);
  return (
    <GestureDetector gesture={gestures}>
      <View accessibilityLabel={`Move, resize or change style of @${mention.username}`} onLayout={(event) => setSize(event.nativeEvent.layout)}
        style={[styles.anchor, { left: `${mention.x * 100}%`, top: `${mention.y * 100}%`, transform: [{ translateX: -size.width / 2 }, { translateY: -size.height / 2 }, { scale: mention.scale ?? 1 }] }]}>
        <MentionPill mention={mention} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute' },
  pill: { overflow: 'hidden', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
  strips: { flex: 1, flexDirection: 'row' },
  label: { fontSize: 20, fontWeight: '700' },
  bold: { fontFamily: 'Poppins-Bold' },
});

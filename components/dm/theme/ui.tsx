/**
 * The small pieces the theme, wallpaper and emoji screens share.
 *
 * No gradient library in this project, so `ChatBackground` paints a vertical
 * gradient as 16 stacked bands. It is one view per band and looks smooth at
 * phone size, and it has no native dependency.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import {
  Animated,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import {
  themeGradient,
  type ChatTheme,
  type WallpaperConfig,
} from '@/data/mockThemes';

/** Mix two #RRGGBB colours. `t` is 0..1. */
function mix(from: string, to: string, t: number): string {
  const parse = (value: string) => {
    const hex = value.replace('#', '');
    return [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16));
  };
  const a = parse(from);
  const b = parse(to);
  const channel = (index: number) => Math.round(a[index] + (b[index] - a[index]) * t);
  return `#${[0, 1, 2].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`;
}

const BANDS = 48;

/**
 * The conversation background: the theme gradient, with your wallpaper over it.
 * Bubbles keep the theme colours — a wallpaper never recolours them.
 */
export function ChatBackground({
  theme,
  wallpaper,
}: {
  theme: ChatTheme;
  wallpaper?: WallpaperConfig;
}) {
  const [top, bottom] = themeGradient(theme);
  const dark = theme.id === 'dark';
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Overlapping bands: a hair of extra height hides sub-pixel gaps. */}
      {Array.from({ length: BANDS }).map((_, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: `${(index * 100) / BANDS}%`,
            height: `${100 / BANDS + 0.8}%`,
            backgroundColor: mix(top, bottom, index / (BANDS - 1)),
          }}
        />
      ))}
      {wallpaper ? (
        wallpaper.imageUrl ? (
          <Image
            source={{ uri: wallpaper.imageUrl }}
            style={[StyleSheet.absoluteFill, { opacity: wallpaper.opacity / 100 }]}
            blurRadius={(wallpaper.blur / 100) * 25}
            resizeMode="cover"
          />
        ) : wallpaper.gradient ? (
          <View style={[StyleSheet.absoluteFill, { opacity: wallpaper.opacity / 100 }]}>
            {Array.from({ length: BANDS }).map((_, index) => (
              <View
                key={index}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${(index * 100) / BANDS}%`,
                  height: `${100 / BANDS + 0.8}%`,
                  backgroundColor: mix(
                    wallpaper.gradient![0],
                    wallpaper.gradient![1],
                    index / (BANDS - 1)
                  ),
                }}
              />
            ))}
          </View>
        ) : (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: wallpaper.color, opacity: wallpaper.opacity / 100 },
            ]}
          />
        )
      ) : null}
      {wallpaper && wallpaper.brightness > 0 ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: '#000000', opacity: (wallpaper.brightness / 100) * 0.6 },
          ]}
        />
      ) : null}
      {/* A dark theme keeps its own scrim so white text stays readable. */}
      {dark && !wallpaper ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} /> : null}
    </View>
  );
}

/** One card in the theme grid: gradient, two bubbles, name and description. */
export function ThemeCard({
  theme,
  current,
  onPress,
  size = 120,
}: {
  theme: ChatTheme;
  current: boolean;
  onPress: () => void;
  size?: number;
}) {
  const appTheme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{ width: size, gap: 6 }}
      accessibilityRole="button"
      accessibilityLabel={`${theme.name} theme${current ? ', current' : ''}`}>
      <View
        style={[
          styles.card,
          { width: size, height: size, borderColor: current ? appTheme.accent : appTheme.border },
        ]}>
        <ChatBackground theme={theme} />
        <View style={styles.bubbleRow}>
          <View style={[styles.other, { backgroundColor: theme.otherBubble }]}>
            <View style={[styles.line, { backgroundColor: theme.otherText, opacity: 0.35 }]} />
          </View>
        </View>
        <View style={[styles.bubbleRow, { justifyContent: 'flex-end' }]}>
          <View style={[styles.own, { backgroundColor: theme.ownBubble }]}>
            <View style={[styles.line, { backgroundColor: theme.ownText, opacity: 0.55 }]} />
          </View>
        </View>
        {current ? (
          <View style={[styles.check, { backgroundColor: appTheme.accent }]}>
            <Ionicons name="checkmark" size={12} color={appTheme.onAccent} />
          </View>
        ) : null}
      </View>
      <Text style={[styles.name, { color: appTheme.text }]} numberOfLines={1}>
        {theme.name}
      </Text>
      <Text style={[styles.desc, { color: appTheme.textMuted }]} numberOfLines={1}>
        {current ? 'Current' : theme.description}
      </Text>
    </Pressable>
  );
}

/**
 * A 0–100 slider with no dependency: drag anywhere on the track.
 * Used for blur, opacity and brightness.
 */
export function ValueSlider({
  label,
  value,
  onChange,
  minLabel,
  maxLabel,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  minLabel?: string;
  maxLabel?: string;
}) {
  const theme = useTheme();
  const width = useRef(0);

  const setFromX = (x: number) => {
    if (!width.current) return;
    const next = Math.max(0, Math.min(100, Math.round((x / width.current) * 100)));
    onChange(next);
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => setFromX(event.nativeEvent.locationX),
      onPanResponderMove: (event) => setFromX(event.nativeEvent.locationX),
    })
  ).current;

  return (
    <View style={styles.sliderRow}>
      <Text style={[styles.sliderLabel, { color: theme.text }]}>{label}</Text>
      <View
        style={[styles.track, { backgroundColor: theme.border }]}
        onLayout={(event) => {
          width.current = event.nativeEvent.layout.width;
        }}
        {...pan.panHandlers}>
        <View style={[styles.fill, { width: `${value}%`, backgroundColor: theme.accent }]} />
        <Animated.View
          style={[
            styles.knob,
            { left: `${value}%`, backgroundColor: theme.background, borderColor: theme.accent },
          ]}
        />
      </View>
      <Text style={[styles.sliderValue, { color: theme.textMuted }]}>
        {value}
        {minLabel || maxLabel ? '%' : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 2, overflow: 'hidden', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  bubbleRow: { flexDirection: 'row', paddingHorizontal: 12 },
  other: { width: 52, height: 18, borderRadius: 9, justifyContent: 'center', paddingHorizontal: 6 },
  own: { width: 60, height: 18, borderRadius: 9, justifyContent: 'center', paddingHorizontal: 6 },
  line: { height: 3, borderRadius: 2, width: '70%' },
  check: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, fontWeight: '700' },
  desc: { fontSize: 12 },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, minHeight: 44 },
  sliderLabel: { width: 84, fontSize: 13, fontWeight: '600' },
  track: { flex: 1, height: 4, borderRadius: 2, justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, height: 4, borderRadius: 2 },
  knob: { position: 'absolute', width: 18, height: 18, borderRadius: 9, borderWidth: 2, marginLeft: -9 },
  sliderValue: { width: 34, textAlign: 'right', fontSize: 12 },
});

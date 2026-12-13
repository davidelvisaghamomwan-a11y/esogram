import { useEffect, useRef } from 'react';
import { Animated, Platform, type TextStyle } from 'react-native';
import type { StoryTextLayer } from '@/lib/storyData';
import { hashtagRoute, mentionRoute, parseCaption } from '@/lib/postText';
import { useTheme } from '@/lib/theme';
import { go } from '@/utils/navigation';

export function storyTextStyle(layer: Pick<StoryTextLayer, 'color' | 'size' | 'font' | 'background' | 'alignment'>): TextStyle {
  return {
    color: layer.color,
    fontSize: layer.size,
    fontWeight: layer.font === 'light' ? '400' : layer.font === 'strong' ? '900' : '700',
    fontStyle: layer.font === 'italic' ? 'italic' : 'normal',
    textAlign: layer.alignment ?? 'center',
    fontFamily: layer.font === 'serif' ? (Platform.OS === 'android' ? 'serif' : 'Georgia')
      : layer.font === 'mono' ? (Platform.OS === 'android' ? 'monospace' : 'Courier') : undefined,
    backgroundColor: layer.background ? 'rgba(0,0,0,0.55)' : 'transparent',
    paddingHorizontal: layer.background ? 8 : 0,
    paddingVertical: layer.background ? 3 : 0,
    borderRadius: 6,
    overflow: 'hidden',
  };
}

/** Shared by the editor and viewer so saved text looks the same in both. */
export function StoryText({ layer, paused = false, interactive = false }: { layer: StoryTextLayer; paused?: boolean; interactive?: boolean }) {
  const theme = useTheme();
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!layer.animated || paused) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => { loop.stop(); opacity.setValue(1); };
  }, [layer.animated, opacity, paused]);
  return <Animated.Text style={[storyTextStyle(layer), { opacity }]}>{interactive ? parseCaption(layer.text).map((part) => part.type === 'text' ? part.value : <Animated.Text key={part.key} style={{ color: theme.accent }} onPress={() => go(part.type === 'mention' ? mentionRoute(part.value) : hashtagRoute(part.value))}>{part.type === 'mention' ? '@' : '#'}{part.value}</Animated.Text>) : layer.text}</Animated.Text>;
}

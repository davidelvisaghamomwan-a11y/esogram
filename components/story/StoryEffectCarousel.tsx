import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { FilterCircle } from '@/components/filters/FilteredLayer';
import { scaleParams, type Filter } from '@/lib/filters';
import { STORY } from '@/lib/storyTheme';

const ITEM_WIDTH = 88;
const CIRCLE_SIZE = 70;

export function StoryEffectCarousel({ filters, selectedId, intensity, thumbUri, onSelect, onLongPress, onCreate }: {
  filters: Filter[];
  selectedId: string;
  intensity: number;
  thumbUri: string;
  onSelect: (filter: Filter) => void;
  onLongPress: (filter: Filter) => void;
  onCreate: () => void;
}) {
  // Applying a filter updates recents and reorders the store. Keep the strip
  // stable until it is closed so the item under the marker cannot jump.
  const [order] = useState(() => filters.map((filter) => filter.id));
  const ordered = order.map((id) => filters.find((filter) => filter.id === id)).filter((filter): filter is Filter => Boolean(filter));
  const orderedRef = useRef(ordered);
  orderedRef.current = ordered;
  const initialIndex = useRef(Math.max(0, ordered.findIndex((filter) => filter.id === selectedId))).current;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const [width, setWidth] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const scrollX = useRef(new Animated.Value(initialIndex * ITEM_WIDTH)).current;
  const aligned = useRef(false);
  const dragging = useRef(false);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!width) return;
    aligned.current = false;
    const index = Math.max(0, orderedRef.current.findIndex((filter) => filter.id === selectedRef.current));
    scrollX.setValue(index * ITEM_WIDTH);
    scrollRef.current?.scrollTo({ x: index * ITEM_WIDTH, animated: false });
    const frame = requestAnimationFrame(() => { aligned.current = true; });
    return () => cancelAnimationFrame(frame);
  }, [scrollX, width]);

  useEffect(() => () => { if (snapTimer.current) clearTimeout(snapTimer.current); }, []);

  const selectAt = (offset: number) => {
    const index = Math.max(0, Math.min(ordered.length - 1, Math.round(offset / ITEM_WIDTH)));
    const filter = ordered[index];
    if (filter && filter.id !== selectedRef.current) {
      selectedRef.current = filter.id;
      onSelect(filter);
    }
  };
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: Platform.OS !== 'web',
    listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!aligned.current) return;
      const offset = event.nativeEvent.contentOffset.x;
      selectAt(offset);
      if (snapTimer.current) clearTimeout(snapTimer.current);
      if (!dragging.current) {
        snapTimer.current = setTimeout(() => {
          const index = Math.max(0, Math.min(ordered.length - 1, Math.round(offset / ITEM_WIDTH)));
          if (Math.abs(offset - index * ITEM_WIDTH) > 1) {
            scrollRef.current?.scrollTo({ x: index * ITEM_WIDTH, animated: true });
          }
        }, 160);
      }
    },
  });

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={ITEM_WIDTH}
          scrollEventThrottle={16}
          onScrollBeginDrag={() => {
            dragging.current = true;
            if (snapTimer.current) clearTimeout(snapTimer.current);
          }}
          onScrollEndDrag={(event) => {
            dragging.current = false;
            const offset = event.nativeEvent.contentOffset.x;
            if (snapTimer.current) clearTimeout(snapTimer.current);
            snapTimer.current = setTimeout(() => {
              const index = Math.max(0, Math.min(ordered.length - 1, Math.round(offset / ITEM_WIDTH)));
              scrollRef.current?.scrollTo({ x: index * ITEM_WIDTH, animated: true });
            }, 160);
          }}
          onScroll={onScroll}
          contentContainerStyle={{ paddingHorizontal: Math.max(0, (width - ITEM_WIDTH) / 2), alignItems: 'center' }}>
          {ordered.map((filter, index) => {
            const selected = filter.id === selectedId;
            const range = [(index - 1) * ITEM_WIDTH, index * ITEM_WIDTH, (index + 1) * ITEM_WIDTH];
            return (
              <Pressable key={filter.id} style={styles.cell} accessibilityRole="radio"
                accessibilityLabel={`${filter.name} filter`} accessibilityState={{ checked: selected }} aria-checked={selected}
                onPress={() => {
                  selectedRef.current = filter.id;
                  onSelect(filter);
                  scrollRef.current?.scrollTo({ x: index * ITEM_WIDTH, animated: false });
                }}
                onLongPress={() => onLongPress(filter)} delayLongPress={320}>
                <Animated.View style={{ opacity: scrollX.interpolate({ inputRange: range, outputRange: [0.5, 0.85, 0.5], extrapolate: 'clamp' }), transform: [{ scale: scrollX.interpolate({ inputRange: range, outputRange: [0.75, 1, 0.75], extrapolate: 'clamp' }) }] }}>
                  <FilterCircle uri={thumbUri} params={scaleParams(filter.params, filter.id === 'original' ? 0 : intensity)} size={CIRCLE_SIZE} selected={false} borderColor={STORY.text} />
                </Animated.View>
                {filter.isFavorite ? <Ionicons name="star" size={12} color={STORY.text} style={styles.star} /> : null}
              </Pressable>
            );
          })}
        </Animated.ScrollView>
      ) : null}
      <View style={styles.marker} pointerEvents="none" />
      <Text style={styles.label} numberOfLines={1}>{ordered.find((filter) => filter.id === selectedId)?.name ?? 'No effect'}</Text>
      <Pressable onPress={onCreate} style={styles.create} accessibilityRole="button" accessibilityLabel="Create a filter">
        <Ionicons name="add-circle-outline" size={24} color={STORY.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { width: ITEM_WIDTH, height: 90, alignItems: 'center', justifyContent: 'center' },
  marker: { position: 'absolute', top: 5, left: '50%', width: 80, height: 80, marginLeft: -40, borderRadius: 40, borderWidth: 3, borderColor: STORY.text },
  label: { color: STORY.text, textAlign: 'center', fontSize: 14, fontWeight: '600', paddingVertical: 10 },
  star: { position: 'absolute', top: 12, right: 12 },
  create: { position: 'absolute', right: 0, bottom: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});

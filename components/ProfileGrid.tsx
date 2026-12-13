/** Three portrait columns within the profile's available width. */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { StoryThumbnail } from '@/components/story/StoryMedia';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';

export type GridItem = {
  key: string;
  id: string;
  type: 'post' | 'reel';
  image: MediaSource;
  views?: number;
  carousel?: boolean;
  video?: boolean;
  sensitive?: boolean;
};

function compact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}K`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

export function ProfileGrid({ items, emptyText, emptyIcon = 'images-outline', loading = false, onPressPost, onPressReel }: {
  items: GridItem[];
  emptyText: string;
  emptyIcon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  onPressPost: (postId: string) => void;
  onPressReel?: (reelId: string) => void;
}) {
  const theme = useTheme();
  const { contentMax } = useLayout();
  const [gridWidth, setGridWidth] = useState(0);
  const tileWidth = Math.max(0, (gridWidth - 2) / 3);

  return (
    <View style={{ width: '100%', maxWidth: contentMax, alignSelf: 'center' }}
      onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
      {items.length === 0 && !loading ? (
        <View style={styles.empty}>
          <Ionicons name={emptyIcon} size={38} color={theme.textMuted} />
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>{emptyText}</Text>
        </View>
      ) : null}
      <View style={styles.grid}>
        {tileWidth > 0 ? items.map((item, index) => (
          <Pressable key={item.key}
            onPress={() => item.type === 'reel' ? onPressReel?.(item.id) : onPressPost(item.id)}
            style={{ width: tileWidth, aspectRatio: 4 / 5, backgroundColor: theme.skeleton }}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.sensitive ? 'sensitive ' : ''}${item.type === 'reel' ? 'reel' : item.carousel ? 'carousel post' : item.video ? 'video post' : 'post'} ${index + 1}`}>
            {item.sensitive ? (
              <View style={[StyleSheet.absoluteFill, styles.center]}>
                <Ionicons name="eye-off-outline" size={24} color={theme.textMuted} />
              </View>
            ) : typeof item.image === 'object' ? (
              <Image source={toImageSource(item.image)} style={styles.tile} resizeMode="cover" />
            ) : (
              <StoryThumbnail uri={item.image} style={styles.tile} />
            )}
            {item.type === 'reel' ? (
              <View style={styles.reelBadge}>
                <Ionicons name="play" size={13} color="#FFFFFF" />
                {typeof item.views === 'number' ? <Text style={styles.badgeText}>{compact(item.views)}</Text> : null}
              </View>
            ) : null}
            {item.carousel || item.video ? (
              <View style={styles.typeBadge}>
                <Ionicons name={item.carousel ? 'copy-outline' : 'videocam'} size={17} color="#FFFFFF" />
              </View>
            ) : null}
          </Pressable>
        )) : null}
      </View>
      {loading ? <View style={styles.footer}><ActivityIndicator color={theme.textMuted} /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 1 },
  tile: { width: '100%', height: '100%' },
  center: { justifyContent: 'center', alignItems: 'center' },
  reelBadge: { position: 'absolute', left: 7, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3 },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  typeBadge: { position: 'absolute', right: 7, top: 6 },
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8, width: '100%' },
  footer: { paddingVertical: 16, alignItems: 'center', width: '100%' },
  emptyText: { fontSize: 14, textAlign: 'center' },
});

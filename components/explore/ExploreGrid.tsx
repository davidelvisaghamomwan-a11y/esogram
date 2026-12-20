import { Ionicons } from '@expo/vector-icons';
import type { ReactElement } from 'react';
import { FlatList, Image, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { toImageSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { ExplorePost } from '@/types/ExplorePost';
import { packExploreRows } from '@/lib/exploreGridRows';

type Props = {
  posts: ExplorePost[];
  onPress: (post: ExplorePost) => void;
  refreshing?: boolean;
  onRefresh?: () => void;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  footer?: ReactElement | null;
  largeTiles?: boolean;
};

export function ExploreGrid({ posts, onPress, refreshing = false, onRefresh, header, empty, footer, largeTiles = false }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { contentMax, safeBottom, gridColumns, gridMaxWidth } = useLayout();
  const wallWidth = Math.min(width, gridMaxWidth);
  const gap = 2;
  const unit = (wallWidth - gap * (gridColumns - 1)) / gridColumns;
  const large = unit * 2 + gap;
  const tile = (post: ExplorePost, size: number) => (
    <TouchableOpacity
      key={post.id}
      accessibilityRole="button"
      accessibilityLabel={`Open ${post.isReel ? 'reel' : 'post'}`}
      onPress={() => onPress(post)}
      style={{ width: size, height: size }}>
      <Image source={toImageSource(post.mediaUrl)} resizeMode="cover" style={[styles.image, { backgroundColor: theme.skeleton }]} />
      {post.isReel ? <Ionicons name="play" size={16} color={theme.overlayText} style={styles.play} /> : null}
      {post.isCarousel ? <Ionicons name="copy" size={18} color={theme.overlayText} style={styles.carousel} /> : null}
    </TouchableOpacity>
  );
  const common = {
    ListHeaderComponent: header,
    ListEmptyComponent: empty,
    ListFooterComponent: footer,
    refreshControl: onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined,
    keyboardShouldPersistTaps: 'handled' as const,
    showsVerticalScrollIndicator: false,
    contentContainerStyle: { width: '100%' as const, maxWidth: gridMaxWidth, alignSelf: 'center' as const, paddingBottom: safeBottom + 24 },
  };
  if (!largeTiles || gridColumns !== 3) {
    return (
      <FlatList
        {...common}
        key={`uniform-${gridColumns}`}
        numColumns={gridColumns}
        columnWrapperStyle={styles.row}
        data={posts}
        keyExtractor={(post) => post.id}
        renderItem={({ item }) => tile(item, unit)}
      />
    );
  }
  return (
    <FlatList
      {...common}
      key="large"
      data={packExploreRows(posts)}
      keyExtractor={(row) => row.key}
      renderItem={({ item }) => item.kind === 'large' ? (
        <View style={styles.row}>
          {tile(item.items[0], large)}
          <View style={styles.stack}>{item.items.slice(1).map((post) => tile(post, unit))}</View>
        </View>
      ) : <View style={styles.row}>{item.items.map((post) => tile(post, unit))}</View>}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 2, marginBottom: 2 },
  stack: { gap: 2 },
  image: { width: '100%', height: '100%' },
  play: { position: 'absolute', bottom: 6, left: 6 },
  carousel: { position: 'absolute', right: 6, top: 6 },
});

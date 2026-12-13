/**
 * Three-column profile grid for Posts, Reels and Tagged.
 *
 * The nested FlatList never scrolls: ProfileScreen's ScrollView owns vertical
 * movement, preserving one continuous profile scroll position. Reel tiles use
 * portrait covers and the Instagram-style play/count/author overlay.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '@/lib/theme';

export type GridItem = {
  key: string;
  id: string;
  type: 'post' | 'reel';
  image: string;
  views?: number;
  username?: string;
  createdAt?: string;
  carousel?: boolean;
};

const MAX_WIDTH = 600;

function compact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}K`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

function timeAgo(value?: string): string {
  if (!value) return '';
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

export function ProfileGrid({
  items,
  emptyText,
  emptyIcon = 'images-outline',
  loading = false,
  onPressPost,
  onPressReel,
}: {
  items: GridItem[];
  emptyText: string;
  emptyIcon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  onPressPost: (postId: string) => void;
  onPressReel?: (reelId: string) => void;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const gridWidth = Math.min(width, MAX_WIDTH);
  const tileWidth = Math.floor((gridWidth - 4) / 3);

  if (items.length === 0) {
    return (
      <View style={[styles.empty, { maxWidth: MAX_WIDTH, alignSelf: 'center' }]}>
        <Ionicons name={emptyIcon} size={38} color={theme.textMuted} />
        <Text style={[styles.emptyText, { color: theme.textMuted }]}>{emptyText}</Text>
        {loading ? <ActivityIndicator color={theme.textMuted} /> : null}
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.key}
      numColumns={3}
      scrollEnabled={false}
      initialNumToRender={items.length}
      removeClippedSubviews={false}
      style={{ width: gridWidth, alignSelf: 'center' }}
      contentContainerStyle={styles.grid}
      columnWrapperStyle={styles.row}
      ListFooterComponent={loading ? (
        <View style={styles.footer}><ActivityIndicator color={theme.textMuted} /></View>
      ) : null}
      renderItem={({ item }) => {
        const isReel = item.type === 'reel';
        return (
          <Pressable
            onPress={() => (isReel ? onPressReel?.(item.id) : onPressPost(item.id))}
            style={{ width: tileWidth, aspectRatio: isReel ? 9 / 16 : 4 / 5, padding: 1 }}
            accessibilityRole="button"
            accessibilityLabel={isReel ? `Play reel by @${item.username ?? 'user'}` : `Open post ${item.id}`}>
            <View style={styles.tileFrame}>
              <Image
                source={item.image ? { uri: item.image } : undefined}
                style={[styles.tile, { backgroundColor: theme.skeleton }]}
                contentFit="cover"
                transition={120}
              />
              {isReel ? (
                <>
                  <View style={styles.playCircle}>
                    <Ionicons name="play" size={19} color="#FFFFFF" />
                  </View>
                  <View style={styles.reelMeta}>
                    <View style={styles.viewsRow}>
                      <Ionicons name="play" size={12} color="#FFFFFF" />
                      <Text style={styles.viewsText}>{compact(item.views ?? 0)}</Text>
                    </View>
                    <Text style={styles.authorText} numberOfLines={1}>
                      @{item.username ?? 'user'}{timeAgo(item.createdAt) ? ` · ${timeAgo(item.createdAt)}` : ''}
                    </Text>
                  </View>
                </>
              ) : null}
              {item.carousel ? (
                <View style={styles.carouselBadge}>
                  <Ionicons name="copy-outline" size={14} color="#FFFFFF" />
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  grid: { paddingVertical: 0 },
  row: { justifyContent: 'flex-start' },
  tileFrame: { flex: 1, overflow: 'hidden', backgroundColor: '#171717' },
  tile: { width: '100%', height: '100%' },
  playCircle: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 43,
    height: 43,
    marginLeft: -21.5,
    marginTop: -21.5,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
  },
  reelMeta: {
    position: 'absolute',
    left: 7,
    right: 5,
    bottom: 7,
    gap: 3,
    paddingTop: 24,
    paddingBottom: 2,
  },
  viewsRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  viewsText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  authorText: { color: '#FFFFFF', fontSize: 11, fontWeight: '500' },
  carouselBadge: { position: 'absolute', right: 7, top: 6 },
  empty: { paddingVertical: 44, alignItems: 'center', gap: 8, width: '100%' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  footer: { paddingVertical: 16, alignItems: 'center', width: '100%' },
});

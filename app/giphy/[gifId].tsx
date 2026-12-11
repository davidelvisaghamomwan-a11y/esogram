/**
 * One GIF — /giphy/:gifId (instaclone://giphy/:gifId)
 *
 * The screen a shared link opens: the GIF at full width, its title, the
 * GIPHY credit and the actions the API terms expect (favorite, share, copy,
 * open on GIPHY).
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GIPHY_COLORS } from '@/config/giphy';
import { gifPreview, type GiphyGif } from '@/lib/giphy';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useGiphyStore } from '@/store/giphyStore';
import { useNotificationStore } from '@/store/notificationStore';
import { goBack } from '@/utils/navigation';

export default function GifDetailScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const router = useRouter();
  const params = useLocalSearchParams<{ gifId?: string }>();
  const gifId = typeof params.gifId === 'string' ? params.gifId : '';
  const [gif, setGif] = useState<GiphyGif | null>(null);
  const [loading, setLoading] = useState(true);
  const favorites = useGiphyStore((state) => state.favorites);
  const toggleFavorite = useGiphyStore((state) => state.toggleFavorite);
  const addRecent = useGiphyStore((state) => state.addRecent);
  const getGifById = useGiphyStore((state) => state.getGifById);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void getGifById(gifId)
      .then((found) => {
        if (!alive) return;
        setGif(found);
        if (found) addRecent(found);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [addRecent, getGifById, gifId]);

  const favorite = Boolean(gif && favorites.some((item) => item.id === gif.id));
  const link = gif ? `https://instaclone.app/giphy/${gif.id}` : '';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/giphy')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>GIF</Text>
        <Pressable
          onPress={() => {
            if (!gif) return;
            Haptics.selectionAsync().catch(() => {});
            void toggleFavorite(gif);
          }}
          style={styles.icon}
          accessibilityRole="button"
          accessibilityLabel={favorite ? 'Remove from favorites' : 'Add to favorites'}
          disabled={!gif}>
          <Ionicons
            name={favorite ? 'star' : 'star-outline'}
            size={22}
            color={favorite ? '#FFC107' : theme.text}
          />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
        </View>
      ) : !gif ? (
        <View style={styles.center}>
          <Text style={[styles.empty, { color: theme.textMuted }]}>
            This GIF is not here. It may have been removed.
          </Text>
        </View>
      ) : (
        <View style={{ padding: layout.gutter, gap: 14 }}>
          <View style={styles.stage}>
            <Image
              source={{ uri: gifPreview(gif) }}
              style={styles.media}
              contentFit="contain"
              autoplay
              accessibilityLabel={gif.title}
            />
            <View style={styles.credit}>
              <Text style={styles.creditText}>GIPHY</Text>
            </View>
          </View>
          <Text style={[styles.caption, { color: theme.text }]} numberOfLines={2}>
            {gif.title}
          </Text>

          <Pressable
            onPress={() => void toggleFavorite(gif)}
            style={[styles.primary, { backgroundColor: theme.accent }]}
            accessibilityRole="button">
            <Ionicons name={favorite ? 'star' : 'star-outline'} size={18} color={theme.onAccent} />
            <Text style={[styles.primaryText, { color: theme.onAccent }]}>
              {favorite ? 'In favorites' : 'Add to favorites'}
            </Text>
          </Pressable>

          <View style={styles.row}>
            <Pressable
              onPress={() => {
                Clipboard.setStringAsync(link).then(() =>
                  useNotificationStore.getState().flash('Link copied')
                );
              }}
              style={[styles.action, { borderColor: theme.border }]}
              accessibilityRole="button">
              <Ionicons name="link-outline" size={18} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>Copy link</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void Share.share({ message: `${gif.title} — ${link}` });
              }}
              style={[styles.action, { borderColor: theme.border }]}
              accessibilityRole="button">
              <Ionicons name="share-outline" size={18} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>Share</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => router.push(`/direct/new?gif=${encodeURIComponent(gif.id)}` as never)}
            style={[styles.action, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Ionicons name="paper-plane-outline" size={18} color={theme.text} />
            <Text style={[styles.actionText, { color: theme.text }]}>Send in a message</Text>
          </Pressable>

          <Text style={[styles.note, { color: theme.textMuted }]}>
            Long-press a GIF in the picker to keep it in Favorites. GIPHY provides these GIFs.
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  empty: { fontSize: 14, textAlign: 'center' },
  stage: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: GIPHY_COLORS.editorBackground,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 260,
  },
  media: { width: '100%', height: 320 },
  credit: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: '#000000',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  creditText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  caption: { fontSize: 14, fontWeight: '700' },
  primary: {
    minHeight: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: { fontSize: 14, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionText: { fontSize: 13, fontWeight: '700' },
  note: { fontSize: 11, lineHeight: 16 },
});

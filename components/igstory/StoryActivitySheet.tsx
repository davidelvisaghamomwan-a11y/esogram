/**
 * Activity sheet for your own story.
 *
 * A dark rounded sheet over the story:
 *  - drag handle on top, X on the top right;
 *  - story thumbnail with its time, the views count and "views" beside it;
 *  - three round buttons on the right: download, send, delete;
 *  - a blue "Boost story" button, shown only when a boost action is passed;
 *  - "Viewers" and a scrolling list of real viewer rows (avatar, bold username,
 *    grey name under it).
 *
 * Real data only: the rows come from the caller (`loadViewers`), which reads
 * `GET /api/stories/:id/viewers`. There are no sample rows and no made-up
 * count. While the request runs the count is a spinner; on a failed request it
 * shows a dash and a short message.
 *
 * Like the rest of the story viewer, the sheet is always dark, whatever the
 * account theme is.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { shortAgo } from './storyInsights';
import type { IgStoryItem } from './InstagramStoryViewer';

const TEXT = '#FFFFFF';
const MUTED = '#A8A8A8';
const SHEET = '#1F1F1F';
const CIRCLE = '#3A3A3A';
const BLUE = '#0095F6';
const HANDLE = '#8E8E8E';

export type StoryActivityViewer = {
  id: string;
  username: string;
  /** Display name from the server; empty when the account has none. */
  name: string;
  avatarUrl: string | null;
};

type Props = {
  visible: boolean;
  item: IgStoryItem | null;
  onClose: () => void;
  /** Reads the real viewer rows. `null` means the request failed. */
  loadViewers: (item: IgStoryItem) => Promise<StoryActivityViewer[] | null>;
  onSend: () => void;
  /** Omitted when deleting is not allowed: the delete button is then hidden. */
  onDelete?: () => void;
  /** Omitted when the app has no story boost function: the Boost button is hidden. */
  onBoost?: () => void;
};

/** The file behind a story item, for download. Text stories have none. */
function mediaFor(item: IgStoryItem): { url: string; ext: string } | null {
  if (item.kind === 'photo') {
    return item.mediaUrl ? { url: item.mediaUrl, ext: 'jpg' } : null;
  }
  if (item.kind === 'video') {
    const source = item.source as unknown;
    let url = '';
    if (typeof source === 'string') url = source;
    else if (source && typeof source === 'object' && 'uri' in source) {
      url = String((source as { uri?: unknown }).uri ?? '');
    }
    return url ? { url, ext: 'mp4' } : null;
  }
  return null;
}

/** The still shown in the story thumbnail. */
function thumbFor(item: IgStoryItem): string | null {
  if (item.kind === 'photo') return item.mediaUrl || null;
  if (item.kind === 'video') return item.posterUrl ?? null;
  return null;
}

export function StoryActivitySheet({
  visible,
  item,
  onClose,
  loadViewers,
  onSend,
  onDelete,
  onBoost,
}: Props) {
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [viewers, setViewers] = useState<StoryActivityViewer[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const sheetY = useRef(new Animated.Value(0)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const loaderRef = useRef(loadViewers);
  loaderRef.current = loadViewers;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Load the real viewer rows each time the sheet opens for an item.
  useEffect(() => {
    if (!visible || !item) return;
    let alive = true;
    setStatus('loading');
    setViewers([]);
    sheetY.setValue(0);
    Promise.resolve(loaderRef.current(item))
      .then((rows) => {
        if (!alive) return;
        if (rows === null) {
          setStatus('error');
          return;
        }
        setViewers(rows);
        setStatus('ready');
      })
      .catch(() => {
        if (alive) setStatus('error');
      });
    return () => {
      alive = false;
    };
    // Only the item identity and visibility decide a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, visible]);

  useEffect(() => {
    if (!toast) return;
    toastOpacity.setValue(0);
    Animated.timing(toastOpacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(toastOpacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(() =>
        setToast(null)
      );
    }, 1800);
    return () => clearTimeout(timer);
  }, [toast, toastOpacity]);

  // Drag the handle down to close. A short drag springs back.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 6,
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) sheetY.setValue(gesture.dy);
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > 90) {
            Animated.timing(sheetY, {
              toValue: 700,
              duration: 160,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }).start(() => closeRef.current());
          } else {
            Animated.spring(sheetY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
      }),
    [sheetY]
  );

  const download = async () => {
    if (!item || downloading) return;
    const media = mediaFor(item);
    if (!media) {
      setToast('This story has no media to download');
      return;
    }
    setDownloading(true);
    try {
      if (Platform.OS === 'web') {
        const link = document.createElement('a');
        link.href = media.url;
        link.download = `esogram-story-${item.id}.${media.ext}`;
        link.target = '_blank';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setToast('Download started');
        return;
      }
      const FileSystem = await import('expo-file-system/legacy');
      const MediaLibrary = await import('expo-media-library');
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        setToast('Allow photo access to download');
        return;
      }
      const target = `${FileSystem.cacheDirectory ?? ''}story-${item.id}.${media.ext}`;
      const downloaded = await FileSystem.downloadAsync(media.url, target);
      await MediaLibrary.saveToLibraryAsync(downloaded.uri);
      setToast('Story saved to your phone');
    } catch {
      setToast('Could not download this story');
    } finally {
      setDownloading(false);
    }
  };

  const renderViewer = ({ item: row }: { item: StoryActivityViewer }) => (
    <View style={styles.row}>
      <Avatar source={row.avatarUrl} name={row.username} size={44} />
      <View style={styles.rowText}>
        <Text style={styles.username} numberOfLines={1}>
          {row.username}
        </Text>
        {row.name ? (
          <Text style={styles.name} numberOfLines={1}>
            {row.name}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (!item) return null;
  const thumb = thumbFor(item);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close activity" />
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 12), transform: [{ translateY: sheetY }] },
          ]}
        >
          <View style={styles.dragArea} {...pan.panHandlers}>
            <View style={styles.handle} />
          </View>
          <Pressable
            onPress={onClose}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={26} color={TEXT} />
          </Pressable>

          <View style={styles.header}>
            <View style={styles.thumb}>
              {thumb ? (
                <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <View style={styles.thumbFallback}>
                  <Ionicons
                    name={item.kind === 'text' ? 'text-outline' : 'image-outline'}
                    size={22}
                    color={MUTED}
                  />
                </View>
              )}
              {thumb ? <View style={styles.thumbShade} /> : null}
              <Text style={styles.thumbTime} numberOfLines={1}>
                {shortAgo(item.createdAt)}
              </Text>
            </View>

            <View style={styles.viewsBlock}>
              {status === 'loading' ? (
                <ActivityIndicator color={TEXT} />
              ) : (
                <Text style={styles.viewsCount}>{status === 'ready' ? viewers.length : '—'}</Text>
              )}
              <Text style={styles.viewsLabel}>views</Text>
            </View>

            <View style={styles.actions}>
              <Pressable
                onPress={() => void download()}
                disabled={downloading}
                style={styles.actionTarget}
                accessibilityRole="button"
                accessibilityLabel="Download story"
              >
                <View style={styles.actionCircle}>
                  {downloading ? (
                    <ActivityIndicator size="small" color={TEXT} />
                  ) : (
                    <Ionicons name="arrow-down" size={20} color={TEXT} />
                  )}
                </View>
              </Pressable>
              <Pressable
                onPress={onSend}
                style={styles.actionTarget}
                accessibilityRole="button"
                accessibilityLabel="Send story"
              >
                <View style={styles.actionCircle}>
                  <Ionicons name="paper-plane" size={18} color={TEXT} />
                </View>
              </Pressable>
              {onDelete ? (
                <Pressable
                  onPress={onDelete}
                  style={styles.actionTarget}
                  accessibilityRole="button"
                  accessibilityLabel="Delete story"
                >
                  <View style={styles.actionCircle}>
                    <Ionicons name="trash-outline" size={20} color={TEXT} />
                  </View>
                </Pressable>
              ) : null}
            </View>
          </View>

          {onBoost ? (
            <Pressable
              onPress={onBoost}
              style={styles.boost}
              accessibilityRole="button"
              accessibilityLabel="Boost story"
            >
              <Text style={styles.boostText}>Boost story</Text>
            </Pressable>
          ) : null}

          <Text style={styles.heading}>Viewers</Text>

          {status === 'loading' ? (
            <ActivityIndicator color={MUTED} style={styles.listLoader} />
          ) : status === 'error' ? (
            <Text style={styles.empty}>Could not load viewers.</Text>
          ) : (
            <FlatList
              data={viewers}
              keyExtractor={(row) => row.id}
              renderItem={renderViewer}
              style={styles.list}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<Text style={styles.empty}>No viewers yet.</Text>}
            />
          )}

          {toast ? (
            <Animated.View style={[styles.toast, { opacity: toastOpacity }]} pointerEvents="none">
              <Text style={styles.toastText}>{toast}</Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    height: '81%',
    backgroundColor: SHEET,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  dragArea: { alignItems: 'center', paddingTop: 8, paddingBottom: 10, minHeight: 30 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: HANDLE },
  close: {
    position: 'absolute',
    top: 4,
    right: 6,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingRight: 8,
    marginTop: 2,
  },
  thumb: {
    width: '17%',
    maxWidth: 72,
    aspectRatio: 5 / 8,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#3A322C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbFallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  thumbShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  thumbTime: { color: TEXT, fontSize: 15, fontWeight: '700' },
  viewsBlock: { flex: 1, marginLeft: 14, justifyContent: 'center', minWidth: 0 },
  viewsCount: { color: TEXT, fontSize: 34, fontWeight: '800', lineHeight: 38 },
  viewsLabel: { color: MUTED, fontSize: 16, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  actionTarget: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  actionCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: CIRCLE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boost: {
    marginHorizontal: 16,
    marginTop: 18,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boostText: { color: TEXT, fontSize: 17, fontWeight: '700' },
  heading: {
    color: TEXT,
    fontSize: 20,
    fontWeight: '800',
    marginHorizontal: 16,
    marginTop: 20,
    marginBottom: 6,
  },
  list: { flex: 1 },
  listContent: { paddingBottom: 12 },
  listLoader: { marginTop: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  rowText: { flex: 1, minWidth: 0 },
  username: { color: TEXT, fontSize: 16, fontWeight: '700' },
  name: { color: MUTED, fontSize: 14, marginTop: 2 },
  empty: { color: MUTED, fontSize: 14, paddingHorizontal: 16, paddingTop: 10 },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 24,
    backgroundColor: 'rgba(0,0,0,0.86)',
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  toastText: { color: TEXT, fontSize: 12, fontWeight: '600' },
});

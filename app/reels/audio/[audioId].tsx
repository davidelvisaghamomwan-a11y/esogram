/**
 * Audio page — /reels/audio/:audioId
 *
 * Deep link: esogram://reels/audio/789
 *            https://esogram.app/reels/audio/789
 *            esogram://audio/789 (the older path re-exports this screen)
 *
 * One sound, found only by its exact audio_id. The header shows the cover,
 * title, creator and the real count of posts using the sound. [Use audio]
 * opens the Create flow with the sound attached. The player autoplays while
 * the page is focused and pauses when the page is left or a reel is opened.
 * The 3:4 grid pages through every visible post that uses this audio, with
 * the original creator's post first and the "Original" badge on its tile.
 */
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { useEvent } from 'expo';
import { useLocalSearchParams } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable as RNPressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { getTrackStreamUrl } from '@/lib/audioPlayback';
import {
  AUDIO_GRID_PAGE_SIZE,
  audioPageFromReels,
  fetchAudioInfo,
  fetchAudioReels,
  formatAudioTime,
  reportAudioRemote,
  saveAudioRemote,
  toAudioTrack,
  type AudioGridItem,
  type AudioInfo,
} from '@/lib/audioPage';
import { formatCount } from '@/lib/reels';
import { useTheme } from '@/lib/theme';
import { openCreateWithAudio } from '@/src/navigation/createFlow';
import { useMusicStore } from '@/store/musicStore';
import { useReelsStore } from '@/store/reelsStore';
import { generateAudioLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';

const TILE_GAP = 2;

function imageUri(value: AudioGridItem['poster'] | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return '';
  return typeof value === 'object' && typeof value.uri === 'string' ? value.uri : '';
}

/* -------------------------------------------------------------------------- */
/* Seek slider: a 48 px touch strip with a draggable dot                      */
/* -------------------------------------------------------------------------- */

function SeekSlider({
  value,
  trackColor,
  fillColor,
  onScrubStart,
  onScrub,
  onScrubEnd,
}: {
  /** 0 to 1. */
  value: number;
  trackColor: string;
  fillColor: string;
  onScrubStart: (ratio: number) => void;
  onScrub: (ratio: number) => void;
  onScrubEnd: (ratio: number) => void;
}) {
  const hostRef = useRef<View>(null);
  const widthRef = useRef(0);
  const leftRef = useRef(0);
  const clamped = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

  const measure = useCallback(() => {
    hostRef.current?.measureInWindow?.((x, _y, width) => {
      leftRef.current = x;
      if (width > 0) widthRef.current = width;
    });
  }, []);

  const ratioFromEvent = useCallback((event: GestureResponderEvent) => {
    const width = widthRef.current || 1;
    const pageX = Number(event.nativeEvent.pageX);
    const local =
      Number.isFinite(pageX) && widthRef.current > 0
        ? pageX - leftRef.current
        : Number(event.nativeEvent.locationX ?? 0);
    return Math.min(1, Math.max(0, local / width));
  }, []);

  return (
    <View
      ref={hostRef}
      onLayout={measure}
      style={styles.seekHit}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(event) => {
        measure();
        onScrubStart(ratioFromEvent(event));
      }}
      onResponderMove={(event) => onScrub(ratioFromEvent(event))}
      onResponderRelease={(event) => onScrubEnd(ratioFromEvent(event))}
      onResponderTerminate={(event) => onScrubEnd(ratioFromEvent(event))}
      accessibilityRole="adjustable"
      accessibilityLabel="Seek audio"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}>
      <View style={[styles.seekTrack, { backgroundColor: trackColor }]}>
        <View
          style={[
            styles.seekFill,
            { width: `${clamped * 100}%`, backgroundColor: fillColor },
          ]}
        />
      </View>
      <View
        pointerEvents="none"
        style={[styles.seekDot, { left: `${clamped * 100}%`, backgroundColor: fillColor }]}
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Audio page                                                                 */
/* -------------------------------------------------------------------------- */

export default function ReelAudioScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { audioId: raw } = useLocalSearchParams<{ audioId?: string }>();
  const audioId = typeof raw === 'string' ? raw : '';
  const focused = useIsFocused();

  const reelsInStore = useReelsStore((state) => state.reels);
  const reelsStatus = useReelsStore((state) => state.status);
  const loadReels = useReelsStore((state) => state.load);
  const savedIds = useMusicStore((state) => state.savedIds);

  const [info, setInfo] = useState<AudioInfo | null>(null);
  const [items, setItems] = useState<AudioGridItem[]>([]);
  const [page, setPage] = useState(1);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [remoteReady, setRemoteReady] = useState(false);
  const [saved, setSaved] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [playing, setPlaying] = useState(true);
  const [position, setPosition] = useState(0);
  const [total, setTotal] = useState(0);
  const [scrubbing, setScrubbing] = useState<number | null>(null);

  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2200);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    []
  );

  const shareLink = useMemo(() => generateAudioLink(audioId), [audioId]);

  // The player plays the audio itself: original sounds use their source clip,
  // catalogue songs stream through the Worker by track id.
  const streamUrl = info?.streamUrl || (audioId ? getTrackStreamUrl({ id: audioId }) : null);
  const player = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    // Time updates run only while this page plays its sound.
    instance.timeUpdateEventInterval = 0;
  });

  const { status: playerStatus } = useEvent(player, 'statusChange', { status: player.status });
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: 0,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });

  useEffect(() => {
    if (reelsStatus === 'idle') void loadReels();
    void useMusicStore.getState().hydrate();
  }, [loadReels, reelsStatus]);

  // Reset the page when another sound opens.
  useEffect(() => {
    setInfo(null);
    setItems([]);
    setPage(1);
    setNextCursor(null);
    setLoading(true);
    setLoadError(null);
    setRemoteReady(false);
    setSaved(false);
    setPlaying(true);
    setPosition(0);
    setTotal(0);
    setScrubbing(null);
  }, [audioId]);

  // Load the header, real count and first grid page by audio_id.
  useEffect(() => {
    if (!audioId) {
      setLoading(false);
      setLoadError('No audio was chosen.');
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const [remoteInfo, firstPage] = await Promise.all([
          fetchAudioInfo(audioId).catch(() => null),
          fetchAudioReels(audioId, 1, AUDIO_GRID_PAGE_SIZE).catch(() => null),
        ]);
        if (!alive) return;
        if (remoteInfo || firstPage) {
          const local = audioPageFromReels(audioId, useReelsStore.getState().reels);
          setInfo(remoteInfo ?? local.info);
          setItems(firstPage ? firstPage.items : local.items);
          setNextCursor(remoteInfo && firstPage ? firstPage.nextCursor : null);
          setSaved(Boolean(remoteInfo?.savedByMe) || useMusicStore.getState().savedIds.includes(audioId));
          setRemoteReady(true);
        } else {
          const local = audioPageFromReels(audioId, useReelsStore.getState().reels);
          setInfo(local.info);
          setItems(local.items);
          setSaved(local.info.savedByMe || useMusicStore.getState().savedIds.includes(audioId));
          setNextCursor(null);
        }
      } catch {
        if (!alive) return;
        const local = audioPageFromReels(audioId, useReelsStore.getState().reels);
        setInfo(local.info);
        setItems(local.items);
        setSaved(useMusicStore.getState().savedIds.includes(audioId));
        setNextCursor(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [audioId]);

  // No API: fill the page from the reels already loaded on the device.
  useEffect(() => {
    if (remoteReady) return;
    const local = audioPageFromReels(audioId, reelsInStore);
    if (!local.items.length) return;
    setInfo((previous) => previous ?? local.info);
    setItems((previous) => {
      if (previous.length > local.items.length) return previous;
      const same =
        previous.length === local.items.length &&
        previous.every((item, index) => item.id === local.items[index].id);
      return same ? previous : local.items;
    });
    setLoading(false);
  }, [audioId, reelsInStore, remoteReady]);

  // Saved state follows the account library as well as the server bookmark.
  useEffect(() => {
    if (audioId && savedIds.includes(audioId)) setSaved(true);
  }, [audioId, savedIds]);

  // Put the loaded video reels in the player store so swiping through the
  // audio grid stays inside this sound.
  useEffect(() => {
    const videos = items.filter((item) => item.mediaKind !== 'image');
    if (videos.length) useReelsStore.getState().mergeReels(videos);
  }, [items]);

  // Load and pause the sound with the page.
  useEffect(() => {
    if (!streamUrl) return;
    try {
      player.replace({ uri: streamUrl });
    } catch {
      // A track that cannot load keeps the page usable.
    }
  }, [player, streamUrl]);

  useEffect(() => {
    if (info?.duration) setTotal((value) => (value > 0 ? value : info.duration || 0));
  }, [info?.duration]);

  useEffect(() => {
    if (playerStatus !== 'readyToPlay') return;
    try {
      const value = Number(player.duration) || 0;
      if (Number.isFinite(value) && value > 0) setTotal(value);
    } catch {
      // The player may already be released.
    }
  }, [player, playerStatus]);

  useEffect(() => {
    try {
      if (playing && focused && streamUrl && playerStatus !== 'error') player.play();
      else player.pause();
    } catch {
      // Leaving the page can release the player; nothing to stop.
    }
  }, [focused, player, playerStatus, playing, streamUrl]);

  // A hidden or paused audio page must not keep sending time updates to JS.
  useEffect(() => {
    try {
      player.timeUpdateEventInterval = playing && focused ? 0.25 : 0;
    } catch {
      // The player may already be released.
    }
  }, [focused, player, playing]);

  useEffect(() => {
    if (scrubbing !== null) return;
    setPosition(Math.max(0, Number(currentTime) || 0));
  }, [currentTime, scrubbing]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await fetchAudioReels(audioId, page + 1, AUDIO_GRID_PAGE_SIZE);
      if (!next) {
        setNextCursor(null);
        return;
      }
      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...next.items.filter((item) => !seen.has(item.id))];
      });
      setPage((value) => value + 1);
      setNextCursor(next.nextCursor);
    } catch {
      // Keep the cursor so the next scroll tries again.
    } finally {
      setLoadingMore(false);
    }
  }, [audioId, loading, loadingMore, nextCursor, page]);

  const togglePlay = () => {
    if (!playing && total > 0 && position >= total - 0.15) {
      try {
        player.currentTime = 0;
      } catch {
        // The player can be released while the page closes.
      }
      setPosition(0);
    }
    setPlaying((value) => !value);
  };

  const startScrub = (ratio: number) => {
    setScrubbing(ratio);
    try {
      player.pause();
    } catch {
      // A released player needs no pause.
    }
  };

  const finishScrub = (ratio: number) => {
    setScrubbing(null);
    const seconds = total > 0 ? ratio * total : 0;
    setPosition(seconds);
    try {
      if (total > 0) player.currentTime = seconds;
      if (playing && focused) player.play();
    } catch {
      // A released player ignores the seek.
    }
  };

  const openTile = (item: AudioGridItem) => {
    setPlaying(false);
    try {
      player.pause();
    } catch {
      // The player can be released during navigation.
    }
    if (item.mediaKind === 'image') {
      go(`/post/${encodeURIComponent(item.id)}`);
      return;
    }
    const order = items
      .filter((entry) => entry.mediaKind !== 'image')
      .map((entry) => entry.id);
    const query = [`order=${encodeURIComponent(order.join(','))}`];
    if (order.includes(item.id)) query.push('source=audio');
    go(`/reel/${encodeURIComponent(item.id)}?${query.join('&')}`);
  };

  const toggleSaved = () => {
    if (!audioId) return;
    const next = !saved;
    setSaved(next);
    if (info) {
      useMusicStore.getState().toggleSave(audioId, toAudioTrack(info, streamUrl));
    }
    notify(next ? 'Saved to Saved Audios' : 'Removed from Saved Audios');
    void saveAudioRemote(audioId, next).catch(() => {
      setSaved(!next);
      notify('Could not update saved audio.');
    });
  };

  const copyLink = async () => {
    await Clipboard.setStringAsync(shareLink);
    setShareOpen(false);
    setMenuOpen(false);
    notify('Audio link copied');
  };

  const shareExternally = async () => {
    setShareOpen(false);
    try {
      await Share.share({ title: info?.title ?? 'Audio', message: shareLink, url: shareLink });
    } catch {
      // Closing the system sheet is not a failure.
    }
  };

  const reportAudio = () => {
    setMenuOpen(false);
    Alert.alert('Report audio?', 'Our team will review this sound.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Report',
        style: 'destructive',
        onPress: () => {
          void reportAudioRemote(audioId, 'audio')
            .then(() => notify('Report sent. Thanks.'))
            .catch(() => notify('Could not send the report.'));
        },
      },
    ]);
  };

  const useAudio = () => {
    if (!info) return;
    openCreateWithAudio({
      id: info.id,
      title: info.isOriginal ? 'Original audio' : info.title,
      artist: info.artist,
      isOriginal: info.isOriginal,
      streamUrl: streamUrl ?? info.streamUrl ?? undefined,
    });
  };

  const openCreator = () => {
    const handle = info?.username || info?.artist;
    if (!handle) return;
    go(`/profile/${encodeURIComponent(handle)}`);
  };

  const isOriginal = Boolean(info?.isOriginal);
  const title = isOriginal ? 'Original audio' : info?.title ?? 'Audio';
  const reelsCount = info?.reelsCount ?? items.length;
  const coverUri = info?.artworkUrl || info?.avatarUrl || '';
  const shownTime = scrubbing !== null ? (total > 0 ? scrubbing * total : 0) : position;
  const progressRatio =
    scrubbing !== null ? scrubbing : total > 0 ? Math.min(1, Math.max(0, position / total)) : 0;
  const remaining = Math.max(0, total - shownTime);
  const tileWidth = Math.floor((width - TILE_GAP * 2) / 3);
  const tileHeight = Math.round((tileWidth * 4) / 3);

  const header = (
    <View>
      {/* Header info: cover art, title, creator and the real reel count */}
      <View style={styles.infoRow}>
        <View style={[styles.cover, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {coverUri ? (
            <Image source={{ uri: coverUri }} style={styles.coverImage} resizeMode="cover" />
          ) : (
            <Ionicons name="musical-notes" size={34} color={theme.textMuted} />
          )}
        </View>
        <View style={styles.infoText}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {title}
          </Text>
          <Pressable
            onPress={openCreator}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Open ${info?.username || info?.artist || 'creator'} profile`}>
            <Text style={[styles.creator, { color: theme.text }]} numberOfLines={1}>
              {info?.username || info?.artist || ' '}
            </Text>
          </Pressable>
          <Text style={[styles.reelCount, { color: theme.textMuted }]}>
            {reelsCount} {reelsCount === 1 ? 'reel' : 'reels'}
          </Text>
        </View>
      </View>

      {/* TikTok-style Use sound pill button */}
      <Pressable
        onPress={useAudio}
        disabled={!info}
        style={[styles.useButton, { backgroundColor: '#FF2856', borderRadius: 999, flexDirection: 'row', gap: 8, opacity: info ? 1 : 0.6 }]}
        accessibilityRole="button"
        accessibilityLabel="Use this sound">
        <Ionicons name="videocam" size={18} color="#FFFFFF" />
        <Text style={[styles.useButtonText, { color: '#FFFFFF' }]}>Use this sound</Text>
      </Pressable>

      {/* Player row: play/pause, draggable seek slider, remaining / total time */}
      <View style={styles.playerRow}>
        <Pressable
          onPress={togglePlay}
          style={styles.playButton}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause audio' : 'Play audio'}>
          <Ionicons name={playing ? 'pause' : 'play'} size={28} color={theme.text} />
        </Pressable>
        <View style={styles.sliderWrap}>
          <SeekSlider
            value={progressRatio}
            trackColor={theme.border}
            fillColor={theme.text}
            onScrubStart={startScrub}
            onScrub={(ratio) => setScrubbing(ratio)}
            onScrubEnd={finishScrub}
          />
        </View>
        <Text
          style={[styles.timeText, { color: theme.text }]}
          accessibilityLabel={`${formatAudioTime(remaining)} remaining of ${formatAudioTime(total)}`}>
          {formatAudioTime(remaining)} / {formatAudioTime(total)}
        </Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Top bar: back, Audio title, share, bookmark, more */}
      <View style={[styles.topBar, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/reels')}
          style={styles.topIcon}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={27} color={theme.text} />
        </Pressable>
        <Text style={[styles.topTitle, { color: theme.text }]}>Audio</Text>
        <Pressable
          onPress={() => setShareOpen(true)}
          style={styles.topIcon}
          accessibilityRole="button"
          accessibilityLabel="Share audio">
          <Ionicons name="paper-plane-outline" size={23} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={toggleSaved}
          style={styles.topIcon}
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Remove audio from saved' : 'Save audio'}
          accessibilityState={{ selected: saved }}>
          <Ionicons
            name={saved ? 'bookmark' : 'bookmark-outline'}
            size={23}
            color={saved ? theme.accent : theme.text}
          />
        </Pressable>
        <Pressable
          onPress={() => setMenuOpen(true)}
          style={styles.topIcon}
          accessibilityRole="button"
          accessibilityLabel="More options">
          <Ionicons name="ellipsis-vertical" size={21} color={theme.text} />
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 28 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={header}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.6}
        ListEmptyComponent={
          loading ? (
            <View style={styles.empty}>
              <ActivityIndicator color={theme.accent} />
            </View>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="musical-notes-outline" size={38} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                {loadError ?? 'No posts use this audio yet.'}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.more}>
              <ActivityIndicator color={theme.accent} />
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const poster = imageUri(item.poster) || imageUri(item.avatar);
          return (
            <Pressable
              onPress={() => openTile(item)}
              style={[styles.tile, { width: tileWidth, height: tileHeight, backgroundColor: theme.surface }]}
              accessibilityRole="button"
              accessibilityLabel={`Open post by ${item.username}, ${formatCount(item.views)} views`}>
              {poster ? (
                <Image source={{ uri: poster }} style={styles.tileImage} resizeMode="cover" />
              ) : (
                <View style={styles.tileFallback}>
                  <Ionicons name="videocam-outline" size={24} color={theme.textMuted} />
                </View>
              )}
              {item.isOriginalCreator ? (
                <View style={styles.originalPill} pointerEvents="none">
                  <Text style={styles.originalPillText}>Original</Text>
                </View>
              ) : null}
              <View style={styles.tileCount} pointerEvents="none">
                <Ionicons name="play" size={12} color="#FFFFFF" />
                <Text style={styles.tileCountText}>{formatCount(item.views)}</Text>
              </View>
            </Pressable>
          );
        }}
      />

      {notice ? (
        <View
          pointerEvents="none"
          style={[
            styles.notice,
            { backgroundColor: theme.elevated, borderColor: theme.border, bottom: insets.bottom + 22 },
          ]}>
          <Text style={[styles.noticeText, { color: theme.text }]}>{notice}</Text>
        </View>
      ) : null}

      {/* Share sheet with the audio link */}
      <Modal visible={shareOpen} transparent animationType="slide" onRequestClose={() => setShareOpen(false)}>
        <View style={styles.modalRoot}>
          <RNPressable style={StyleSheet.absoluteFill} onPress={() => setShareOpen(false)} accessibilityLabel="Close share sheet" />
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.elevated, borderColor: theme.border, paddingBottom: 16 + insets.bottom },
            ]}>
            <Text style={[styles.sheetTitle, { color: theme.text }]}>Share audio</Text>
            <Text style={[styles.sheetLink, { color: theme.textMuted }]} numberOfLines={2}>
              {shareLink}
            </Text>
            <Pressable
              onPress={() => void copyLink()}
              style={[styles.sheetRow, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Copy audio link">
              <Ionicons name="link-outline" size={21} color={theme.text} />
              <Text style={[styles.sheetRowText, { color: theme.text }]}>Copy link</Text>
            </Pressable>
            <Pressable
              onPress={() => void shareExternally()}
              style={[styles.sheetRow, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Share audio with another app">
              <Ionicons name="share-outline" size={21} color={theme.text} />
              <Text style={[styles.sheetRowText, { color: theme.text }]}>Share…</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Three-dot menu: Report audio, Copy link */}
      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.modalRoot}>
          <RNPressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} accessibilityLabel="Close menu" />
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.elevated, borderColor: theme.border, paddingBottom: 16 + insets.bottom },
            ]}>
            <Pressable
              onPress={reportAudio}
              style={[styles.sheetRow, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Report audio">
              <Ionicons name="flag-outline" size={21} color={theme.danger} />
              <Text style={[styles.sheetRowText, { color: theme.danger }]}>Report audio</Text>
            </Pressable>
            <Pressable
              onPress={() => void copyLink()}
              style={[styles.sheetRow, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Copy audio link">
              <Ionicons name="link-outline" size={21} color={theme.text} />
              <Text style={[styles.sheetRowText, { color: theme.text }]}>Copy link</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, fontSize: 20, fontWeight: '700', marginLeft: 2 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 14,
  },
  cover: {
    width: 96,
    height: 96,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImage: { width: '100%', height: '100%' },
  infoText: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 20, fontWeight: '800' },
  creator: { fontSize: 15, fontWeight: '600' },
  reelCount: { fontSize: 14 },
  useButton: {
    minHeight: 48,
    marginHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useButtonText: { fontSize: 16, fontWeight: '700' },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 4,
  },
  playButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  sliderWrap: { flex: 1 },
  seekHit: { height: 48, justifyContent: 'center' },
  seekTrack: { height: 3, borderRadius: 2, overflow: 'hidden' },
  seekFill: { height: 3, borderRadius: 2 },
  seekDot: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    top: 17,
  },
  timeText: { fontSize: 12, fontWeight: '600', minWidth: 78, textAlign: 'right' },
  gridRow: { gap: TILE_GAP, marginBottom: TILE_GAP },
  tile: { overflow: 'hidden' },
  tileImage: { width: '100%', height: '100%' },
  tileFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  originalPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#000000',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  originalPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  tileCount: {
    position: 'absolute',
    left: 7,
    bottom: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tileCountText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 48, paddingHorizontal: 32 },
  emptyText: { fontSize: 14, textAlign: 'center' },
  more: { paddingVertical: 20, alignItems: 'center' },
  notice: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '88%',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  noticeText: { fontSize: 13, fontWeight: '600' },
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    paddingHorizontal: 16,
    gap: 10,
  },
  sheetTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  sheetLink: { fontSize: 12, textAlign: 'center', marginBottom: 4 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheetRowText: { fontSize: 15, fontWeight: '600' },
});

/**
 * Esogram REEL — STICKERS Page (new design, MAIN; overrides the old screen).
 *
 *   ┌──────────────────────────────────┐
 *   │ <           Stickers          ✕  │  white #FFFFFF, black title
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │      (camera) / video    │   │  EMPTY video placeholder #F3F4F6
 *   │   │ USER VIDEO WILL GO HERE  │   │  + dashed border + camera icon +
 *   │   │        — EMPTY —         │   │  YELLOW smiley + PINK hashtag
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │  examples. User video + placed
 *   │ [ 🔍 Search stickers         ]   │  stickers render on top.
 *   │ (Location)(Mention)(Hashtag)(Poll)│
 *   │ (Quiz)(Question)(Music)(GIF)      │  3x4 grid with exact sticker colors
 *   │ (Countdown)(Link)(Time)(Weather)  │
 *   │ [            Done             ]  │  BLUE #2196F3, white text.
 *   └──────────────────────────────────┘
 *
 * STATE: stickers, searchQuery.
 * Sticker interactions: tap selects (blue border); drag moves x/y; pinch
 * resizes 0.5..2 and rotates; corner X deletes; tap selected sticker again
 * opens its edit page (e.g. Hashtag edit text).
 * Location/Mention/Hashtag/Poll/Quiz/Question/GIF/Countdown/Link/Weather open
 * their ReelSticker* edit pages and return here with the sticker on video.
 * Music -> ReelAudio (comes back with a Music sticker + audio). Time adds a
 * Time sticker instantly with the current time.
 * Back -> "Discard stickers?" [Keep / Discard] -> ReelEditor.
 * X -> clears stickers (stickers = []) -> ReelEditor.
 * Done -> ReelEditor with all stickers saved on video.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import StickerVisual from '../components/reel/StickerVisual';
import {
  REEL_STICKER_KINDS,
  SMILEY_COLOR,
  currentTimeLabel,
  stickerEditRoute,
  stickerMeta,
  type ReelStickerItem,
} from '@/lib/reelStickers';
import { useNotificationStore } from '@/store/notificationStore';
import { peekReelDraft, updateReelDraft } from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const MAX_STICKERS = 10;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

/* ---------------- Draggable / pinch / rotate sticker on the video ---------------- */
function PlacedSticker({
  item,
  boxW,
  boxH,
  selected,
  onSelect,
  onOpenEdit,
  onChange,
  onDelete,
}: {
  item: ReelStickerItem;
  boxW: number;
  boxH: number;
  selected: boolean;
  onSelect: () => void;
  onOpenEdit: () => void;
  onChange: (patch: Partial<ReelStickerItem>) => void;
  onDelete: () => void;
}) {
  const latest = useRef(item);
  latest.current = item;
  const startRef = useRef({ x: item.x, y: item.y, size: item.size, rotation: item.rotation });
  const pinchRef = useRef<{ dist: number; angle: number; size: number; rotation: number } | null>(null);
  const movedRef = useRef(false);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onOpenEditRef = useRef(onOpenEdit);
  onOpenEditRef.current = onOpenEdit;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const current = latest.current;
          startRef.current = {
            x: current.x,
            y: current.y,
            size: current.size,
            rotation: current.rotation,
          };
          pinchRef.current = null;
          movedRef.current = false;
          if (!selectedRef.current) onSelectRef.current();
        },
        onPanResponderMove: (event, gesture) => {
          if (Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3) movedRef.current = true;
          const touches = event.nativeEvent.touches;
          if (touches && touches.length >= 2) {
            const a = touches[0];
            const b = touches[1];
            const dist = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
            const angle = (Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) * 180) / Math.PI;
            if (!pinchRef.current) {
              pinchRef.current = {
                dist: Math.max(1, dist),
                angle,
                size: startRef.current.size,
                rotation: startRef.current.rotation,
              };
            }
            onChangeRef.current({
              size: clamp(pinchRef.current.size * (dist / pinchRef.current.dist), 0.5, 2),
              rotation: pinchRef.current.rotation + (angle - pinchRef.current.angle),
            });
            return;
          }
          pinchRef.current = null;
          onChangeRef.current({
            x: clamp(startRef.current.x + gesture.dx / Math.max(1, boxW), 0.08, 0.92),
            y: clamp(startRef.current.y + gesture.dy / Math.max(1, boxH), 0.08, 0.92),
          });
        },
        onPanResponderRelease: () => {
          // A tap on an already selected sticker opens its edit page.
          if (!movedRef.current && selectedRef.current) onOpenEditRef.current();
        },
      }),
    [boxH, boxW],
  );

  const scale = clamp(item.size || 1, 0.5, 2);

  return (
    <View
      style={[
        styles.placed,
        {
          left: `${item.x * 100}%` as `${number}%`,
          top: `${item.y * 100}%` as `${number}%`,
          transform: [
            { translateX: '-50%' },
            { translateY: '-50%' },
            { rotate: `${item.rotation ?? 0}deg` },
            { scale },
          ],
        },
        selected ? styles.placedSelected : null,
      ]}
      {...pan.panHandlers}>
      <StickerVisual item={item} />
      {selected ? (
        <Pressable
          style={styles.deleteHandle}
          onPress={onDelete}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Delete sticker">
          <Ionicons name="close" size={14} color={BLACK} />
        </Pressable>
      ) : null}
    </View>
  );
}

export default function ReelStickers() {
  const insets = useSafeAreaInsets();
  const draft = peekReelDraft();

  const [stickers, setStickers] = useState<ReelStickerItem[]>(draft.stickers);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backOpen, setBackOpen] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const snapshotRef = useRef<string>(JSON.stringify(draft.stickers));
  const stickersRef = useRef(stickers);
  stickersRef.current = stickers;

  const persist = useCallback((next: ReelStickerItem[]) => {
    stickersRef.current = next;
    setStickers(next);
    updateReelDraft({ stickers: next });
  }, []);

  // Refresh the draft when returning from a sticker edit page or ReelAudio.
  useFocusEffect(
    useCallback(() => {
      const current = peekReelDraft();
      let list = current.stickers;
      if (current.audio) {
        const songId = current.audio.id;
        if (!list.some((item) => item.type === 'music' && item.data.songId === songId)) {
          if (list.length < MAX_STICKERS) {
            const end = current.trim.end > current.trim.start ? current.trim.end : current.duration || 30;
            list = [
              ...list,
              {
                id: `music-sticker-${Date.now()}`,
                type: 'music',
                data: { title: current.audio.title, artist: current.audio.artist, songId },
                x: 0.5,
                y: 0.4,
                size: 1,
                rotation: 0,
                start: 0,
                end,
              },
            ];
            updateReelDraft({ stickers: list });
          }
        }
      }
      stickersRef.current = list;
      setStickers(list);
    }, []),
  );

  const video = draft.video;

  const goEditor = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create/reel/edit' as never);
  };

  const onBack = () => {
    if (JSON.stringify(stickersRef.current) !== snapshotRef.current) {
      setBackOpen(true);
      return;
    }
    goEditor();
  };

  const onKeep = () => {
    setBackOpen(false);
    persist(stickersRef.current);
    flash('Stickers kept');
    goEditor();
  };

  const onDiscard = () => {
    setBackOpen(false);
    const draftNow = peekReelDraft();
    // Restore the snapshot taken when this page opened.
    try {
      const restored = JSON.parse(snapshotRef.current) as ReelStickerItem[];
      updateReelDraft({ stickers: restored });
      setStickers(restored);
    } catch {
      setStickers(draftNow.stickers);
    }
    goEditor();
  };

  const onCancelAll = () => {
    persist([]);
    setSelectedId(null);
    flash('Stickers cancelled');
    goEditor();
  };

  const onDone = () => {
    persist(stickersRef.current);
    goEditor();
  };

  const updateItem = (id: string, patch: Partial<ReelStickerItem>) => {
    const next = stickersRef.current.map((item) =>
      item.id === id ? { ...item, ...patch } : item,
    );
    persist(next);
  };

  const deleteItem = (id: string) => {
    const next = stickersRef.current.filter((item) => item.id !== id);
    persist(next);
    if (selectedId === id) setSelectedId(null);
  };

  const openEdit = (item: ReelStickerItem) => {
    const route = stickerEditRoute(item.type);
    if (!route) return;
    if (route === '/reel/audio') {
      router.push('/reel/audio' as never);
      return;
    }
    // Edit pages update this existing sticker when editId is given.
    router.push(`${route}?editId=${encodeURIComponent(item.id)}` as never);
  };

  const onPickKind = (key: ReelStickerItem['type']) => {
    if (stickersRef.current.length >= MAX_STICKERS) {
      flash('You can add up to 10 stickers.');
      return;
    }
    if (key === 'time') {
      const end = draft.trim.end > draft.trim.start ? draft.trim.end : draft.duration || 30;
      const offset = (stickersRef.current.length % 5) * 0.05;
      const next: ReelStickerItem[] = [
        ...stickersRef.current,
        {
          id: `time-sticker-${Date.now()}`,
          type: 'time',
          data: { time: currentTimeLabel() },
          x: 0.5,
          y: 0.4 + offset,
          size: 1,
          rotation: 0,
          start: 0,
          end,
        },
      ];
      persist(next);
      flash('Time sticker added');
      return;
    }
    if (key === 'music') {
      router.push('/reel/audio' as never);
      return;
    }
    router.push(`/reel/sticker/${key}` as never);
  };

  const filteredKinds = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    if (!needle) return REEL_STICKER_KINDS;
    return REEL_STICKER_KINDS.filter(
      (kind) => kind.label.toLowerCase().includes(needle) || kind.key.includes(needle),
    );
  }, [searchQuery]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back <, Stickers, X */}
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Stickers</Text>
        <Pressable style={styles.topIcon} onPress={onCancelAll} accessibilityRole="button" accessibilityLabel="Cancel stickers">
          <Ionicons name="close" size={30} color={BLACK} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Video box: light gray empty placeholder + example stickers, or user's video + placed stickers */}
        <View
          style={styles.videoBox}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setBox({ width, height });
          }}>
          {video ? (
            <Video
              key={video}
              source={{ uri: video }}
              style={styles.userVideo}
              resizeMode={ResizeMode.COVER}
              isMuted
              isLooping
              shouldPlay
              useNativeControls={false}
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="camera-outline" size={56} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE\n— EMPTY —'}</Text>
            </View>
          )}

          {/* Example smiley + hashtag on the empty box (not saved stickers) */}
          {!video && stickers.length === 0 ? (
            <View style={styles.examples} pointerEvents="none">
              <View style={styles.exampleSmiley}>
                <Ionicons name="happy" size={40} color={BLACK} />
              </View>
              <View style={styles.exampleHash}>
                <Text style={styles.exampleHashText}>#</Text>
              </View>
            </View>
          ) : null}

          {/* Placed stickers (user's own) */}
          {stickers.map((item) => (
            <PlacedSticker
              key={item.id}
              item={item}
              boxW={box.width}
              boxH={box.height}
              selected={selectedId === item.id}
              onSelect={() => setSelectedId(item.id)}
              onOpenEdit={() => openEdit(item)}
              onChange={(patch) => updateItem(item.id, patch)}
              onDelete={() => deleteItem(item.id)}
            />
          ))}
        </View>

        {/* Search: light gray #F3F4F6, GRAY #9CA3AF */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={21} color={GRAY} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search stickers"
            placeholderTextColor={GRAY}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search stickers"
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={21} color={GRAY} />
            </Pressable>
          ) : null}
        </View>

        {/* Sticker grid: 4 per row, exact colors */}
        {filteredKinds.length === 0 ? (
          <Text style={styles.emptySearch}>No stickers match that search.</Text>
        ) : (
          <View style={styles.grid}>
            {filteredKinds.map((kind) => (
              <Pressable
                key={kind.key}
                style={styles.gridCell}
                onPress={() => onPickKind(kind.key)}
                accessibilityRole="button"
                accessibilityLabel={`${kind.label} sticker`}>
                <View style={[styles.kindSquare, { backgroundColor: kind.color }]}>
                  <MaterialCommunityIcons
                    name={kind.icon}
                    size={30}
                    color={kind.key === 'quiz' ? BLACK : WHITE}
                  />
                </View>
                <Text style={styles.kindLabel}>{kind.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Bottom Done (BLUE #2196F3, white text) */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable style={styles.doneBtn} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      {/* Back: Discard stickers? [Keep / Discard] */}
      <Modal visible={backOpen} transparent animationType="fade" onRequestClose={() => setBackOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Discard stickers?</Text>
            <Text style={styles.modalText}>Keep saves your stickers on the video. Discard removes the changes.</Text>
            <View style={styles.modalBtns}>
              <Pressable style={styles.modalGray} onPress={onDiscard} accessibilityRole="button" accessibilityLabel="Discard stickers">
                <Text style={styles.modalGrayText}>Discard</Text>
              </Pressable>
              <Pressable style={styles.modalBlue} onPress={onKeep} accessibilityRole="button" accessibilityLabel="Keep stickers">
                <Text style={styles.modalBlueText}>Keep</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  topIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: BLACK, fontSize: 23, fontFamily: fonts2026.sansBold },
  content: { paddingHorizontal: 16, paddingBottom: 12 },
  videoBox: {
    marginTop: 8,
    marginHorizontal: 14,
    height: 290,
    borderRadius: 20,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'visible',
  },
  userVideo: { width: '100%', height: '100%', borderRadius: 18 },
  emptyVideo: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 18,
  },
  emptyText: {
    color: GRAY,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0.4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  examples: {
    position: 'absolute',
    right: 6,
    top: -22,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  exampleSmiley: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: SMILEY_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: WHITE,
  },
  exampleHash: {
    width: 58,
    height: 58,
    borderRadius: 14,
    backgroundColor: '#EC4899',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '18deg' }],
    borderWidth: 3,
    borderColor: WHITE,
  },
  exampleHashText: { color: WHITE, fontSize: 34, fontFamily: fonts2026.sansBold, lineHeight: 38 },
  placed: {
    position: 'absolute',
    padding: 4,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 12,
  },
  placedSelected: { borderColor: BLUE },
  deleteHandle: {
    position: 'absolute',
    top: -10,
    left: -10,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  searchBar: {
    marginTop: 16,
    height: 48,
    borderRadius: 12,
    backgroundColor: BOX_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 17,
    paddingVertical: 0,
    fontFamily: fonts2026.sans,
  },
  emptySearch: {
    color: GRAY,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 26,
    fontFamily: fonts2026.sans,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 16,
  },
  gridCell: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 10,
  },
  kindSquare: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindLabel: {
    color: BLACK,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  bottomBar: { paddingHorizontal: 18, paddingTop: 8, backgroundColor: WHITE },
  doneBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: WHITE,
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
  },
  modalTitle: { color: BLACK, fontSize: 20, fontFamily: fonts2026.sansBold, textAlign: 'center' },
  modalText: {
    color: '#6B7280',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    marginTop: 6,
  },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 20 },
  modalGray: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: BOX_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalGrayText: { color: BLACK, fontSize: 16, fontFamily: fonts2026.sansSemiBold },
  modalBlue: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBlueText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansBold },
});

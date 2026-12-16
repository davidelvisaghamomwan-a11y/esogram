/**
 * Esogram REEL — TRIM Page (new design, MAIN; inside the Reel Flow).
 *
 *   ┌──────────────────────────────────┐
 *   │ <             Trim         Done  │  black #000000, white title,
 *   ├──────────────────────────────────┤  Done BLUE #2196F3 text
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │  (camera)/user video +   │   │  EMPTY user video placeholder:
 *   │   │  WHITE Play button        │   │  #2A2A2A + dashed border.
 *   │   │ USER VIDEO WILL GO HERE    │   │  <Video source={{ uri:
 *   │   │        - EMPTY             │   │  userSelectedVideo }} /> (expo-av)
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │  plays only trimStart..trimEnd.
 *   │ 0:00        ▼ playhead    0:30   │  Time GRAY #9CA3AF; playhead WHITE
 *   │ [❚█ clips #4B4B4B + gray 🖼 ❚█]  │  line + triangle; BLUE #2196F3
 *   │                                  │  handles with WHITE drag lines.
 *   │  ✂ Split   🗑 Delete   ⧉ Duplicate│  Split YELLOW #FACC15, Delete RED
 *   │ [            Done             ]  │  #EF4444, Duplicate BLUE #2196F3.
 *   └──────────────────────────────────┘  Done BLUE #2196F3, white text.
 *
 * STATE: trimStart, trimEnd, playhead, clips, selectedClipId.
 * Back -> "Discard trim changes?" [Keep / Discard] -> ReelEditor.
 * Done -> real FFmpeg Kit cut (trim + concat clips) -> saves the trimmed file
 * in the draft + create store -> returns to ReelEditor, then Next -> ReelShare
 * -> Share publishes the trimmed video.
 * Limits: shorter than 3s -> "Video too short, make it at least 3 seconds.";
 * longer than 90s -> "Trim to 90s or less."; max 10 clips.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { exportTrimmedReel } from '@/lib/media/trimReel';
import { useCreateStore } from '@/store/createStore';
import { useNotificationStore } from '@/store/notificationStore';
import {
  peekReelDraft,
  updateReelDraft,
  type ReelClip,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const YELLOW = '#FACC15';
const RED = '#EF4444';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const CLIP_BG = '#4B4B4B';
const MAX_CLIPS = 10;
const MIN_SECONDS = 3;
const MAX_SECONDS = 90;

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function timeLabel(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export default function ReelTrim() {
  const insets = useSafeAreaInsets();
  const draft = peekReelDraft();
  const storeMedia = useCreateStore.getState().media[0];
  const initialVideo = draft.video ?? storeMedia?.uri ?? null;
  const initialDuration = Math.max(1, draft.duration || storeMedia?.duration || 15);
  const initialClips: ReelClip[] =
    draft.clips.length > 0
      ? draft.clips.map((clip) => ({ ...clip }))
      : [{ id: 'clip-1', start: 0, end: initialDuration }];

  const [video, setVideo] = useState<string | null>(initialVideo);
  const [sourceDuration, setSourceDuration] = useState<number>(initialDuration);
  const [clips, setClips] = useState<ReelClip[]>(initialClips);
  const [selectedClipId, setSelectedClipId] = useState<string>(initialClips[0].id);
  const [playhead, setPlayhead] = useState<number>(initialClips[0].start);
  const [isPlaying, setIsPlaying] = useState(false);
  const [trackW, setTrackW] = useState(0);
  const [backOpen, setBackOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const videoRef = useRef<Video>(null);
  const clipsRef = useRef(clips);
  clipsRef.current = clips;
  const selectedIdRef = useRef(selectedClipId);
  selectedIdRef.current = selectedClipId;
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;
  const durationRef = useRef(sourceDuration);
  durationRef.current = sourceDuration;
  const trackWRef = useRef(trackW);
  trackWRef.current = trackW;
  const playingRef = useRef(false);
  playingRef.current = isPlaying;
  const dragOrigin = useRef(0);

  const selectedClip = useMemo(
    () => clips.find((clip) => clip.id === selectedClipId) ?? clips[0],
    [clips, selectedClipId],
  );
  const trimStart = selectedClip?.start ?? 0;
  const trimEnd = selectedClip?.end ?? sourceDuration;

  // Refresh the source video if the draft changed while away.
  useFocusEffect(
    useCallback(() => {
      const next = peekReelDraft();
      const fallback = useCreateStore.getState().media[0];
      const nextVideo = next.video ?? fallback?.uri ?? null;
      const nextDuration = Math.max(1, next.duration || fallback?.duration || 15);
      if (nextVideo && nextVideo !== video) {
        setVideo(nextVideo);
        setSourceDuration(nextDuration);
        const fresh: ReelClip[] =
          next.clips.length > 0
            ? next.clips.map((clip) => ({ ...clip }))
            : [{ id: 'clip-1', start: 0, end: nextDuration }];
        setClips(fresh);
        setSelectedClipId(fresh[0].id);
        setPlayhead(fresh[0].start);
      }
    }, [video]),
  );

  useEffect(
    () => () => {
      void videoRef.current?.pauseAsync().catch(() => {});
    },
    [],
  );

  /* ---------------- Play only trimStart .. trimEnd ---------------- */
  const seekTo = useCallback(async (seconds: number) => {
    const safe = clamp(seconds, 0, durationRef.current);
    setPlayhead(safe);
    playheadRef.current = safe;
    try {
      await videoRef.current?.setPositionAsync(Math.round(safe * 1000));
    } catch {
      // The video is not loaded yet.
    }
  }, []);

  const pause = useCallback(async () => {
    try {
      await videoRef.current?.pauseAsync();
    } catch {
      // Already paused.
    }
    setIsPlaying(false);
    playingRef.current = false;
  }, []);

  const onPlaybackStatus = useCallback(
    (status: { isLoaded: boolean; positionMillis?: number }) => {
      if (!status.isLoaded || !playingRef.current) return;
      const sec = (status.positionMillis ?? 0) / 1000;
      const list = clipsRef.current;
      const active = list.find((clip) => clip.id === selectedIdRef.current) ?? list[0];
      if (!active) return;
      if (sec >= active.end - 0.02) {
        playingRef.current = false;
        setIsPlaying(false);
        setPlayhead(active.start);
        playheadRef.current = active.start;
        void videoRef.current?.pauseAsync().catch(() => {});
        void videoRef.current?.setPositionAsync(Math.round(active.start * 1000)).catch(() => {});
        return;
      }
      if (sec >= active.start - 0.05) {
        setPlayhead(sec);
        playheadRef.current = sec;
      }
    },
    [],
  );

  const togglePlay = useCallback(async () => {
    if (!video || !videoRef.current) return;
    if (playingRef.current) {
      await pause();
      return;
    }
    const list = clipsRef.current;
    const active = list.find((clip) => clip.id === selectedIdRef.current) ?? list[0];
    if (!active) return;
    let startAt = playheadRef.current;
    if (startAt < active.start + 0.03 || startAt >= active.end - 0.05) startAt = active.start;
    try {
      await videoRef.current.setPositionAsync(Math.round(startAt * 1000));
      await videoRef.current.playAsync();
      setPlayhead(startAt);
      playheadRef.current = startAt;
      setIsPlaying(true);
      playingRef.current = true;
    } catch {
      flash('Could not play the video.');
    }
  }, [pause, video]);

  /* ---------------- Timeline geometry ---------------- */
  const displayTotal = Math.max(
    0.1,
    clips.reduce((sum, clip) => sum + Math.max(0.1, clip.end - clip.start), 0),
  );

  const clipBoxes = useMemo(() => {
    let acc = 0;
    return clips.map((clip) => {
      const span = Math.max(0.1, clip.end - clip.start);
      const leftPct = acc / displayTotal;
      const widthPct = span / displayTotal;
      acc += span;
      return { clip, leftPct, widthPct };
    });
  }, [clips, displayTotal]);

  const selectedBox = clipBoxes.find((box) => box.clip.id === selectedClipId) ?? clipBoxes[0];
  const selectedBoxLeft = selectedBox ? selectedBox.leftPct * trackW : 0;
  const selectedBoxWidth = selectedBox ? Math.max(1, selectedBox.widthPct * trackW) : 1;
  const selectedSpan = Math.max(0.1, (selectedClip?.end ?? 0) - (selectedClip?.start ?? 0));
  const playheadLeft = clamp(
    ((playhead - (selectedClip?.start ?? 0)) / selectedSpan) * selectedBoxWidth,
    0,
    selectedBoxWidth,
  );

  const onTimelineLayout = (event: LayoutChangeEvent) => {
    setTrackW(Math.max(1, event.nativeEvent.layout.width));
  };

  const persistClips = useCallback((next: ReelClip[]) => {
    clipsRef.current = next;
    setClips(next);
  }, []);

  /* ---------------- Left / right blue handles ---------------- */
  const pauseForDrag = useCallback(() => {
    void pause();
  }, [pause]);

  const leftHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const active = clipsRef.current.find((clip) => clip.id === selectedIdRef.current);
          dragOrigin.current = active?.start ?? 0;
          pauseForDrag();
        },
        onPanResponderMove: (_event, gesture) => {
          const list = clipsRef.current;
          const index = list.findIndex((clip) => clip.id === selectedIdRef.current);
          if (index < 0) return;
          const clip = list[index];
          const width = Math.max(1, trackWRef.current);
          const deltaSec = (gesture.dx / width) * Math.max(0.1, list.reduce((s, c) => s + (c.end - c.start), 0));
          const nextStart = clamp(dragOrigin.current + deltaSec, 0, clip.end - 0.5);
          const next = list.map((item, i) => (i === index ? { ...item, start: nextStart } : item));
          persistClips(next);
          setPlayhead(nextStart);
          playheadRef.current = nextStart;
          void videoRef.current?.setPositionAsync(Math.round(nextStart * 1000)).catch(() => {});
        },
        onPanResponderRelease: () => {
          const active = clipsRef.current.find((clip) => clip.id === selectedIdRef.current);
          if (active) void seekTo(active.start);
        },
      }),
    [pauseForDrag, persistClips, seekTo],
  );

  const rightHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          const active = clipsRef.current.find((clip) => clip.id === selectedIdRef.current);
          dragOrigin.current = active?.end ?? 0;
          pauseForDrag();
        },
        onPanResponderMove: (_event, gesture) => {
          const list = clipsRef.current;
          const index = list.findIndex((clip) => clip.id === selectedIdRef.current);
          if (index < 0) return;
          const clip = list[index];
          const width = Math.max(1, trackWRef.current);
          const deltaSec = (gesture.dx / width) * Math.max(0.1, list.reduce((s, c) => s + (c.end - c.start), 0));
          const nextEnd = clamp(
            dragOrigin.current + deltaSec,
            clip.start + 0.5,
            durationRef.current,
          );
          const next = list.map((item, i) => (i === index ? { ...item, end: nextEnd } : item));
          persistClips(next);
        },
        onPanResponderRelease: () => {
          const active = clipsRef.current.find((clip) => clip.id === selectedIdRef.current);
          if (active) {
            const nextPlayhead = clamp(playheadRef.current, active.start, active.end);
            void seekTo(nextPlayhead);
          }
        },
      }),
    [pauseForDrag, persistClips, seekTo],
  );

  /* ---------------- White playhead drag (scrub) ---------------- */
  const playheadPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragOrigin.current = playheadRef.current;
          pauseForDrag();
        },
        onPanResponderMove: (_event, gesture) => {
          const active = clipsRef.current.find((clip) => clip.id === selectedIdRef.current);
          if (!active) return;
          const span = Math.max(0.1, active.end - active.start);
          const width = Math.max(1, selectedBoxWidthRef.current);
          const next = clamp(dragOrigin.current + (gesture.dx / width) * span, active.start, active.end);
          setPlayhead(next);
          playheadRef.current = next;
          void videoRef.current?.setPositionAsync(Math.round(next * 1000)).catch(() => {});
        },
      }),
    [pauseForDrag],
  );

  const selectedBoxWidthRef = useRef(selectedBoxWidth);
  selectedBoxWidthRef.current = selectedBoxWidth;

  /* ---------------- Clip actions ---------------- */
  const selectClip = (clip: ReelClip) => {
    setSelectedClipId(clip.id);
    selectedIdRef.current = clip.id;
    void seekTo(clip.start);
  };

  const onSplit = () => {
    if (!selectedClip) return;
    if (clips.length >= MAX_CLIPS) {
      flash('You can add up to 10 clips.');
      return;
    }
    const at = playheadRef.current;
    if (at <= selectedClip.start + 0.2 || at >= selectedClip.end - 0.2) {
      flash('Move the playhead inside the clip to split it.');
      return;
    }
    const index = clips.findIndex((clip) => clip.id === selectedClip.id);
    const stamp = Date.now();
    const clipA: ReelClip = { id: `clip-${stamp}-a`, start: selectedClip.start, end: at };
    const clipB: ReelClip = { id: `clip-${stamp}-b`, start: at, end: selectedClip.end };
    const next = [...clips];
    next.splice(index, 1, clipA, clipB);
    persistClips(next);
    setSelectedClipId(clipB.id);
    selectedIdRef.current = clipB.id;
    setError(null);
    flash('Clip split into 2 clips');
  };

  const removeSelectedClip = () => {
    if (!selectedClip) return;
    const index = clips.findIndex((clip) => clip.id === selectedClip.id);
    const next = clips.filter((clip) => clip.id !== selectedClip.id);
    persistClips(next);
    const neighbour = next[Math.min(index, next.length - 1)] ?? next[0];
    if (neighbour) {
      setSelectedClipId(neighbour.id);
      selectedIdRef.current = neighbour.id;
      void seekTo(neighbour.start);
    }
    setError(null);
    flash('Clip deleted');
  };

  const onDelete = () => {
    if (clips.length <= 1) {
      setDeleteOpen(true);
      return;
    }
    removeSelectedClip();
  };

  const onDuplicate = () => {
    if (!selectedClip) return;
    if (clips.length >= MAX_CLIPS) {
      flash('You can add up to 10 clips.');
      return;
    }
    const index = clips.findIndex((clip) => clip.id === selectedClip.id);
    const copy: ReelClip = { ...selectedClip, id: `${selectedClip.id}-copy-${Date.now()}` };
    const next = [...clips];
    next.splice(index + 1, 0, copy);
    persistClips(next);
    setSelectedClipId(copy.id);
    selectedIdRef.current = copy.id;
    setError(null);
    flash('Clip duplicated');
  };

  /* ---------------- Back / Done ---------------- */
  const goEditor = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create/reel/edit' as never);
  };

  const onKeepAndBack = () => {
    setBackOpen(false);
    pause();
    if (selectedClip) {
      updateReelDraft({
        trim: { start: selectedClip.start, end: selectedClip.end },
        clips,
      });
    }
    goEditor();
  };

  const onDiscardAndBack = () => {
    setBackOpen(false);
    pause();
    goEditor();
  };

  const onDeleteWholeVideo = () => {
    setDeleteOpen(false);
    pause();
    setVideo(null);
    setClips([]);
    updateReelDraft({
      video: null,
      duration: 15,
      trim: { start: 0, end: 0 },
      clips: [],
      texts: [],
      stickers: [],
    });
    useCreateStore.getState().setMedia([]);
    flash('Video deleted');
    router.replace('/reel/upload' as never);
  };

  const onDone = async () => {
    if (exporting) return;
    if (!video) {
      setError('Pick a video first.');
      return;
    }
    const total = clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);
    if (total < MIN_SECONDS) {
      setError('Video too short, make it at least 3 seconds.');
      return;
    }
    if (total > MAX_SECONDS) {
      setError('Trim to 90s or less.');
      return;
    }
    setError(null);
    pause();
    setExporting(true);
    try {
      const result = await exportTrimmedReel(video, clips);
      const finalDuration = result.durationSec || total;
      const finalClips: ReelClip[] = [{ id: 'clip-1', start: 0, end: finalDuration }];
      const next = peekReelDraft();
      updateReelDraft({
        video: result.uri,
        duration: finalDuration,
        trim: { start: 0, end: finalDuration },
        clips: finalClips,
        // Text and sticker positions stay; audio, effect, timer and speed stay.
        texts: next.texts,
        stickers: next.stickers,
      });
      const current = useCreateStore.getState();
      const original = current.media[0];
      if (original && original.type === 'video') {
        current.setMedia([
          {
            ...original,
            originalUri: original.originalUri ?? original.uri,
            uri: result.uri,
            fileName: 'esogram-reel-trimmed.mp4',
            mimeType: 'video/mp4',
            fileSize: null,
            duration: finalDuration,
            editedExport: true,
          },
        ]);
      }
      flash('Trim saved');
      goEditor();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not trim the video. Try again.');
    } finally {
      setExporting(false);
    }
  };

  const totalTrimmed = clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back <, Trim, Done (BLUE text) */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topIcon}
          onPress={() => setBackOpen(true)}
          disabled={exporting}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle}>Trim</Text>
        <Pressable
          style={styles.topDone}
          onPress={() => void onDone()}
          disabled={exporting}
          accessibilityRole="button"
          accessibilityLabel="Done">
          {exporting ? (
            <ActivityIndicator size="small" color={BLUE} />
          ) : (
            <Text style={styles.topDoneText}>Done</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.body}>
        {/* Video box: empty placeholder + WHITE Play button, or user video (expo-av) */}
        <Pressable
          style={styles.videoBox}
          onPress={() => void togglePlay()}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause preview' : 'Play preview'}>
          {video ? (
            <Video
              key={video}
              ref={videoRef}
              source={{ uri: video }}
              style={styles.userVideo}
              resizeMode={ResizeMode.COVER}
              useNativeControls={false}
              shouldPlay={false}
              onPlaybackStatusUpdate={(status) => onPlaybackStatus(status as { isLoaded: boolean; positionMillis?: number })}
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="videocam-outline" size={64} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}
          {/* WHITE Play / Pause button */}
          <View style={styles.playCircle} pointerEvents="none">
            <Ionicons name={isPlaying ? 'pause' : 'play'} size={34} color={WHITE} />
          </View>
        </Pressable>

        {/* Time row above the timeline: start left, end right, GRAY */}
        <View style={styles.timeRow}>
          <Text style={styles.timeText}>{timeLabel(trimStart)}</Text>
          <Text style={styles.timeText}>{timeLabel(trimEnd)}</Text>
        </View>

        {/* Timeline: gray clips with gray image icons, blue border + handles, white playhead */}
        <View style={styles.timelineWrap}>
          <View style={styles.timelineTrack} onLayout={onTimelineLayout}>
            {trackW > 0
              ? clipBoxes.map(({ clip, leftPct, widthPct }) => {
                  const active = clip.id === selectedClipId;
                  return (
                    <Pressable
                      key={clip.id}
                      style={[
                        styles.clipBlock,
                        {
                          left: leftPct * trackW,
                          width: Math.max(18, widthPct * trackW - 2),
                        },
                        active ? styles.clipBlockActive : null,
                      ]}
                      onPress={() => selectClip(clip)}
                      accessibilityRole="button"
                      accessibilityLabel="Select clip">
                      <MaterialCommunityIcons name="image-outline" size={26} color={GRAY} />
                    </Pressable>
                  );
                })
              : null}

            {/* BLUE trim border around the selected clip */}
            {trackW > 0 && selectedBox ? (
              <View
                pointerEvents="none"
                style={[
                  styles.trimFrame,
                  { left: selectedBoxLeft, width: selectedBoxWidth },
                ]}
              />
            ) : null}

            {/* BLUE left handle with WHITE drag line */}
            {trackW > 0 && selectedBox ? (
              <View
                style={[styles.handle, { left: selectedBoxLeft - 9 }]}
                {...leftHandlePan.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel="Trim start handle">
                <View style={styles.handleLine} />
              </View>
            ) : null}
            {/* BLUE right handle with WHITE drag line */}
            {trackW > 0 && selectedBox ? (
              <View
                style={[styles.handle, { left: selectedBoxLeft + selectedBoxWidth - 9 }]}
                {...rightHandlePan.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel="Trim end handle">
                <View style={styles.handleLine} />
              </View>
            ) : null}

            {/* WHITE playhead line + triangle */}
            {trackW > 0 && selectedBox ? (
              <View
                style={[styles.playheadHit, { left: selectedBoxLeft + playheadLeft - 16 }]}
                {...playheadPan.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel="Playhead">
                <View style={styles.playheadTriangle} />
                <View style={styles.playheadLine} />
              </View>
            ) : null}
          </View>
        </View>

        <Text style={styles.clipMeta}>
          {clips.length} {clips.length === 1 ? 'clip' : 'clips'} · {timeLabel(totalTrimmed)}
        </Text>

        {/* Actions: Split (YELLOW), Delete (RED), Duplicate (BLUE) */}
        <View style={styles.actionsRow}>
          <Pressable
            style={styles.actionBtn}
            onPress={onSplit}
            disabled={exporting}
            accessibilityRole="button"
            accessibilityLabel="Split">
            <Ionicons name="cut-outline" size={30} color={YELLOW} />
            <Text style={styles.actionLabel}>Split</Text>
          </Pressable>
          <Pressable
            style={styles.actionBtn}
            onPress={onDelete}
            disabled={exporting}
            accessibilityRole="button"
            accessibilityLabel="Delete">
            <Ionicons name="trash-outline" size={30} color={RED} />
            <Text style={styles.actionLabel}>Delete</Text>
          </Pressable>
          <Pressable
            style={styles.actionBtn}
            onPress={onDuplicate}
            disabled={exporting}
            accessibilityRole="button"
            accessibilityLabel="Duplicate">
            <Ionicons name="copy-outline" size={30} color={BLUE} />
            <Text style={styles.actionLabel}>Duplicate</Text>
          </Pressable>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {exporting ? <Text style={styles.exportingText}>Cutting your video…</Text> : null}
      </View>

      {/* Bottom Done */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.doneBtn, exporting ? styles.doneBtnBusy : null]}
          onPress={() => void onDone()}
          disabled={exporting}
          accessibilityRole="button"
          accessibilityLabel="Done">
          {exporting ? (
            <ActivityIndicator color={WHITE} />
          ) : (
            <Text style={styles.doneText}>Done</Text>
          )}
        </Pressable>
      </View>

      {/* Back: Discard trim changes? [Keep / Discard] */}
      <Modal visible={backOpen} transparent animationType="fade" onRequestClose={() => setBackOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Discard trim changes?</Text>
            <Text style={styles.modalText}>Keep saves your trim for ReelEditor. Discard goes back without saving it.</Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalGray}
                onPress={onDiscardAndBack}
                accessibilityRole="button"
                accessibilityLabel="Discard trim changes">
                <Text style={styles.modalGrayText}>Discard</Text>
              </Pressable>
              <Pressable
                style={styles.modalBlue}
                onPress={onKeepAndBack}
                accessibilityRole="button"
                accessibilityLabel="Keep trim changes">
                <Text style={styles.modalBlueText}>Keep</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Delete whole video? [Cancel / Delete] */}
      <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={() => setDeleteOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete whole video?</Text>
            <Text style={styles.modalText}>This removes the only clip and returns to ReelUpload with no video.</Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalGray}
                onPress={() => setDeleteOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel">
                <Text style={styles.modalGrayText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalRed}
                onPress={onDeleteWholeVideo}
                accessibilityRole="button"
                accessibilityLabel="Delete video">
                <Text style={styles.modalBlueText}>Delete</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BLACK },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  topIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: WHITE, fontSize: 24, fontFamily: fonts2026.sansBold },
  topDone: {
    minWidth: 64,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  topDoneText: { color: BLUE, fontSize: 18, fontFamily: fonts2026.sansSemiBold },
  body: { flex: 1, paddingHorizontal: 16 },
  videoBox: {
    marginTop: 8,
    marginHorizontal: 22,
    height: 310,
    borderRadius: 20,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userVideo: { width: '100%', height: '100%' },
  emptyVideo: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  emptyText: {
    color: GRAY,
    fontSize: 16,
    lineHeight: 23,
    letterSpacing: 0.4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  playCircle: {
    position: 'absolute',
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: 'rgba(17,24,39,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  timeText: { color: GRAY, fontSize: 16, fontFamily: fonts2026.sansMedium },
  timelineWrap: {
    height: 88,
    borderRadius: 16,
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  timelineTrack: {
    width: '100%',
    height: 62,
    position: 'relative',
  },
  clipBlock: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 10,
    backgroundColor: CLIP_BG,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  clipBlockActive: { backgroundColor: '#5A5A5A' },
  trimFrame: {
    position: 'absolute',
    top: -3,
    bottom: -3,
    borderWidth: 2,
    borderColor: BLUE,
    borderRadius: 10,
  },
  handle: {
    position: 'absolute',
    top: -8,
    width: 18,
    height: 78,
    borderRadius: 8,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  handleLine: {
    width: 3,
    height: 34,
    borderRadius: 2,
    backgroundColor: WHITE,
  },
  playheadHit: {
    position: 'absolute',
    top: -16,
    width: 32,
    height: 96,
    alignItems: 'center',
    zIndex: 7,
  },
  playheadTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: WHITE,
    marginBottom: -1,
  },
  playheadLine: {
    width: 2,
    flex: 1,
    backgroundColor: WHITE,
  },
  clipMeta: {
    color: GRAY,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    fontFamily: fonts2026.sans,
  },
  actionsRow: {
    flexDirection: 'row',
    marginTop: 18,
    justifyContent: 'space-around',
  },
  actionBtn: { alignItems: 'center', gap: 6, minWidth: 86, paddingVertical: 4 },
  actionLabel: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansMedium },
  errorText: {
    color: RED,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 14,
    fontFamily: fonts2026.sansMedium,
  },
  exportingText: {
    color: GRAY,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    fontFamily: fonts2026.sans,
  },
  bottomBar: { paddingHorizontal: 18, paddingTop: 8, backgroundColor: BLACK },
  doneBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnBusy: { opacity: 0.75 },
  doneText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1A1A1A',
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
  },
  modalTitle: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  modalText: {
    color: GRAY,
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
    backgroundColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalGrayText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansSemiBold },
  modalBlue: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalRed: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBlueText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansBold },
});

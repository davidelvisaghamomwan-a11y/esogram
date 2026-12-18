/**
 * TikTok-style media editor. Opened from the Create flow for one or more picked
 * videos, or for a photo. Keeps its timeline in useEditorStore.
 *
 * Videos post through publishVideoReel, and a timeline with edits is rendered
 * first. A photo stays on the canvas, its text and stickers are placed on it,
 * and the whole frame is captured and posted through publishSinglePhotoPost.
 *
 * Working now: preview with trim-aware looping, trim start/end on the active
 * clip, split at playhead, delete clip, speed (0.5x, 1x, 2x), text overlays
 * (add, edit, background, remove, timed by the playhead), emoji stickers, drag
 * to move, pinch to resize, twist to rotate, drop on the trash zone to delete,
 * caption, audience, and Post.
 *
 * Not here yet: stickers beyond emoji, draw, filters, music, voiceover,
 * captions, drafts.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, PixelRatio, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { captureRef } from 'react-native-view-shot';
import { publishSinglePhotoPost } from '@/lib/media/publishPost';
import { publishVideoReel } from '@/lib/media/publishReel';
import { makeTimelineExportPlan, renderEditorTimeline, type TimelineOverlay } from '@/lib/media/editorTimeline';
import type { PostAudience } from '@/lib/api';
import type { CreateAudience, CreateMedia, CreateSettings } from '@/store/createStore';
import {
  useEditorStore,
  MIN_CLIP_SECONDS,
  clipOutputDuration,
  timelineDuration,
  timelineStartOf,
} from '@/src/store/editorStore';
import type { MediaAsset } from '@/src/types/create';
import { useTheme, type ThemeColors } from '@/lib/theme';
import { TOUCH_TARGET as TOUCH } from '@/lib/layout';
import { DraggableOverlay, OverlayPlacement, StickerOverlayNode, TextOverlayNode, TRASH_ZONE_HEIGHT } from './overlays';

// Corner radii; sizes and colours come from lib/layout.ts and lib/theme.tsx.
const radius = { md: 16, pill: 999 } as const;

const AUDIENCES: { value: PostAudience; label: string }[] = [
  { value: 'EVERYONE', label: 'Everyone' },
  { value: 'FOLLOWERS_ONLY', label: 'Followers' },
  { value: 'CLOSE_FRIENDS', label: 'Close friends' },
];

// The photo post flow names its audiences differently from the reel API.
const PHOTO_AUDIENCE: Record<PostAudience, CreateAudience> = {
  EVERYONE: 'Everyone',
  FOLLOWERS_ONLY: 'Followers only',
  CLOSE_FRIENDS: 'Close friends',
};

const PHOTO_SETTINGS: CreateSettings = { hideLikes: false, disableComments: false, hideFromFeed: false, allowRemix: false };

const SPEEDS = [0.5, 1, 2];
const TRIM_STEP_SECONDS = 0.5;
const STICKER_EMOJI = ['😀', '🔥', '❤️', '⭐', '🎉'];
const CAPTURE_WIDTH = 360;
const CAPTURE_HEIGHT = 640;

export type TikTokStyleEditorProps = {
  assets: MediaAsset[];
  /** Speed chosen on the camera (0.5, 1 or 2). Used only when the timeline starts. */
  initialSpeed?: number;
  onClose: () => void;
  onPosted: () => void;
};

type Progress = { value: number; label: string };
type Selection = { kind: 'text' | 'sticker'; id: string } | null;

export default function TikTokStyleEditor({ assets, initialSpeed = 1, onClose, onPosted }: TikTokStyleEditorProps) {
  const colors = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // All picked media: several videos for a reel, or one photo for a photo post.
  const videos = useMemo(() => assets, [assets]);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const clips = useEditorStore((state) => state.clips);
  const currentClip = useEditorStore((state) => state.currentClip);
  const trimStart = useEditorStore((state) => state.trimStart);
  const trimEnd = useEditorStore((state) => state.trimEnd);
  const speed = useEditorStore((state) => state.speed);
  const playhead = useEditorStore((state) => state.playhead);
  const texts = useEditorStore((state) => state.texts);
  const stickers = useEditorStore((state) => state.stickers);
  const setSpeed = useEditorStore((state) => state.setSpeed);
  const setCurrentClip = useEditorStore((state) => state.setCurrentClip);
  const setPlayhead = useEditorStore((state) => state.setPlayhead);
  const trimActiveClip = useEditorStore((state) => state.trimActiveClip);
  const splitAtPlayhead = useEditorStore((state) => state.splitAtPlayhead);
  const discardClip = useEditorStore((state) => state.discardClip);
  const addText = useEditorStore((state) => state.addText);
  const updateText = useEditorStore((state) => state.updateText);
  const removeText = useEditorStore((state) => state.removeText);
  const addSticker = useEditorStore((state) => state.addSticker);
  const removeSticker = useEditorStore((state) => state.removeSticker);
  const setOverlayTransform = useEditorStore((state) => state.setOverlayTransform);

  const videoRef = useRef<Video>(null);
  const captureView = useRef<View>(null);
  const frameRef = useRef<View>(null);
  const [captureNode, setCaptureNode] = useState<ReactNode>(null);
  const [playing, setPlaying] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<PostAudience>('EVERYONE');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Start a fresh timeline from the picked videos; the store is shared app-wide.
  useEffect(() => {
    if (videos.length) useEditorStore.getState().initEditor(videos, 'reel', { speed: initialSpeed });
    return () => abortRef.current?.abort();
    // initialSpeed is only the starting value; changing it later must not reset the timeline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos]);

  const clip = clips[currentClip];
  const totalSeconds = timelineDuration(clips, speed);
  const clipSeconds = clip ? clipOutputDuration(clip, speed) : 0;
  const busy = progress !== null;
  const selectedText = selection?.kind === 'text' ? texts.find((item) => item.id === selection.id) : undefined;

  // Timeline time = start of this clip on the timeline + how far into its trimmed part we are.
  const onPlaybackStatus = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return;
      setPlaying(status.isPlaying);
      const position = (status.positionMillis ?? 0) / 1000;
      if (status.isPlaying && position >= trimEnd - 0.05) {
        void videoRef.current?.setPositionAsync(trimStart * 1000);
        return;
      }
      const state = useEditorStore.getState();
      const base = timelineStartOf(state.clips, state.currentClip, state.speed);
      setPlayhead(base + Math.max(0, position - trimStart) / state.speed);
    },
    [setPlayhead, trimEnd, trimStart]
  );

  const togglePlay = useCallback(() => {
    const player = videoRef.current;
    if (!player) return;
    if (playing) void player.pauseAsync();
    else void player.playAsync();
  }, [playing]);

  const nudgeTrim = useCallback(
    (edge: 'start' | 'end', direction: 1 | -1) => {
      if (!clip) return;
      const delta = TRIM_STEP_SECONDS * direction;
      if (edge === 'start') trimActiveClip(clip.start + delta, trimEnd);
      else trimActiveClip(trimStart, clip.end + delta);
    },
    [clip, trimActiveClip, trimEnd, trimStart]
  );

  const split = useCallback(() => {
    setError(splitAtPlayhead() ? null : 'Move the playhead inside the clip to split it.');
  }, [splitAtPlayhead]);

  const remove = useCallback(() => {
    setError(discardClip(currentClip) ? null : 'A timeline needs at least one clip.');
  }, [currentClip, discardClip]);

  const onAddText = useCallback(() => {
    const id = addText({ text: '', font: 'Classic', color: '#FFFFFF', background: false });
    setSelection({ kind: 'text', id });
  }, [addText]);

  const onAddSticker = useCallback(() => {
    const emoji = STICKER_EMOJI[stickers.length % STICKER_EMOJI.length];
    const id = addSticker('Emoji', '', emoji);
    setSelection({ kind: 'sticker', id });
  }, [addSticker, stickers.length]);

  const removeSelected = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'text') removeText(selection.id);
    else removeSticker(selection.id);
    setSelection(null);
  }, [removeSticker, removeText, selection]);

  // Draws one overlay off-screen, captures it as a transparent PNG and returns it with its timing.
  const captureOverlay = useCallback(async (node: ReactNode, start: number, end: number): Promise<TimelineOverlay> => {
    setCaptureNode(node);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (!captureView.current) throw new Error('Could not draw the video layers. Try again.');
    const uri = await captureRef(captureView.current, { format: 'png', result: 'tmpfile', width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT });
    setCaptureNode(null);
    return { uri, start, end };
  }, []);

  const post = useCallback(async () => {
    if (!videos.length || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setSelection(null);
    setProgress({ value: 0, label: 'Preparing' });
    try {
      const state = useEditorStore.getState();
      if (state.clips.some((item) => item.type === 'photo')) {
        if (!state.clips.every((item) => item.type === 'photo')) {
          throw new Error('Use only photos or only videos in one post.');
        }
        // A photo post is the whole frame: the photo with its text and stickers on it.
        setSelection(null);
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!frameRef.current) throw new Error('Could not draw the photo. Try again.');
        const frameUri = await captureRef(frameRef.current, { format: 'png', result: 'tmpfile', quality: 1 });
        if (controller.signal.aborted) return;
        await publishSinglePhotoPost({
          media: {
            uri: frameUri,
            type: 'image',
            width: Math.round(screenWidth * PixelRatio.get()),
            height: Math.round(screenHeight * PixelRatio.get()),
          },
          caption,
          tags: [],
          location: null,
          music: null,
          audience: PHOTO_AUDIENCE[audience],
          settings: PHOTO_SETTINGS,
          signal: controller.signal,
          onProgress: (value, label) => setProgress({ value, label }),
        });
        setProgress(null);
        onPosted();
        return;
      }
      const original = state.clips[0];
      const total = timelineDuration(state.clips, state.speed);
      const textLayers = state.texts.filter((item) => item.text.trim() && item.end > item.start && item.start < total);
      const stickerLayers = state.stickers.filter((item) => item.end > item.start && item.start < total);
      const edited =
        textLayers.length > 0 ||
        stickerLayers.length > 0 ||
        state.clips.length > 1 ||
        state.speed !== 1 ||
        state.clips.some((item) => item.start > 0.01 || item.end < item.sourceDuration - 0.01);
      let media: CreateMedia = {
        uri: original.uri,
        type: 'video',
        width: videos[0].width,
        height: videos[0].height,
        duration: original.sourceDuration,
      };
      if (edited) {
        makeTimelineExportPlan(state, []); // throws early on a bad timeline
        const layers = [
          ...textLayers.map((item) => ({
            start: item.start,
            end: item.end,
            node: (
              <OverlayPlacement x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
                <TextOverlayNode item={item} />
              </OverlayPlacement>
            ),
          })),
          ...stickerLayers.map((item) => ({
            start: item.start,
            end: item.end,
            node: (
              <OverlayPlacement x={item.x} y={item.y} scale={item.scale} rotation={item.rotation}>
                <StickerOverlayNode item={item} />
              </OverlayPlacement>
            ),
          })),
        ];
        const overlays: TimelineOverlay[] = [];
        for (let index = 0; index < layers.length; index += 1) {
          if (controller.signal.aborted) return;
          setProgress({ value: Math.round((index / Math.max(1, layers.length)) * 10), label: 'Drawing overlays' });
          const layer = layers[index];
          overlays.push(await captureOverlay(layer.node, layer.start, layer.end));
        }
        setProgress({ value: 12, label: 'Rendering timeline' });
        const rendered = await renderEditorTimeline(state, overlays);
        media = {
          uri: rendered.uri,
          type: 'video',
          width: rendered.width,
          height: rendered.height,
          duration: rendered.durationSec,
          editedExport: true,
        };
      }
      if (controller.signal.aborted) return;
      await publishVideoReel({
        media,
        cover: null,
        caption,
        music: null,
        audience,
        signal: controller.signal,
        onProgress: (value, label) => setProgress({ value, label }),
        onPublish: () => setProgress({ value: 95, label: 'Publishing' }),
      });
      setProgress(null);
      onPosted();
    } catch (cause) {
      setProgress(null);
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'Could not post this video.');
    } finally {
      setCaptureNode(null);
      abortRef.current = null;
    }
  }, [audience, busy, caption, captureOverlay, onPosted, screenHeight, screenWidth, videos]);

  if (!videos.length || !clip) {
    return (
      <View style={styles.root}>
        <Text style={styles.message}>Choose a video to continue.</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.textButton}>
          <Text style={styles.textButtonLabel}>Back</Text>
        </Pressable>
      </View>
    );
  }

  const visibleTexts = texts.filter((item) => playhead >= item.start && playhead < item.end);
  const visibleStickers = stickers.filter((item) => playhead >= item.start && playhead < item.end);

  return (
    <View style={styles.root}>
      <View ref={frameRef} collapsable={false} style={StyleSheet.absoluteFill}>
        {clip.type === 'photo' ? (
          <Image source={{ uri: clip.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Pressable accessibilityRole="button" onPress={togglePlay} style={StyleSheet.absoluteFill}>
            <Video
              ref={videoRef}
              source={{ uri: clip.uri }}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.COVER}
              shouldPlay
              rate={speed}
              onPlaybackStatusUpdate={onPlaybackStatus}
            />
          </Pressable>
        )}

        {visibleTexts.map((item) => (
          <DraggableOverlay
            key={item.id}
            x={item.x}
            y={item.y}
            scale={item.scale}
            rotation={item.rotation}
            selected={selection?.id === item.id}
            disabled={busy}
            onSelect={() => setSelection({ kind: 'text', id: item.id })}
            onCommit={(next) => setOverlayTransform('text', item.id, next)}
            onDelete={() => {
              removeText(item.id);
              setSelection(null);
            }}
            onDragChange={setDragging}>
            <TextOverlayNode item={item} selected={selection?.id === item.id} />
          </DraggableOverlay>
        ))}
        {visibleStickers.map((item) => (
          <DraggableOverlay
            key={item.id}
            x={item.x}
            y={item.y}
            scale={item.scale}
            rotation={item.rotation}
            selected={selection?.id === item.id}
            disabled={busy}
            onSelect={() => setSelection({ kind: 'sticker', id: item.id })}
            onCommit={(next) => setOverlayTransform('sticker', item.id, next)}
            onDelete={() => {
              removeSticker(item.id);
              setSelection(null);
            }}
            onDragChange={setDragging}>
            <StickerOverlayNode item={item} selected={selection?.id === item.id} />
          </DraggableOverlay>
        ))}
      </View>

      {dragging ? (
        <View pointerEvents="none" style={[styles.trashZone, { height: TRASH_ZONE_HEIGHT }]}>
          <View style={styles.trashTarget}>
            <Text style={styles.trashLabel}>🗑 Drop to delete</Text>
          </View>
        </View>
      ) : null}

      {/* Off-screen layer used only while an overlay is being captured for export. */}
      {captureNode ? (
        <View ref={captureView} collapsable={false} pointerEvents="none" style={styles.captureLayer}>
          {captureNode}
        </View>
      ) : null}

      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close editor" onPress={onClose} style={styles.iconButton} disabled={busy}>
          <Text style={styles.iconLabel}>✕</Text>
        </Pressable>
        <Text style={styles.duration}>{totalSeconds.toFixed(1)}s</Text>
      </View>

      <View style={styles.rightTools}>
        {clip.type === 'video' ? (
          <>
            <Text style={styles.sectionLabel}>Speed</Text>
            {SPEEDS.map((value) => (
              <ToolButton key={value} label={`${value}x`} selected={speed === value} disabled={busy} onPress={() => setSpeed(value)} />
            ))}
          </>
        ) : null}
        <ToolButton label="Text" disabled={busy} onPress={onAddText} />
        <ToolButton label="Sticker" disabled={busy} onPress={onAddSticker} />
        {clip.type === 'video' ? <ToolButton label="Split" disabled={busy} onPress={split} /> : null}
        <ToolButton label="Delete" disabled={busy || clips.length < 2} onPress={remove} />
      </View>

      <View style={styles.bottomPanel}>
        {selectedText ? (
          <View style={styles.textEditRow}>
            <TextInput
              value={selectedText.text}
              onChangeText={(value) => updateText(selectedText.id, { text: value })}
              placeholder="Type your text"
              placeholderTextColor={colors.textMuted}
              maxLength={120}
              editable={!busy}
              style={styles.textField}
            />
            <ToolButton
              label="Background"
              selected={selectedText.background}
              disabled={busy}
              onPress={() => updateText(selectedText.id, { background: !selectedText.background })}
            />
          </View>
        ) : null}

        {selection ? (
          <View style={styles.trimRow}>
            <ToolButton label="Remove overlay" disabled={busy} onPress={removeSelected} />
            <ToolButton label="Done" disabled={busy} onPress={() => setSelection(null)} />
          </View>
        ) : null}

        {clips.length > 1 ? (
          <View style={styles.clipRow}>
            {clips.map((item, index) => (
              <Pressable
                key={`${item.uri}-${index}`}
                accessibilityRole="button"
                accessibilityState={{ selected: index === currentClip }}
                onPress={() => setCurrentClip(index)}
                disabled={busy}
                style={[styles.clipChip, index === currentClip && styles.chipSelected]}>
                <Text style={styles.chipLabel}>Clip {index + 1}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {clip.type === 'video' ? (
          <>
            <View style={styles.trimRow}>
              <Text style={styles.sectionLabel}>Trim</Text>
              <ToolButton label="−" disabled={busy || clip.start + MIN_CLIP_SECONDS >= clip.end} onPress={() => nudgeTrim('start', 1)} />
              <Text style={styles.trimLabel}>Start {trimStart.toFixed(1)}s</Text>
              <ToolButton label="+" disabled={busy || trimStart <= 0} onPress={() => nudgeTrim('start', -1)} />
              <ToolButton label="−" disabled={busy || trimEnd - MIN_CLIP_SECONDS <= trimStart} onPress={() => nudgeTrim('end', -1)} />
              <Text style={styles.trimLabel}>End {trimEnd.toFixed(1)}s</Text>
              <ToolButton label="+" disabled={busy || trimEnd >= clip.sourceDuration} onPress={() => nudgeTrim('end', 1)} />
            </View>
            <Text style={styles.hint}>Clip length {clipSeconds.toFixed(1)}s</Text>
          </>
        ) : null}

        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder="Write a caption…"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={2200}
          editable={!busy}
          style={styles.caption}
        />

        <View style={styles.audienceRow}>
          {AUDIENCES.map((option) => {
            const selected = option.value === audience;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setAudience(option.value)}
                disabled={busy}
                style={[styles.chip, selected && styles.chipSelected]}>
                <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {busy ? (
          <View style={styles.progressRow}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.progressLabel}>
              {progress?.label} {Math.round(progress?.value ?? 0)}%
            </Text>
          </View>
        ) : (
          <Pressable accessibilityRole="button" onPress={post} style={styles.postButton}>
            <Text style={styles.postLabel}>Post</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function ToolButton({ label, onPress, disabled, selected }: { label: string; onPress: () => void; disabled?: boolean; selected?: boolean }) {
  const colors = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.tool, selected && styles.chipSelected, disabled && styles.toolDisabled]}>
      <Text style={styles.toolLabel}>{label}</Text>
    </Pressable>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    message: { color: colors.text, textAlign: 'center', marginTop: 120, fontSize: 16 },
    textButton: { alignSelf: 'center', marginTop: 16, minHeight: TOUCH, justifyContent: 'center' },
    textButtonLabel: { color: colors.accent, fontSize: 16, fontWeight: '600' },
    topBar: { position: 'absolute', top: 48, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    iconButton: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: colors.overlaySurface, alignItems: 'center', justifyContent: 'center' },
    iconLabel: { color: colors.text, fontSize: 20 },
    duration: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
      backgroundColor: colors.overlaySurface,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    rightTools: { position: 'absolute', right: 12, top: 120, gap: 8, alignItems: 'center' },
    sectionLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
    tool: { minWidth: TOUCH, minHeight: TOUCH, paddingHorizontal: 8, borderRadius: radius.pill, backgroundColor: colors.overlaySurface, alignItems: 'center', justifyContent: 'center' },
    toolDisabled: { opacity: 0.4 },
    toolLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
    bottomPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 10, backgroundColor: colors.scrim },
    clipRow: { flexDirection: 'row', gap: 8 },
    clipChip: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.overlayFill },
    trimRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    trimLabel: { color: colors.text, fontSize: 13 },
    hint: { color: colors.textMuted, fontSize: 12 },
    textEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    textField: { flex: 1, color: colors.text, minHeight: TOUCH, fontSize: 15, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.overlayFill },
    caption: { color: colors.text, minHeight: 56, maxHeight: 120, fontSize: 15, padding: 12, borderRadius: radius.md, backgroundColor: colors.overlayFill },
    audienceRow: { flexDirection: 'row', gap: 8 },
    chip: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.overlayFill },
    chipSelected: { backgroundColor: colors.accent },
    chipLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
    chipLabelSelected: { color: colors.text },
    error: { color: colors.danger, fontSize: 13 },
    progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
    progressLabel: { color: colors.text, fontSize: 14 },
    postButton: { minHeight: TOUCH, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    postLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
    captureLayer: { position: 'absolute', left: 0, top: 0, width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT, backgroundColor: 'transparent' },
    trashZone: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.scrim },
    trashTarget: { minHeight: TOUCH, paddingHorizontal: 20, borderRadius: radius.pill, backgroundColor: colors.danger, justifyContent: 'center' },
    trashLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
  });
}

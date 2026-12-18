/**
 * TikTok-style media editor (not routed yet; nothing imports this file).
 *
 * Takes the same picked media as the current editor (MediaAsset[]), keeps its
 * timeline in useEditorStore, and posts through publishVideoReel, so it can
 * replace the old editor later without changing the server contract.
 *
 * Working now: preview with play/pause and trim-aware looping, trim start/end on
 * the active clip, split at playhead, delete clip, speed (0.5x, 1x, 2x), caption,
 * audience, and Post (renders the timeline when the edit changes it).
 *
 * Not here yet: text, stickers, draw, filters, music, voiceover, captions,
 * drafts, photo posting. Those controls are left out rather than shown as fakes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { publishVideoReel } from '@/lib/media/publishReel';
import { makeTimelineExportPlan, renderEditorTimeline } from '@/lib/media/editorTimeline';
import type { PostAudience } from '@/lib/api';
import type { CreateMedia } from '@/store/createStore';
import { useEditorStore, MIN_CLIP_SECONDS, clipOutputDuration, timelineDuration } from '@/src/store/editorStore';
import type { MediaAsset } from '@/src/types/create';
import { useTheme, type ThemeColors } from '@/lib/theme';
import { TOUCH_TARGET as TOUCH } from '@/lib/layout';

// Corner radii; sizes and colours come from lib/layout.ts and lib/theme.tsx.
const radius = { md: 16, pill: 999 } as const;

const AUDIENCES: { value: PostAudience; label: string }[] = [
  { value: 'EVERYONE', label: 'Everyone' },
  { value: 'FOLLOWERS_ONLY', label: 'Followers' },
  { value: 'CLOSE_FRIENDS', label: 'Close friends' },
];

const SPEEDS = [0.5, 1, 2];
const TRIM_STEP_SECONDS = 0.5;

export type TikTokStyleEditorProps = {
  assets: MediaAsset[];
  onClose: () => void;
  onPosted: () => void;
};

type Progress = { value: number; label: string };

export default function TikTokStyleEditor({ assets, onClose, onPosted }: TikTokStyleEditorProps) {
  const colors = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const videos = useMemo(() => assets.filter((asset) => asset.type === 'video'), [assets]);
  const clips = useEditorStore((state) => state.clips);
  const currentClip = useEditorStore((state) => state.currentClip);
  const trimStart = useEditorStore((state) => state.trimStart);
  const trimEnd = useEditorStore((state) => state.trimEnd);
  const speed = useEditorStore((state) => state.speed);
  const setSpeed = useEditorStore((state) => state.setSpeed);
  const setCurrentClip = useEditorStore((state) => state.setCurrentClip);
  const trimActiveClip = useEditorStore((state) => state.trimActiveClip);
  const splitAtPlayhead = useEditorStore((state) => state.splitAtPlayhead);
  const discardClip = useEditorStore((state) => state.discardClip);

  const videoRef = useRef<Video>(null);
  const [playing, setPlaying] = useState(true);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<PostAudience>('EVERYONE');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Start a fresh timeline from the picked videos; the store is shared app-wide.
  useEffect(() => {
    if (videos.length) useEditorStore.getState().initEditor(videos, 'reel', { speed: 1 });
    return () => abortRef.current?.abort();
  }, [videos]);

  const clip = clips[currentClip];
  const totalSeconds = timelineDuration(clips, speed);
  const clipSeconds = clip ? clipOutputDuration(clip, speed) : 0;
  const busy = progress !== null;

  // Loop the active clip between its trim points, since expo-av has no range playback.
  const onPlaybackStatus = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return;
      setPlaying(status.isPlaying);
      const position = (status.positionMillis ?? 0) / 1000;
      if (status.isPlaying && position >= trimEnd - 0.05) {
        void videoRef.current?.setPositionAsync(trimStart * 1000);
      }
    },
    [trimEnd, trimStart]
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
    if (!splitAtPlayhead()) setError('Move the playhead inside the clip to split it.');
    else setError(null);
  }, [splitAtPlayhead]);

  const remove = useCallback(() => {
    if (!discardClip(currentClip)) setError('A timeline needs at least one clip.');
    else setError(null);
  }, [currentClip, discardClip]);

  const post = useCallback(async () => {
    if (!videos.length || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setProgress({ value: 0, label: 'Preparing' });
    try {
      const state = useEditorStore.getState();
      const original = state.clips[0];
      const edited =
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
        // Renders the trimmed, split and sped-up timeline. Text and stickers are not rendered yet.
        makeTimelineExportPlan(state, []);
        setProgress({ value: 10, label: 'Rendering timeline' });
        const rendered = await renderEditorTimeline(state, []);
        media = { uri: rendered.uri, type: 'video', width: rendered.width, height: rendered.height, duration: rendered.durationSec, editedExport: true };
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
      abortRef.current = null;
    }
  }, [audience, busy, caption, onPosted, videos]);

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

  return (
    <View style={styles.root}>
      <Pressable accessibilityRole="button" onPress={togglePlay} style={StyleSheet.absoluteFill}>
        <Video
          ref={videoRef}
          source={{ uri: clip.uri }}
          style={StyleSheet.absoluteFill}
          resizeMode={ResizeMode.COVER}
          shouldPlay
          rate={speed}
          isMuted={false}
          onPlaybackStatusUpdate={onPlaybackStatus}
        />
      </Pressable>

      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close editor" onPress={onClose} style={styles.iconButton} disabled={busy}>
          <Text style={styles.iconLabel}>✕</Text>
        </Pressable>
        <Text style={styles.duration}>{totalSeconds.toFixed(1)}s</Text>
      </View>

      <View style={styles.rightTools}>
        <Text style={styles.sectionLabel}>Speed</Text>
        {SPEEDS.map((value) => (
          <ToolButton key={value} label={`${value}x`} selected={speed === value} disabled={busy} onPress={() => setSpeed(value)} />
        ))}
        <ToolButton label="Split" disabled={busy} onPress={split} />
        <ToolButton label="Delete" disabled={busy || clips.length < 2} onPress={remove} />
      </View>

      <View style={styles.bottomPanel}>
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
            <Text style={styles.progressLabel}>{progress?.label} {Math.round(progress?.value ?? 0)}%</Text>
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
  duration: { color: colors.text, fontSize: 14, fontWeight: '700', backgroundColor: colors.overlaySurface, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden' },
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
  });
}

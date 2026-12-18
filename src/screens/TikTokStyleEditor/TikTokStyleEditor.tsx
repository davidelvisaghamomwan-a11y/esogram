/**
 * TikTok-style media editor, step 1 (foundation).
 *
 * Not routed yet: nothing imports this file. It takes the same picked media as
 * the current editor (MediaAsset[]) and posts through the same publishVideoReel
 * path, so it can replace the old editor in a later step without changing the
 * server contract.
 *
 * Step 1 covers: full-screen preview with play/pause, caption, audience, and
 * Post for a single video. Trim, speed, text, stickers, draw, filters, music and
 * drafts are NOT here yet; their buttons are deliberately absent rather than
 * shown as fakes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { publishVideoReel } from '@/lib/media/publishReel';
import type { PostAudience } from '@/lib/api';
import type { CreateMedia } from '@/store/createStore';
import type { MediaAsset } from '@/src/types/create';
import { colors, radius, TOUCH } from '@/src/theme';

const AUDIENCES: { value: PostAudience; label: string }[] = [
  { value: 'EVERYONE', label: 'Everyone' },
  { value: 'FOLLOWERS_ONLY', label: 'Followers' },
  { value: 'CLOSE_FRIENDS', label: 'Close friends' },
];

export type TikTokStyleEditorProps = {
  assets: MediaAsset[];
  onClose: () => void;
  onPosted: () => void;
};

function toCreateMedia(asset: MediaAsset): CreateMedia {
  return {
    uri: asset.uri,
    // The store names a photo 'image'; this screen only posts video, so the value is 'video'.
    type: 'video',
    width: asset.width,
    height: asset.height,
    duration: asset.duration,
    fileName: asset.filename,
    thumbnail: asset.thumbnail ?? undefined,
  };
}

export default function TikTokStyleEditor({ assets, onClose, onPosted }: TikTokStyleEditorProps) {
  const video = useMemo(() => assets.find((asset) => asset.type === 'video') ?? null, [assets]);
  const videoRef = useRef<Video>(null);
  const [playing, setPlaying] = useState(true);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<PostAudience>('EVERYONE');
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const onPlaybackStatus = useCallback((status: AVPlaybackStatus) => {
    if (status.isLoaded) setPlaying(status.isPlaying);
  }, []);

  const togglePlay = useCallback(() => {
    const player = videoRef.current;
    if (!player) return;
    if (playing) void player.pauseAsync();
    else void player.playAsync();
  }, [playing]);

  const post = useCallback(async () => {
    if (!video || progress) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setProgress({ value: 0, label: 'Starting' });
    try {
      await publishVideoReel({
        media: toCreateMedia(video),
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
  }, [audience, caption, onPosted, progress, video]);

  if (!video) {
    return (
      <View style={styles.root}>
        <Text style={styles.message}>Choose a video to continue.</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.textButton}>
          <Text style={styles.textButtonLabel}>Back</Text>
        </Pressable>
      </View>
    );
  }

  const busy = progress !== null;

  return (
    <View style={styles.root}>
      <Pressable accessibilityRole="button" onPress={togglePlay} style={StyleSheet.absoluteFill}>
        <Video
          ref={videoRef}
          source={{ uri: video.uri }}
          style={StyleSheet.absoluteFill}
          resizeMode={ResizeMode.COVER}
          shouldPlay
          isLooping
          onPlaybackStatusUpdate={onPlaybackStatus}
        />
      </Pressable>

      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close editor" onPress={onClose} style={styles.iconButton} disabled={busy}>
          <Text style={styles.iconLabel}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.bottomPanel}>
        <TextInput
          value={caption}
          onChangeText={setCaption}
          placeholder="Write a caption…"
          placeholderTextColor={colors.secondary}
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  message: { color: colors.text, textAlign: 'center', marginTop: 120, fontSize: 16 },
  textButton: { alignSelf: 'center', marginTop: 16, minHeight: TOUCH, justifyContent: 'center' },
  textButtonLabel: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  topBar: { position: 'absolute', top: 48, left: 16 },
  iconButton: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: colors.overlaySurface, alignItems: 'center', justifyContent: 'center' },
  iconLabel: { color: colors.text, fontSize: 20 },
  bottomPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 12, backgroundColor: colors.scrim },
  caption: { color: colors.text, minHeight: 56, maxHeight: 120, fontSize: 15, padding: 12, borderRadius: radius.md, backgroundColor: colors.overlayFill },
  audienceRow: { flexDirection: 'row', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.overlayFill },
  chipSelected: { backgroundColor: colors.primary },
  chipLabel: { color: colors.secondary, fontSize: 13, fontWeight: '600' },
  chipLabelSelected: { color: colors.text },
  error: { color: colors.danger, fontSize: 13 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
  progressLabel: { color: colors.text, fontSize: 14 },
  postButton: { minHeight: TOUCH, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  postLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
});

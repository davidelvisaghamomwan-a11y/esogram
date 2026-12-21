/**
 * One tile in the story archive grid or calendar.
 *
 * Video stories show their saved poster, or load the video's first frame when
 * the poster is missing or broken. A failed media object never leaves a blank
 * tile: it shows a grey retry placeholder and logs the failure.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageResizeMode,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { Story } from '@/lib/storyData';
import { toImageSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useStorySourceState } from '@/components/story/StoryMedia';

type Props = {
  story: Story;
  style?: StyleProp<ViewStyle>;
  /** Calendar day cells use smaller badges and no duration text. */
  compact?: boolean;
};

function formatDuration(durationMs: number): string {
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function ArchiveImage({
  uri,
  style,
  resizeMode = 'cover',
  onError,
}: {
  uri?: string | number;
  style?: StyleProp<ViewStyle>;
  resizeMode?: ImageResizeMode;
  onError?: () => void;
}) {
  const { source, failed } = useStorySourceState(uri);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const notified = useRef(false);
  useEffect(() => {
    notified.current = false;
  }, [uri]);
  useEffect(() => {
    if (failed && !notified.current) {
      notified.current = true;
      onErrorRef.current?.();
    }
  }, [failed]);
  if (!source) {
    return <View style={[styles.fill, styles.loading]} />;
  }
  return (
    <Image
      source={typeof source === 'object' ? (source as never) : toImageSource(source)}
      style={[styles.fill, style] as never}
      resizeMode={resizeMode}
      onError={onError}
    />
  );
}

function VideoFrame({
  uri,
  onError,
}: {
  uri?: string | number;
  onError: () => void;
}) {
  const { source, failed } = useStorySourceState(uri);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  useEffect(() => {
    if (failed) onErrorRef.current();
  }, [failed]);
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = false;
    instance.muted = true;
    instance.pause();
  });
  useEffect(() => {
    if (!source) return;
    const status = player.addListener('statusChange', ({ status: next }) => {
      if (next === 'error') {
        onErrorRef.current();
        return;
      }
      if (next === 'readyToPlay') {
        try {
          player.currentTime = 0.5;
          player.pause();
        } catch {
          // A released player may not accept a seek.
        }
      }
    });
    return () => status.remove();
  }, [player, source]);
  if (!source) return <View style={[styles.fill, styles.loading]} />;
  return (
    <VideoView
      player={player}
      style={styles.fill}
      nativeControls={false}
      contentFit="cover"
      pointerEvents="none"
    />
  );
}

function VideoVisual({
  story,
  onBroken,
}: {
  story: Story;
  onBroken: (broken: boolean) => void;
}) {
  const [posterFailed, setPosterFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const poster = story.image;
  const usePoster = Boolean(poster) && !posterFailed;
  const showVideo = !usePoster && Boolean(story.video) && !videoFailed;
  const broken = !usePoster && !showVideo;

  useEffect(() => {
    onBroken(broken);
  }, [broken, onBroken]);

  useEffect(() => {
    setPosterFailed(false);
    setVideoFailed(false);
  }, [story.id]);

  if (usePoster) {
    return (
      <ArchiveImage
        uri={poster}
        onError={() => {
          console.error('[story-archive] video poster failed to load', {
            storyId: story.id,
            uri: poster,
          });
          setPosterFailed(true);
        }}
      />
    );
  }
  if (showVideo) {
    return (
      <VideoFrame
        uri={story.video}
        onError={() => {
          console.error('[story-archive] video frame failed to load', {
            storyId: story.id,
            uri: story.video,
          });
          setVideoFailed(true);
        }}
      />
    );
  }
  return <View style={[styles.fill, styles.loading]} />;
}

export function StoryArchiveTile({ story, style, compact = false }: Props) {
  const theme = useTheme();
  const [attempt, setAttempt] = useState(0);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [videoBroken, setVideoBroken] = useState(false);
  const isVideo = story.kind === 'video' || story.kind === 'boomerang';
  const isText = story.kind === 'text' && Boolean(story.text);
  const broken = isText ? false : isVideo ? videoBroken : mediaFailed;

  useEffect(() => {
    setMediaFailed(false);
    setVideoBroken(false);
  }, [attempt, story.id]);

  useEffect(() => {
    if (!story.image && !story.video && !isText) {
      console.error('[story-archive] story media is missing', { storyId: story.id });
    }
  }, [isText, story.id, story.image, story.video]);

  const retry = () => {
    setMediaFailed(false);
    setVideoBroken(false);
    setAttempt((value) => value + 1);
  };

  if (isText) {
    return (
      <View style={[styles.fill, { backgroundColor: story.background ?? theme.surface }, style]}>
        <Text numberOfLines={compact ? 3 : 4} style={[styles.textStory, { color: theme.text }]}>
          {story.text}
        </Text>
      </View>
    );
  }

  if (broken) {
    return (
      <Pressable
        key={`broken-${attempt}`}
        onPress={(event) => {
          event.stopPropagation?.();
          retry();
        }}
        style={[styles.fill, styles.broken, { backgroundColor: theme.surface }, style]}
        accessibilityRole="button"
        accessibilityLabel="Retry thumbnail">
        <Ionicons name="refresh-outline" size={compact ? 16 : 24} color={theme.textMuted} />
        {!compact ? (
          <Text style={[styles.retryText, { color: theme.textMuted }]}>Retry</Text>
        ) : null}
      </Pressable>
    );
  }

  return (
    <View style={[styles.fill, style]}>
      <View key={`media-${attempt}`} style={styles.fill}>
        {isVideo ? (
          <VideoVisual story={story} onBroken={setVideoBroken} />
        ) : (
          <ArchiveImage
            uri={story.image}
            onError={() => {
              console.error('[story-archive] photo failed to load', {
                storyId: story.id,
                uri: story.image,
              });
              setMediaFailed(true);
            }}
          />
        )}
      </View>
      {isVideo ? (
        <>
          <View
            style={[styles.playBadge, compact && styles.playBadgeCompact]}
            pointerEvents="none">
            <Ionicons name="play" size={compact ? 8 : 13} color="#FFFFFF" />
          </View>
          <View
            style={[styles.durationBadge, compact && styles.durationBadgeCompact]}
            pointerEvents="none">
            <Text style={[styles.durationText, compact && styles.durationTextCompact]}>
              {formatDuration(story.durationMs)}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  loading: { backgroundColor: 'rgba(128,128,128,0.22)' },
  broken: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  retryText: { fontSize: 11, fontWeight: '600' },
  textStory: {
    padding: 6,
    textAlign: 'center',
    fontSize: 12,
    fontFamily: fonts2026.body,
  },
  playBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBadgeCompact: { top: 3, left: 3, width: 16, height: 16, borderRadius: 8 },
  durationBadge: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  durationBadgeCompact: { right: 2, bottom: 2, paddingHorizontal: 2, paddingVertical: 0, borderRadius: 3 },
  durationText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  durationTextCompact: { fontSize: 7, lineHeight: 9 },
});

import { useEffect, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import type { Story } from '@/lib/storyData';
import { toImageSource } from '@/lib/feed';
import { STORY } from '@/lib/storyTheme';
import { API_BASE_URL } from '@/lib/config';
import { loadSession } from '@/lib/session';

type Props = {
  story: Story;
  paused: boolean;
  muted?: boolean;
};

/**
 * Photo, video, boomerang or a coloured text card, full-bleed under the UI.
 * The viewer owns the timer and sound setting; the player follows `paused`.
 */
export function StoryMedia({ story, paused, muted = true }: Props) {
  const source = useStorySource(story.kind === 'video' || story.kind === 'boomerang' ? story.video : story.image);
  if (story.kind === 'video' || story.kind === 'boomerang') {
    return <StoryVideo story={story} paused={paused} muted={muted} source={source} />;
  }

  if (story.kind === 'text') {
    return (
      <View style={[styles.fill, styles.textCard, { backgroundColor: story.background ?? '#1D3B53' }]}>
        <View style={styles.textInner}>{/* Text is rendered by the viewer. */}</View>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      {source ? <Image source={typeof source === 'string' || typeof source === 'number' ? toImageSource(source) : source} style={[styles.fill, story.photoScale ? { transform: [{ scale: story.photoScale }] } : null]} resizeMode="cover" /> : null}
    </View>
  );
}

function StoryVideo({ story, paused, muted = true, source }: Props & { source: VideoSource }) {
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = story.kind === 'boomerang';
    instance.muted = muted;
  });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    source ? 'loading' : 'error'
  );
  const poster = story.image;
  const first = useRef(true);

  useEffect(() => {
    setStatus(source ? 'loading' : 'error');
  }, [source]);

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status: next }) => {
      if (next === 'readyToPlay') setStatus('ready');
      if (next === 'error') setStatus('error');
    });
    return () => subscription.remove();
  }, [player]);

  useEffect(() => {
    if (paused) {
      player.pause();
      return;
    }
    // Browsers start muted to allow autoplay; the viewer can enable sound.
    player.play();
    first.current = false;
  }, [paused, player]);

  const playingEvent = useEvent(player, 'playingChange', { isPlaying: player.playing });

  return (
    <View style={styles.fill}>
      {poster ? <StoryThumbnail uri={poster} style={styles.fill} /> : null}
      {status !== 'error' ? (
        <VideoView
          player={player}
          style={styles.fill}
          nativeControls={false}
          contentFit="cover"
          pointerEvents="none"
        />
      ) : null}
      {/* Keeps the poster visible until the first frame. */}
      {status === 'loading' && !playingEvent.isPlaying ? <View style={styles.black} /> : null}
    </View>
  );
}

export function StoryThumbnail({ uri, style }: { uri?: string | number; style?: StyleProp<ImageStyle> }) {
  const source = useStorySource(uri);
  if (!source) return null;
  return <Image source={typeof source === 'object' ? source : toImageSource(source)} style={style} resizeMode="cover" />;
}

/** Authenticated media needs headers on native and a blob URL in browsers. */
function useStorySource(media: string | number | undefined): VideoSource {
  const protectedMedia = typeof media === 'string' && Boolean(API_BASE_URL) && media.startsWith(`${API_BASE_URL}/media/`);
  const [resolved, setResolved] = useState<{ key: string | number | undefined; source: VideoSource }>({
    key: media,
    source: protectedMedia ? null : (media ?? null),
  });

  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    if (!protectedMedia || typeof media !== 'string') {
      setResolved({ key: media, source: media ?? null });
      return;
    }
    setResolved({ key: media, source: null });
    void (async () => {
      try {
        const token = await loadSession();
        if (!active) return;
        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        if (Platform.OS !== 'web') {
          setResolved({ key: media, source: { uri: media, headers } });
          return;
        }
        const response = await fetch(media, { headers });
        if (!response.ok) return;
        const blob = await response.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setResolved({ key: media, source: objectUrl });
      } catch {
        // Leave the media blank when the account cannot load it.
      }
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media, protectedMedia]);
  return resolved.key === media ? resolved.source : (protectedMedia ? null : (media ?? null));
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    backgroundColor: STORY.background,
  },
  textCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  textInner: {
    width: '100%',
    alignItems: 'center',
  },
  black: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: STORY.background,
  },
});

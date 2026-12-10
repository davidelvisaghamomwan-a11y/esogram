import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import type { Story } from '@/lib/storyData';
import { toImageSource } from '@/lib/feed';
import { STORY } from '@/lib/storyTheme';

type Props = {
  story: Story;
  paused: boolean;
};

/**
 * Photo, video, boomerang or a coloured text card, full-bleed under the UI.
 * The viewer owns the timer; the player is muted and only follows `paused`.
 */
export function StoryMedia({ story, paused }: Props) {
  if (story.kind === 'video' || story.kind === 'boomerang') {
    return <StoryVideo story={story} paused={paused} />;
  }

  if (story.kind === 'text') {
    return (
      <View style={[styles.fill, styles.textCard, { backgroundColor: story.background ?? '#1D3B53' }]}>
        <View style={styles.textInner}>{/* Text is rendered by the viewer. */}</View>
      </View>
    );
  }

  const source = toImageSource(story.image);
  return (
    <View style={styles.fill}>
      {source ? <Image source={source} style={styles.fill} resizeMode="cover" /> : null}
    </View>
  );
}

function StoryVideo({ story, paused }: Props) {
  const player = useVideoPlayer((story.video ?? null) as VideoSource, (instance) => {
    instance.loop = story.kind === 'boomerang';
    instance.muted = true;
  });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    story.video ? 'loading' : 'error'
  );
  const poster = toImageSource(story.image);
  const first = useRef(true);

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
    // Browsers block autoplay with sound; the track is muted, so it starts.
    player.play();
    first.current = false;
  }, [paused, player]);

  const playingEvent = useEvent(player, 'playingChange', { isPlaying: player.playing });

  return (
    <View style={styles.fill}>
      {poster ? <Image source={poster} style={styles.fill} resizeMode="cover" /> : null}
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

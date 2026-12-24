import { useEffect } from 'react';
import type { VideoPlayer } from 'expo-video';
import { sendRankingSignal } from '@/lib/rankingApi';
import { createRankingWatch } from '@/lib/rankingWatch';

export function useRankingWatch(postId: string | undefined, player: VideoPlayer, active: boolean) {
  useEffect(() => {
    if (!postId || !active) return;
    const watch = createRankingWatch();
    const sample = () => {
      // A pooled or released player can disappear between timer ticks.
      try {
        watch.sample(player.currentTime, player.duration, player.playbackRate, Date.now(),
          player.playing && player.status === 'readyToPlay');
      } catch { /* Playback can end before the effect cleans up. */ }
    };
    sample();
    const timer = setInterval(sample, 200);
    return () => {
      clearInterval(timer);
      const result = watch.result();
      if (result) sendRankingSignal({ postId, ...result });
    };
  }, [postId, player, active]);
}

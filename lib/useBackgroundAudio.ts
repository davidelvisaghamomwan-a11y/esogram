import { useEffect } from 'react';
import { configureBackgroundAudio, setLockScreenPlayback, type LockScreenMetadata } from './backgroundAudio';
import { startBackgroundWork } from './backgroundWork';

/**
 * Keeps an expo-audio player running in the background while it plays and
 * exposes it on the lock screen / media controls.
 */
export function useBackgroundAudio(
  player: unknown,
  playing: boolean,
  metadata: LockScreenMetadata
): void {
  const title = metadata.title;
  const artist = metadata.artist;
  const artworkUrl = metadata.artworkUrl;

  useEffect(() => {
    if (!playing) return;
    void configureBackgroundAudio();
    setLockScreenPlayback(player, true, { title, artist, artworkUrl });
    const release = startBackgroundWork('playback', title || 'Playing audio');
    return () => {
      release();
      setLockScreenPlayback(player, false);
    };
  }, [player, playing, title, artist, artworkUrl]);
}

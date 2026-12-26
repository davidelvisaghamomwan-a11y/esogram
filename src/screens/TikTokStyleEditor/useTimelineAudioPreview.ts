import { Audio } from 'expo-av';
import { useEffect, useRef } from 'react';
import { createSoundPreviewSource } from '@/lib/media/mixTimelineSoundEffects';
import { renderSoundEffects, type TimelineSoundCue } from '@/lib/media/timelineSoundEffects';

/** Plays draft layers against output time without adding them to the preview video file. */
export function useTimelineAudioPreview({ enabled, cycle, playhead, durationMs, cues, voiceUri, voiceStartMs, voiceSourceStartMs, voiceDurationMs, voiceVolume }: {
  enabled: boolean; cycle: number; playhead: number; durationMs: number; cues: TimelineSoundCue[];
  voiceUri: string | null; voiceStartMs: number; voiceSourceStartMs: number; voiceDurationMs: number; voiceVolume: number;
}) {
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;
  const waitingForPlayhead = useRef(new Set<() => void>());

  useEffect(() => {
    if (!enabled || (!voiceUri && !cues.length)) return;
    let active = true;
    const players = new Set<Audio.Sound>();
    const sources: (() => void)[] = [];
    const waiting = new Set<() => void>();
    const playheadListeners = waitingForPlayhead.current;
    const listen = async ({ uri, length, volume, start = 0, sourceStart = 0 }: { uri: string; length: number; volume: number; start?: number; sourceStart?: number }) => {
      if (playheadRef.current * 1000 >= start + length || volume <= 0) return;
      const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: false, volume, progressUpdateIntervalMillis: 50 });
      if (!active) {
        void sound.unloadAsync().catch(() => {});
        return;
      }
      players.add(sound);
      const play = () => {
        if (!active) return;
        if (playheadRef.current * 1000 < start) return;
        waiting.delete(play);
        playheadListeners.delete(play);
        const positionMillis = Math.max(0, Math.round(playheadRef.current * 1000 - start));
        if (positionMillis < length) {
          sound.setOnPlaybackStatusUpdate((status) => {
            if (status.isLoaded && status.isPlaying && status.positionMillis >= sourceStart + length) void sound.pauseAsync().catch(() => {});
          });
          void sound.setStatusAsync({ positionMillis: sourceStart + positionMillis, shouldPlay: true }).catch(() => {});
        }
      };
      if (playheadRef.current * 1000 < start) {
        waiting.add(play);
        playheadListeners.add(play);
      } else play();
    };
    const timer = setTimeout(() => {
      if (!active) return;
      if (voiceUri) void listen({ uri: voiceUri, length: voiceDurationMs, volume: voiceVolume, start: voiceStartMs, sourceStart: voiceSourceStartMs }).catch(() => {});
      try {
        const track = renderSoundEffects(cues, durationMs);
        if (track) {
          const source = createSoundPreviewSource(track.bytes);
          sources.push(source.release);
          void listen({ uri: source.uri, length: track.durationMs, volume: 1 }).catch(() => {});
        }
      } catch { /* An unavailable audio preview should not interrupt video playback. */ }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
      waiting.forEach((play) => playheadListeners.delete(play));
      void Promise.all([...players].map((sound) => sound.unloadAsync().catch(() => {})))
        .finally(() => sources.forEach((release) => release()));
    };
  }, [cycle, cues, durationMs, enabled, voiceDurationMs, voiceStartMs, voiceSourceStartMs, voiceUri, voiceVolume]);

  useEffect(() => {
    waitingForPlayhead.current.forEach((play) => play());
  }, [playhead]);
}

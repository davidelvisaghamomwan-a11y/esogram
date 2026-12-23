import { Audio } from 'expo-av';
import { useEffect, useRef } from 'react';
import { createSoundPreviewSource } from '@/lib/media/mixTimelineSoundEffects';
import { renderSoundEffects, type TimelineSoundCue } from '@/lib/media/timelineSoundEffects';

/** Plays draft layers against output time without adding them to the preview video file. */
export function useTimelineAudioPreview({ enabled, cycle, playhead, durationMs, cues, voiceUri, voiceDurationMs, voiceVolume }: {
  enabled: boolean; cycle: number; playhead: number; durationMs: number; cues: TimelineSoundCue[];
  voiceUri: string | null; voiceDurationMs: number; voiceVolume: number;
}) {
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;

  useEffect(() => {
    if (!enabled || (!voiceUri && !cues.length)) return;
    let active = true;
    const players = new Set<Audio.Sound>();
    const sources: (() => void)[] = [];
    const listen = async (uri: string, length: number, volume: number) => {
      if (playheadRef.current * 1000 >= length || volume <= 0) return;
      const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: false, volume });
      if (!active) {
        void sound.unloadAsync().catch(() => {});
        return;
      }
      players.add(sound);
      const positionMillis = Math.max(0, Math.round(playheadRef.current * 1000));
      if (positionMillis < length) await sound.setStatusAsync({ positionMillis, shouldPlay: true });
    };
    const timer = setTimeout(() => {
      if (!active) return;
      if (voiceUri) void listen(voiceUri, voiceDurationMs, voiceVolume).catch(() => {});
      try {
        const track = renderSoundEffects(cues, durationMs);
        if (track) {
          const source = createSoundPreviewSource(track.bytes);
          sources.push(source.release);
          void listen(source.uri, track.durationMs, 1).catch(() => {});
        }
      } catch { /* An unavailable audio preview should not interrupt video playback. */ }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
      void Promise.all([...players].map((sound) => sound.unloadAsync().catch(() => {})))
        .finally(() => sources.forEach((release) => release()));
    };
  }, [cycle, cues, durationMs, enabled, voiceDurationMs, voiceUri, voiceVolume]);
}

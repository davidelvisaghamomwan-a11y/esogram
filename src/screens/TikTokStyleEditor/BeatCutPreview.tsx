import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Audio, ResizeMode, Video, type AVPlaybackStatus } from 'expo-av';
import { clipOutputDuration, effectiveClipSpeed } from '@/src/store/editorStore';
import type { EditorClip } from '@/src/types/create';

/** Plays an isolated cut-and-sound preview without writing into the editor. */
export function BeatCutPreview({ clips, speed, song, songStartMs, musicVolume, videoVolume, onError }: {
  clips: EditorClip[]; speed: number; song: string; songStartMs: number;
  musicVolume: number; videoVolume: number; onError: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [audioReady, setAudioReady] = useState(false);
  const [videoReady, setVideoReady] = useState(-1);
  const sound = useRef<Audio.Sound | null>(null);
  const player = useRef<Video | null>(null);
  const active = useRef(true);
  const runningIndex = useRef(-1);
  const advancing = useRef(false);
  const errorHandler = useRef(onError);
  errorHandler.current = onError;
  const starts = useMemo(() => {
    let time = 0;
    return clips.map((clip) => {
      const start = time;
      time += clipOutputDuration(clip, speed);
      return start;
    });
  }, [clips, speed]);
  const clip = clips[index];

  useEffect(() => {
    let cancelled = false;
    active.current = true;
    const timeout = setTimeout(() => {
      if (!cancelled) { cancelled = true; errorHandler.current(); }
    }, 8000);
    void Audio.Sound.createAsync({ uri: song }, { shouldPlay: false, volume: musicVolume }).then(({ sound: loaded }) => {
      if (cancelled) { void loaded.unloadAsync().catch(() => {}); return; }
      sound.current = loaded;
      loaded.setOnPlaybackStatusUpdate((status) => {
        if (active.current && !status.isLoaded && status.error) errorHandler.current();
      });
      setAudioReady(true);
    }).catch(() => { if (!cancelled) errorHandler.current(); }).finally(() => clearTimeout(timeout));
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      active.current = false;
      runningIndex.current = -1;
      const loaded = sound.current;
      sound.current = null;
      if (loaded) {
        loaded.setOnPlaybackStatusUpdate(null);
        void loaded.stopAsync().catch(() => {}).finally(() => { void loaded.unloadAsync().catch(() => {}); });
      }
    };
  }, [song, musicVolume]);

  useEffect(() => {
    if (!clip || !audioReady || videoReady !== index || !sound.current || !player.current) return;
    let cancelled = false;
    const video = player.current;
    const audio = sound.current;
    runningIndex.current = -1;
    void (async () => {
      await Promise.all([
        video.setStatusAsync({ positionMillis: Math.round(clip.start * 1000), shouldPlay: false, rate: effectiveClipSpeed(clip, speed), shouldCorrectPitch: true }),
        audio.setPositionAsync(songStartMs + Math.round(starts[index] * 1000)),
      ]);
      if (cancelled || !active.current) return;
      advancing.current = false;
      runningIndex.current = index;
      await Promise.all([video.playAsync(), audio.playAsync()]);
    })().catch(() => { if (!cancelled && active.current) errorHandler.current(); });
    return () => { cancelled = true; runningIndex.current = -1; };
  }, [audioReady, clip, index, songStartMs, speed, starts, videoReady]);

  const onStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded || runningIndex.current !== index || advancing.current ||
        (!status.didJustFinish && (!status.isPlaying || status.positionMillis < clip.end * 1000 - 50))) return;
    advancing.current = true;
    runningIndex.current = -1;
    const video = player.current;
    const audio = sound.current;
    void Promise.all([video?.pauseAsync(), audio?.pauseAsync()]).then(() => {
      if (active.current && index < clips.length - 1) setIndex(index + 1);
    }).catch(() => { if (active.current) errorHandler.current(); });
  };

  if (!clip) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Video key={`${clip.id}-${index}`} ref={player} source={{ uri: clip.uri }}
        style={StyleSheet.absoluteFill} resizeMode={ResizeMode.COVER} shouldPlay={false}
        volume={clip.initialMuted ? 0 : videoVolume} progressUpdateIntervalMillis={50}
        onLoad={() => setVideoReady(index)} onError={() => { if (active.current) errorHandler.current(); }} onPlaybackStatusUpdate={onStatus} />
    </View>
  );
}

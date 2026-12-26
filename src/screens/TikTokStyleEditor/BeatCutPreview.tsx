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
  const buffering = useRef(false);
  const audioSyncVersion = useRef(0);
  const audioSync = useRef<Promise<unknown>>(Promise.resolve());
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
      audioSyncVersion.current += 1;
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
    buffering.current = false;
    audioSyncVersion.current += 1;
    void (async () => {
      await Promise.all([
        video.setStatusAsync({ positionMillis: Math.round(clip.start * 1000), shouldPlay: false, rate: effectiveClipSpeed(clip, speed), shouldCorrectPitch: true }),
        audio.setPositionAsync(songStartMs + Math.round(starts[index] * 1000)),
      ]);
      if (cancelled || !active.current) return;
      advancing.current = false;
      runningIndex.current = index;
      audioSync.current = audioSync.current.then(() => {
        if (!cancelled && active.current && runningIndex.current === index) return audio.playAsync();
      });
      await Promise.all([video.playAsync(), audioSync.current]);
    })().catch(() => { if (!cancelled && active.current) errorHandler.current(); });
    return () => { cancelled = true; runningIndex.current = -1; buffering.current = false; audioSyncVersion.current += 1; };
  }, [audioReady, clip, index, songStartMs, speed, starts, videoReady]);

  const onStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded || runningIndex.current !== index || advancing.current) return;
    const ended = status.didJustFinish || (!status.isBuffering && status.isPlaying && status.positionMillis >= clip.end * 1000 - 50);
    if (ended) {
      advancing.current = true;
      runningIndex.current = -1;
      buffering.current = false;
      audioSyncVersion.current += 1;
      const video = player.current;
      const audio = sound.current;
      void Promise.all([video?.pauseAsync(), audioSync.current]).then(() => audio?.pauseAsync()).then(() => {
        if (active.current && index < clips.length - 1) setIndex(index + 1);
      }).catch(() => { if (active.current) errorHandler.current(); });
      return;
    }
    const audio = sound.current;
    if (!audio) return;
    if (status.isBuffering && !buffering.current) {
      buffering.current = true;
      const version = ++audioSyncVersion.current;
      audioSync.current = audioSync.current.then(() => {
        if (active.current && sound.current === audio) return audio.pauseAsync();
      }).catch(() => {
        if (active.current && audioSyncVersion.current === version) errorHandler.current();
      });
    } else if (!status.isBuffering && status.isPlaying && buffering.current) {
      buffering.current = false;
      const version = ++audioSyncVersion.current;
      const localSeconds = Math.max(0, Math.min(clip.end - clip.start, status.positionMillis / 1000 - clip.start)) /
        effectiveClipSpeed(clip, speed);
      const positionMs = songStartMs + Math.round((starts[index] + localSeconds) * 1000);
      audioSync.current = audioSync.current.then(async () => {
        if (!active.current || runningIndex.current !== index || audioSyncVersion.current !== version) return;
        await audio.setPositionAsync(positionMs);
        if (active.current && runningIndex.current === index && audioSyncVersion.current === version) await audio.playAsync();
      }).catch(() => { if (active.current && audioSyncVersion.current === version) errorHandler.current(); });
    }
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

/**
 * Music rules for the shared editor.
 *
 * A video starts with its own original sound. Added music is one song only:
 * template music, AutoCut music, or a song picked in the music sheet. Removing
 * added music always returns to the original video sound. The preview and the
 * final post use the same choice and the same levels.
 */
import type { AudioTrack } from './globalMusic';
import type { AutoCutPresetId } from './media/autoCut';
import type { MusicChoice } from '@/src/screens/TikTokStyleEditor/editorData';

export type MusicOwner = 'original' | 'initial' | 'manual' | 'template' | 'autocut';

/** Readable original sound name from the media file name. */
export function originalSoundName(uri?: string | null, filename?: string | null): string {
  const raw = (filename || uri || '').split('/').pop()?.split('?')[0] ?? '';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Keep the raw name when it is not valid URL text.
  }
  return decoded.replace(/\.[^.]+$/, '').trim() || 'Original sound';
}

/** Pill label: original video sound, original audio page sound, or added song. */
export function soundPillLabel(music: MusicChoice | null, originalName?: string | null): string {
  if (music?.isOriginal) return `Original sound${music.artist ? ` - ${music.artist}` : ''}`;
  if (!music) return originalName?.trim() || 'Add music';
  return music.artist ? `${music.title} - ${music.artist}` : music.title;
}

/**
 * One song only. When added music plays, the video's own sound is muted in
 * the preview and in the export. With no added music, the original plays.
 */
export function musicMixLevels(input: {
  music: MusicChoice | null;
  musicMuted: boolean;
  musicVolume: number;
  originalLevel: number;
  originalAvailable: boolean;
}): { addedMusicActive: boolean; originalLevel: number } {
  const addedMusicActive = Boolean(input.music && !input.music.isOriginal && !input.musicMuted && input.musicVolume > 0);
  return {
    addedMusicActive,
    originalLevel: input.originalAvailable && !addedMusicActive ? input.originalLevel : 0,
  };
}

export function trackToMusic(track: AudioTrack, durationSec: number): MusicChoice {
  const duration = Math.max(0.1, durationSec);
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    previewUrl: track.previewUrl,
    startTime: 0,
    duration,
    loopToFit: true,
    trackDuration: Math.max(duration, track.durationSec || duration),
  };
}

/** Pick real catalogue music for an AutoCut preset; original preset keeps original sound. */
export function chooseAutoCutMusic(
  preset: AutoCutPresetId,
  tracks: AudioTrack[],
  recentTracks: Record<string, AudioTrack>,
  savedTracks: Record<string, AudioTrack>,
  durationSec: number
): MusicChoice | null {
  if (preset === 'original') return null;
  const list = tracks.length ? tracks : [...Object.values(recentTracks), ...Object.values(savedTracks)];
  if (!list.length) return null;
  const slot = preset === 'beat_15s' ? 0 : preset === 'fast_punch' ? 1 : 2;
  return trackToMusic(list[slot % list.length], durationSec);
}

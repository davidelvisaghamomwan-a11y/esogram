/**
 * Draft hand-off for the five story stickers that have their own screen:
 * quiz, emoji slider, music, countdown and link.
 *
 * The editor keeps the photo and every layer, so a sticker comes back as a
 * value. Each create screen writes its draft here, then the editor takes it
 * once when it is focused again.
 */
import type {
  StoryCountdown,
  StoryLink,
  StoryMusic,
  StoryQuiz,
  StorySlider,
} from '@/utils/cloudflareApi';

export type DraftKind = 'quiz' | 'slider' | 'music' | 'countdown' | 'link';

const pending: Partial<Record<DraftKind, { uri: string; value: unknown }>> = {};

function put(kind: DraftKind, uri: string, value: unknown) {
  pending[kind] = { uri, value };
}

function take<T>(kind: DraftKind, uri?: string): T | null {
  const row = pending[kind];
  if (!row) return null;
  if (uri && row.uri && row.uri !== uri) return null;
  delete pending[kind];
  return row.value as T;
}

/** The quiz options from the brief, with Paris marked correct. */
export const QUIZ_DEFAULT_OPTIONS = ['Paris', 'London', 'Rome', 'Berlin'];

/** The emoji row: heart eyes, fire, thumbs up, crying, laughing, star. */
export const SLIDER_EMOJIS = ['😍', '🔥', '👍', '😢', '😂', '⭐'];

/** The song rows the Add Music screen offers. */
export const MUSIC_LIBRARY = [
  {
    id: 'song-blinding-lights',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    duration: '3:20',
    cover: 'https://picsum.photos/seed/blinding-lights/200/200',
    audioUrl: 'https://cdn.esogram.app/audio/blinding-lights.mp3',
    lyrics: "I'm blinded by the lights\nNo I can't sleep until I feel your touch",
  },
  {
    id: 'song-levitating',
    title: 'Levitating',
    artist: 'Dua Lipa',
    duration: '3:23',
    cover: 'https://picsum.photos/seed/levitating/200/200',
    audioUrl: 'https://cdn.esogram.app/audio/levitating.mp3',
    lyrics: 'I got you, moonlight, you my starlight',
  },
  {
    id: 'song-as-it-was',
    title: 'As It Was',
    artist: 'Harry Styles',
    duration: '2:47',
    cover: 'https://picsum.photos/seed/as-it-was/200/200',
    audioUrl: 'https://cdn.esogram.app/audio/as-it-was.mp3',
    lyrics: 'In this world, it is just us',
  },
] as const;

export type MusicTrack = (typeof MUSIC_LIBRARY)[number];

export const MUSIC_STYLES = ['lyrics', 'cover', 'minimal'] as const;
export type MusicStyle = (typeof MUSIC_STYLES)[number];

export const MUSIC_DURATIONS = [5, 10, 15] as const;

export function newStoryQuiz(question: string, options: string[], correctIndex: number, id?: string): StoryQuiz {
  const createdAt = new Date().toISOString();
  return {
    quizId: id ?? `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    question: question.trim() || 'Ask a quiz question',
    options: options.map((label, index) => ({ id: `q${index}`, label: label.trim() || `Option ${index + 1}` })),
    correctIndex,
    createdAt,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

export function newStorySlider(question: string, emoji: string, id?: string): StorySlider {
  const createdAt = new Date().toISOString();
  return {
    sliderId: id ?? `slider-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    question: question.trim() || 'How do you like this',
    emoji,
    createdAt,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

export function newStoryMusic(
  track: MusicTrack,
  options: { startTime: number; duration: number; style: MusicStyle },
  id?: string
): StoryMusic {
  const createdAt = new Date().toISOString();
  return {
    musicId: id ?? `music-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    songId: track.id,
    title: track.title,
    artist: track.artist,
    cover: track.cover,
    audioUrl: track.audioUrl,
    lyrics: track.lyrics,
    startTime: options.startTime,
    duration: options.duration,
    style: options.style,
    createdAt,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

export function newStoryCountdown(
  title: string,
  target: Date,
  color: string,
  id?: string
): StoryCountdown {
  const createdAt = new Date().toISOString();
  return {
    countdownId: id ?? `countdown-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title.trim() || 'Launch Day',
    targetDate: target.toISOString(),
    color,
    createdAt,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

export function newStoryLink(url: string, text: string, id?: string): StoryLink {
  const createdAt = new Date().toISOString();
  return {
    linkId: id ?? `link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    url: url.trim() || 'https://www.example.com/summer-sale',
    text: text.trim() || 'Visit Website',
    createdAt,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

export const setQuizDraft = (uri: string, quiz: StoryQuiz) => put('quiz', uri, quiz);
export const takeQuizDraft = (uri?: string) => take<StoryQuiz>('quiz', uri);

export const setSliderDraft = (uri: string, slider: StorySlider) => put('slider', uri, slider);
export const takeSliderDraft = (uri?: string) => take<StorySlider>('slider', uri);

export const setMusicDraft = (uri: string, music: StoryMusic) => put('music', uri, music);
export const takeMusicDraft = (uri?: string) => take<StoryMusic>('music', uri);

export const setCountdownDraft = (uri: string, countdown: StoryCountdown) => put('countdown', uri, countdown);
export const takeCountdownDraft = (uri?: string) => take<StoryCountdown>('countdown', uri);

export const setLinkDraft = (uri: string, link: StoryLink) => put('link', uri, link);
export const takeLinkDraft = (uri?: string) => take<StoryLink>('link', uri);

/** "2 DAYS · 14 HOURS" and "Oct 17 · 10:00 AM" for a countdown. */
export function countdownParts(targetIso: string) {
  const remaining = Math.max(0, new Date(targetIso).getTime() - Date.now());
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  const target = new Date(targetIso);
  const date = target.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const time = target.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return { days, hours, label: `${date} · ${time}` };
}

/** "0:12" and "-0:18" for the music card. */
export function clockLabel(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

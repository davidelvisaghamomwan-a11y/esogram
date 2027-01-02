/**
 * Story fixtures.
 *
 * Mocks live in `lib/` in this project (`lib/profileData.ts`, `lib/dmData.ts`).
 * The store is seeded from here, so the viewer, the rings, the viewers sheet and
 * every sticker have real rows before the Worker has story routes.
 *
 * Story kinds: photo, video, boomerang, text.
 * Sticker types: poll, quiz, question, slider, mention, location, hashtag,
 * link, music, countdown, gif.
 */
import { STORY_DURATION } from '@/lib/storyTheme';
import type { StoryMentionStyle } from '@/types/StoryMention';

export type StoryKind = 'photo' | 'video' | 'boomerang' | 'text';

export type StoryViewer = {
  username: string;
  /** ISO time the story was opened. */
  at: string;
};

/** A text layer added in the editor: draggable and resizable. */
export type StoryTextLayer = {
  id: string;
  text: string;
  /** Centre as a share of width/height (0–1). */
  x: number;
  y: number;
  color: string;
  size: number;
  font: 'system' | 'serif' | 'mono' | 'pen' | 'italic' | 'strong' | 'light' | 'modern' | 'neon' | 'dm-sans';
  background: boolean;
  /** Optional on older stories; defaults to centered, still text. */
  alignment?: 'left' | 'center' | 'right';
  animated?: boolean;
};

/** One finger stroke from the editor's brush. */
export type StoryDrawing = {
  id: string;
  /** Marker is a solid line; neon is a glowing line. Missing means marker. */
  pen?: 'marker' | 'neon';
  color: string;
  width: number;
  points: { x: number; y: number }[];
};

type StickerBase = {
  id: string;
  /** Centre, as a share of the story width and height (0–1). */
  x: number;
  y: number;
};

export type LocationStickerStyle = 'classic' | 'gradient' | 'outline' | 'minimal';

export type StorySticker =
  | (StickerBase & {
      type: 'poll';
      question: string;
      options: { id: string; label: string; votes: number }[];
      /** Editor size: 1 is the drawn card. */
      scale?: number;
    })
  | (StickerBase & {
      type: 'quiz';
      question: string;
      options: { id: string; label: string }[];
      /** The right answer, 0 to 3. Older rows only carry `answerId`. */
      correctIndex?: number;
      answerId?: string;
      scale?: number;
    })
  | (StickerBase & {
      type: 'question';
      question: string;
      /** `gradient`, `white`, `black` or `green`. */
      color?: string;
      /** The answer the poster put back into a story. */
      answer?: string;
      /** Editor size: 1 is the drawn card. */
      scale?: number;
    })
  | (StickerBase & { type: 'slider'; emoji: string; value: number; question?: string; scale?: number })
  | (StickerBase & { type: 'mention'; username: string; userId?: string; userPhotoUrl?: string; scale?: number; style?: StoryMentionStyle })
  | (StickerBase & { type: 'location'; locationId: string; name: string; address?: string; latitude?: number; longitude?: number; scale?: number; style?: LocationStickerStyle })
  | (StickerBase & { type: 'hashtag'; tag: string; scale?: number })
  | (StickerBase & { type: 'link'; url: string; label: string; linkId?: string; scale?: number })
  | (StickerBase & {
      type: 'weather';
      city: string;
      /** Celsius at the time the poster added the sticker. Static. */
      temp: number;
      condition: 'sunny' | 'cloudy' | 'rainy';
      style?: 'sunny' | 'cloudy' | 'rainy';
      scale?: number;
    })
  | (StickerBase & {
      type: 'music';
      audioId: string;
      title: string;
      artist: string;
      cover?: string;
      /** The clip the viewer plays (R2 or the catalogue address). */
      audioUrl?: string;
      lyrics?: string;
      startTime?: number;
      duration?: number;
      style?: 'lyrics' | 'cover' | 'minimal';
      scale?: number;
    })
  | (StickerBase & { type: 'countdown'; title: string; endsAt: string; color?: string; scale?: number })
  | (StickerBase & {
      type: 'time';
      /** 24-hour time, e.g. "20:00". Static text the poster picked. */
      time: string;
      /** 12-hour display, e.g. "8:00 PM". */
      display: string;
      /** Full date label, e.g. "Wednesday Dec 16". */
      date: string;
      style?: 'digital_navy' | 'analog_white' | 'minimal_black';
      scale?: number;
    })
  | (StickerBase & {
      type: 'gif';
      emoji: string;
      label: string;
      /** A real GIPHY GIF; absent means the old emoji tile. */
      url?: string;
      gifId?: string;
      /** Editor transforms: 1 is the drawn size. */
      scale?: number;
      rotation?: number;
      aspect?: number;
    });

export type Story = {
  id: string;
  /** The Worker row id, when this row also lives on the server. */
  remoteId?: string;
  /** The server enforced the viewer's access to this story. */
  visibilityVerified?: boolean;
  username: string;
  /** The Worker account id of the story owner, when known. */
  userId?: string;
  isVerified?: boolean;
  /** The owner's real profile photo from the feed or profile row. */
  avatarUrl?: string;
  /** Who may reply or react to this story. */
  replyPrivacy?: 'everyone' | 'followers' | 'off';
  /** Server answer: false hides the reply box (privacy Off or followers only). */
  canReply?: boolean;
  kind: StoryKind;
  /** Photo URL, or the poster for a video. */
  image?: string;
  /** Bundled video asset (number) or a URL. */
  video?: number | string;
  /** Text stories carry the words and a background colour. */
  text?: string;
  background?: string;
  durationMs: number;
  createdAt: string;
  audience: 'everyone' | 'close_friends';
  /** Story lifetime set on the Your Story page. Stories expire after 24 hours. */
  expiresIn?: '24h';
  /** The user's photo, when the story has one. */
  photo?: string;
  allowReshare?: boolean;
  canReshare?: boolean;
  originalUsername?: string;
  caption?: string;
  stickers: StorySticker[];
  likes: number;
  replies: number;
  viewers: StoryViewer[];
  /** Server view count of your own story; the viewer rows load in the sheet. */
  viewCount?: number;
  /** Set when the story belongs to a highlight. */
  highlightId?: string;
  /** Saved to the archive (Settings → Save to archive). */
  archived?: boolean;
  /** Editor layers. */
  photoScale?: number;
  photoX?: number;
  photoY?: number;
  texts?: StoryTextLayer[];
  drawings?: StoryDrawing[];
  /** Filter name (config/filters.ts); the viewer redraws the same numbers. */
  filter?: string;
  /** 0 to 1. Missing means the full filter, as before intensity existed. */
  filterIntensity?: number;
  /** Camera/editor effect name from STORY_EFFECTS. */
  effect?: string;
  /** Chosen track; also shown as a music pill by the editor. */
  music?: { id: string; title: string; artist: string; startTime?: number; duration?: number; fromDatabase?: boolean };
  /** Video level set in the editor, 0 to 1. Missing means full volume. */
  videoVolume?: number;
  /** Music level set in the editor, 0 to 1. Missing means full volume. */
  musicVolume?: number;
  /** Sound button off in the editor: no added music plays, but the music label stays. */
  musicMuted?: boolean;
};

export type StoryDraft = {
  ownerId?: string;
  id: string;
  uri: string;
  kind: StoryKind;
  durationMs: number;
  caption?: string;
  createdAt: string;
  /** How many overlays the draft holds, for the row subtitle. */
  itemCount: number;
  photoScale?: number;
  photoX?: number;
  photoY?: number;
  texts?: StoryTextLayer[];
  stickers?: StorySticker[];
  drawings?: StoryDrawing[];
  filterId?: string;
  filterIntensity?: number;
  effect?: string;
  music?: Story['music'];
  videoVolume?: number;
  musicVolume?: number;
  musicMuted?: boolean;
  audience?: Story['audience'];
};

export type StorySettings = {
  /** People who never see a story. */
  hideFrom: string[];
  /** @deprecated Membership lives in settingsStore.closeFriends. */
  closeFriends: string[];
  replies: 'everyone' | 'followers' | 'off';
  allowSharing: boolean;
  /** ON by default, as on Instagram. */
  saveToArchive: boolean;
  saveToGallery: boolean;
  /** Keep viewer rows after the 24 hours, so insights stay readable. */
  saveViewers: boolean;
  /**
   * Also post a story to Facebook. The app records the choice only: no
   * Facebook account is linked here, so nothing is sent.
   */
  shareToFacebook: boolean;
};

export const DEFAULT_STORY_SETTINGS: StorySettings = {
  hideFrom: [],
  // Kept for already-saved blobs; nothing reads it for membership any more.
  closeFriends: [],
  replies: 'everyone',
  allowSharing: true,
  saveToArchive: true,
  saveToGallery: false,
  saveViewers: true,
  shareToFacebook: false,
};

const photo = (seed: string, width = 720, height = 1280) =>
  `https://picsum.photos/seed/${encodeURIComponent(seed)}/${width}/${height}`;

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

function viewers(...names: string[]): StoryViewer[] {
  return names.map((username, index) => ({
    username,
    at: hoursAgo(1 + index * 0.4),
  }));
}

const POLL = (id: string, question: string, yes: number, no: number): StorySticker => ({
  id,
  type: 'poll',
  x: 0.5,
  y: 0.68,
  question,
  options: [
    { id: 'yes', label: 'Yes', votes: yes },
    { id: 'no', label: 'No', votes: no },
  ],
});

const QUIZ = (id: string, question: string, options: string[], answerIndex: number): StorySticker => ({
  id,
  type: 'quiz',
  x: 0.5,
  y: 0.66,
  question,
  options: options.map((label, index) => ({ id: `q${index}`, label })),
  correctIndex: answerIndex,
  answerId: `q${answerIndex}`,
});

/**
 * No bundled story accounts. Story rows are supplied by the authenticated
 * Worker feed; this export remains empty for legacy callers.
 */
export const SEED_STORY_USERS = [] as const;

export function seedStories(): Record<string, Story[]> {
  // No fixtures: the tray shows only stories that exist on the API.
  return {};
}

export const STORY_PEOPLE = [] as const;

/** The reasons offered in the editor's sticker sheet, in order. */
export const STICKER_TYPES = [
  'location',
  'mention',
  'hashtag',
  'poll',
  'quiz',
  'question',
  'slider',
  'music',
  'countdown',
  'link',
  'gif',
] as const;

export type StickerType = (typeof STICKER_TYPES)[number];

export const STICKER_LABELS: Record<StickerType, string> = {
  location: 'Location',
  mention: 'Mention',
  hashtag: 'Hashtag',
  poll: 'Poll',
  quiz: 'Quiz',
  question: 'Question',
  slider: 'Emoji Slider',
  music: 'Music',
  countdown: 'Countdown',
  link: 'Link',
  gif: 'GIF',
};

/** Editor filters: a tint over the photo, as in the create flow. */
export const STORY_FILTERS = [
  { name: 'Original', tint: 'transparent', opacity: 0 },
  { name: 'Clarendon', tint: '#3B6EA5', opacity: 0.16 },
  { name: 'Juno', tint: '#FF7A00', opacity: 0.14 },
  { name: 'Gingham', tint: '#F4E7D3', opacity: 0.18 },
  { name: 'Lark', tint: '#87CEEB', opacity: 0.12 },
  { name: 'Moon', tint: '#8E8E8E', opacity: 0.3 },
  { name: 'Reyes', tint: '#B9A58A', opacity: 0.2 },
] as const;

/** The small effects row on the camera and in the editor. */
export const STORY_EFFECTS = [
  'None',
  'Film grain',
  'Glitter',
  'VHS',
  'Warm light',
  'Cool light',
] as const;

export function findStoryIn(
  stories: Record<string, Story[]>,
  idOrUsername: string
): { story: Story; username: string } | null {
  for (const [username, list] of Object.entries(stories)) {
    const story = list.find((item) => item.id === idOrUsername);
    if (story) return { story, username };
  }
  return null;
}

export function storyTimeAgo(iso: string): string {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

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
  font: 'system' | 'serif' | 'mono';
  background: boolean;
};

/** One finger stroke from the editor's brush. */
export type StoryDrawing = {
  id: string;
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

export type StorySticker =
  | (StickerBase & {
      type: 'poll';
      question: string;
      options: { id: string; label: string; votes: number }[];
    })
  | (StickerBase & {
      type: 'quiz';
      question: string;
      options: { id: string; label: string }[];
      answerId: string;
    })
  | (StickerBase & { type: 'question'; question: string })
  | (StickerBase & { type: 'slider'; emoji: string; value: number })
  | (StickerBase & { type: 'mention'; username: string })
  | (StickerBase & { type: 'location'; locationId: string; name: string })
  | (StickerBase & { type: 'hashtag'; tag: string })
  | (StickerBase & { type: 'link'; url: string; label: string })
  | (StickerBase & { type: 'music'; audioId: string; title: string; artist: string })
  | (StickerBase & { type: 'countdown'; title: string; endsAt: string })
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
  username: string;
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
  caption?: string;
  stickers: StorySticker[];
  likes: number;
  replies: number;
  viewers: StoryViewer[];
  /** Set when the story belongs to a highlight. */
  highlightId?: string;
  /** Saved to the archive (Settings → Save to archive). */
  archived?: boolean;
  /** Editor layers. */
  texts?: StoryTextLayer[];
  drawings?: StoryDrawing[];
  /** Filter name (config/filters.ts); the viewer redraws the same numbers. */
  filter?: string;
  /** 0 to 1. Missing means the full filter, as before intensity existed. */
  filterIntensity?: number;
  /** Camera/editor effect name from STORY_EFFECTS. */
  effect?: string;
  /** Chosen track; also shown as a music pill by the editor. */
  music?: { id: string; title: string; artist: string };
};

export type StoryDraft = {
  id: string;
  uri: string;
  kind: StoryKind;
  durationMs: number;
  caption?: string;
  createdAt: string;
  /** How many overlays the draft holds, for the row subtitle. */
  itemCount: number;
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
  answerId: `q${answerIndex}`,
});

/**
 * Seven accounts with 1–3 live stories each: every kind and every sticker
 * appears at least once, so a reviewer can tap all of them.
 */
export const SEED_STORY_USERS = [
  'alex_travels',
  'jordan_hikes',
  'maya.films',
  'lina_bakes',
  'nora_shoots',
  'theo_wanders',
  'kai_eats',
] as const;

export function seedStories(): Record<string, Story[]> {
  return {
    alex_travels: [
      {
        id: 'story-alex-1',
        username: 'alex_travels',
        kind: 'photo',
        image: photo('story-kyoto-lanterns'),
        durationMs: STORY_DURATION.photo,
        createdAt: hoursAgo(0.4),
        audience: 'everyone',
        caption: 'Lanterns on every corner in Gion tonight.',
        stickers: [
          {
            id: 'alex-sticker-location',
            type: 'location',
            x: 0.36,
            y: 0.2,
            locationId: 'kyoto',
            name: 'Kyoto, Japan',
          },
          {
            id: 'alex-sticker-hashtag',
            type: 'hashtag',
            x: 0.68,
            y: 0.24,
            tag: 'kyoto',
          },
          POLL('alex-sticker-poll', 'Should I post the full set?', 42, 8),
        ],
        likes: 18,
        replies: 4,
        viewers: viewers('jordan_hikes', 'maya.films', 'lina_bakes', 'nora_shoots', 'theo_wanders', 'kai_eats'),
      },
      {
        id: 'story-alex-2',
        username: 'alex_travels',
        kind: 'boomerang',
        image: photo('story-market-figs'),
        durationMs: STORY_DURATION.boomerang,
        createdAt: hoursAgo(0.3),
        audience: 'everyone',
        stickers: [
          {
            id: 'alex-sticker-slider',
            type: 'slider',
            x: 0.5,
            y: 0.74,
            emoji: '🔥',
            value: 62,
          },
          {
            id: 'alex-sticker-music',
            type: 'music',
            x: 0.3,
            y: 0.86,
            audioId: 'audio-night-market',
            title: 'Night Market',
            artist: 'Kaito',
          },
        ],
        likes: 11,
        replies: 2,
        viewers: viewers('maya.films', 'lina_bakes', 'jordan_hikes'),
      },
      {
        id: 'story-alex-3',
        username: 'alex_travels',
        kind: 'text',
        text: 'Slow morning. Coffee, then the 28 tram.',
        background: '#1D3B53',
        durationMs: STORY_DURATION.text,
        createdAt: hoursAgo(0.2),
        audience: 'close_friends',
        stickers: [],
        likes: 6,
        replies: 1,
        viewers: viewers('lina_bakes', 'maya.films'),
        archived: true,
      },
    ],
    jordan_hikes: [
      {
        id: 'story-jordan-1',
        username: 'jordan_hikes',
        kind: 'photo',
        image: photo('story-jordan-summit'),
        durationMs: STORY_DURATION.photo,
        createdAt: hoursAgo(1.2),
        audience: 'everyone',
        stickers: [
          {
            id: 'jordan-sticker-countdown',
            type: 'countdown',
            x: 0.5,
            y: 0.2,
            title: 'Sunrise hike',
            endsAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
          },
          {
            id: 'jordan-sticker-location',
            type: 'location',
            x: 0.38,
            y: 0.84,
            locationId: 'madeira',
            name: 'Madeira, Portugal',
          },
        ],
        likes: 24,
        replies: 6,
        viewers: viewers('alex_travels', 'theo_wanders', 'maya.films', 'nora_shoots'),
      },
      {
        id: 'story-jordan-2',
        username: 'jordan_hikes',
        kind: 'video',
        image: photo('story-jordan-ridge'),
        video: require('@/assets/videos/sample-flower.mp4'),
        durationMs: 8000,
        createdAt: hoursAgo(0.9),
        audience: 'everyone',
        stickers: [
          QUIZ('jordan-sticker-quiz', 'How high is this ridge?', ['900 m', '1,400 m', '1,800 m'], 2),
        ],
        likes: 9,
        replies: 3,
        viewers: viewers('alex_travels', 'maya.films'),
      },
    ],
    'maya.films': [
      {
        id: 'story-maya-1',
        username: 'maya.films',
        kind: 'photo',
        image: photo('story-maya-set'),
        durationMs: STORY_DURATION.photo,
        createdAt: hoursAgo(2.4),
        audience: 'everyone',
        stickers: [
          {
            id: 'maya-sticker-question',
            type: 'question',
            x: 0.5,
            y: 0.2,
            question: 'Ask me anything about 16mm film',
          },
          {
            id: 'maya-sticker-mention',
            type: 'mention',
            x: 0.62,
            y: 0.82,
            username: 'nora_shoots',
          },
        ],
        likes: 31,
        replies: 12,
        viewers: viewers('alex_travels', 'nora_shoots', 'lina_bakes', 'jordan_hikes', 'kai_eats'),
      },
      {
        id: 'story-maya-2',
        username: 'maya.films',
        kind: 'video',
        image: photo('story-maya-portrait'),
        video: require('@/assets/videos/sample-flower.mp4'),
        durationMs: 6000,
        createdAt: hoursAgo(2),
        audience: 'everyone',
        stickers: [
          {
            id: 'maya-sticker-link',
            type: 'link',
            x: 0.5,
            y: 0.76,
            url: 'https://instaclone.app/profile/maya.films',
            label: 'See the short film',
          },
        ],
        likes: 14,
        replies: 2,
        viewers: viewers('alex_travels', 'nora_shoots'),
      },
    ],
    lina_bakes: [
      {
        id: 'story-lina-1',
        username: 'lina_bakes',
        kind: 'photo',
        image: photo('story-lina-buns'),
        durationMs: STORY_DURATION.photo,
        createdAt: hoursAgo(3.5),
        audience: 'everyone',
        stickers: [
          QUIZ('lina-sticker-quiz', 'What makes the crumb light?', ['Butter', 'Cold proof', 'More sugar'], 1),
          {
            id: 'lina-sticker-mention',
            type: 'mention',
            x: 0.5,
            y: 0.86,
            username: 'kai_eats',
          },
        ],
        likes: 17,
        replies: 8,
        viewers: viewers('alex_travels', 'kai_eats', 'maya.films'),
      },
      {
        id: 'story-lina-2',
        username: 'lina_bakes',
        kind: 'text',
        text: 'Third try. Finally the crumb is right.',
        background: '#7A3B2E',
        durationMs: STORY_DURATION.text,
        createdAt: hoursAgo(3),
        audience: 'close_friends',
        stickers: [],
        likes: 4,
        replies: 0,
        viewers: viewers('alex_travels'),
      },
    ],
    nora_shoots: [
      {
        id: 'story-nora-1',
        username: 'nora_shoots',
        kind: 'photo',
        image: photo('story-nora-window'),
        durationMs: STORY_DURATION.photo,
        createdAt: hoursAgo(5),
        audience: 'everyone',
        stickers: [
          POLL('nora-sticker-poll', 'Natural light or flash?', 61, 12),
          {
            id: 'nora-sticker-hashtag',
            type: 'hashtag',
            x: 0.3,
            y: 0.86,
            tag: 'portrait',
          },
        ],
        likes: 22,
        replies: 5,
        viewers: viewers('maya.films', 'alex_travels', 'lina_bakes'),
      },
    ],
    theo_wanders: [
      {
        id: 'story-theo-1',
        username: 'theo_wanders',
        kind: 'photo',
        image: photo('story-theo-street'),
        durationMs: STORY_DURATION.photo,
        createdAt: hoursAgo(7),
        audience: 'everyone',
        stickers: [
          {
            id: 'theo-sticker-location',
            type: 'location',
            x: 0.5,
            y: 0.2,
            locationId: 'evora',
            name: 'Évora, Portugal',
          },
          {
            id: 'theo-sticker-hashtag',
            type: 'hashtag',
            x: 0.5,
            y: 0.8,
            tag: 'slowliving',
          },
        ],
        likes: 8,
        replies: 1,
        viewers: viewers('jordan_hikes', 'alex_travels'),
      },
    ],
    kai_eats: [
      {
        id: 'story-kai-1',
        username: 'kai_eats',
        kind: 'boomerang',
        image: photo('story-kai-bowl'),
        durationMs: STORY_DURATION.boomerang,
        createdAt: hoursAgo(9),
        audience: 'everyone',
        stickers: [
          {
            id: 'kai-sticker-slider',
            type: 'slider',
            x: 0.5,
            y: 0.7,
            emoji: '🌶️',
            value: 80,
          },
        ],
        likes: 13,
        replies: 2,
        viewers: viewers('lina_bakes', 'alex_travels'),
      },
    ],
  };
}

/** A short list for the "Send to" and viewers sheets. */
export const STORY_PEOPLE = [
  'jordan_hikes',
  'maya.films',
  'lina_bakes',
  'nora_shoots',
  'theo_wanders',
  'kai_eats',
] as const;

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
  slider: 'Slider',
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

/** Music tracks offered by the picker. */
export const STORY_TRACKS = [
  { id: 'audio-night-market', title: 'Night Market', artist: 'Kaito' },
  { id: 'audio-original-alex', title: 'Original audio', artist: 'alex_travels' },
  { id: 'audio-original-maya', title: 'Original audio', artist: 'maya.films' },
  { id: 'audio-slow-morning', title: 'Slow Morning', artist: 'Lumen' },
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

/**
 * Story state (Zustand + AsyncStorage).
 *
 * One store for:
 *   - every account's live stories (seeded from `lib/storyData.ts`);
 *   - seen rings, likes, poll votes, quiz answers, question answers, sliders;
 *   - countdown reminders, drafts, story settings and the archive;
 *   - new rows from the socket (`new_story`, `new_view`).
 *
 * Reads survive a restart; the seeded rows are rebuilt with fresh times so the
 * rings never go stale in the demo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  DEFAULT_STORY_SETTINGS,
  findStoryIn,
  seedStories,
  type Story,
  type StoryDraft,
  type StoryDrawing,
  type StorySettings,
  type StorySticker,
  type StoryTextLayer,
  type StoryViewer,
} from '@/lib/storyData';
import { STORY_DURATION } from '@/lib/storyTheme';
import { uploadStoryMedia } from '@/lib/uploads';
import {
  answerQuestion,
  answerQuiz,
  createStory as createStoryRemote,
  deleteStoryRemote,
  likeStoryRemote,
  markStorySeen,
  replyToStory,
  slideEmoji,
  votePoll,
} from '@/lib/storyApi';

const STORAGE_KEY = 'instaclone.stories.v1';

export type NewStoryInput = {
  username?: string;
  kind: Story['kind'];
  image?: string;
  video?: number | string;
  text?: string;
  background?: string;
  durationMs?: number;
  audience?: Story['audience'];
  caption?: string;
  stickers?: StorySticker[];
  highlightId?: string;
  texts?: StoryTextLayer[];
  drawings?: StoryDrawing[];
  filter?: string;
  effect?: string;
  music?: Story['music'];
};

type Persisted = {
  seen: Record<string, boolean>;
  liked: Record<string, boolean>;
  pollVotes: Record<string, string>;
  quizChoices: Record<string, string>;
  answers: Record<string, string[]>;
  sliders: Record<string, number>;
  reminders: string[];
  drafts: StoryDraft[];
  settings: StorySettings;
  createdStories: Story[];
  deletedIds: string[];
};

export type StoryState = {
  stories: Record<string, Story[]>;
  seen: Record<string, boolean>;
  liked: Record<string, boolean>;
  pollVotes: Record<string, string>;
  quizChoices: Record<string, string>;
  answers: Record<string, string[]>;
  sliders: Record<string, number>;
  reminders: string[];
  drafts: StoryDraft[];
  settings: StorySettings;
  archived: Story[];
  deletedIds: string[];
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  addStory: (input: NewStoryInput) => string;
  deleteStory: (id: string) => void;
  archiveStory: (id: string) => void;
  markSeen: (id: string) => void;
  toggleLike: (id: string) => boolean;
  vote: (storyId: string, stickerId: string, optionId: string) => void;
  answerQuiz: (storyId: string, stickerId: string, optionId: string) => void;
  answerQuestion: (storyId: string, stickerId: string, text: string) => void;
  setSlider: (storyId: string, stickerId: string, value: number) => void;
  setReminder: (storyId: string) => void;
  addDraft: (draft: Omit<StoryDraft, 'id' | 'createdAt'>) => void;
  removeDraft: (id: string) => void;
  updateSettings: (patch: Partial<StorySettings>) => void;
  receiveStory: (story: Story) => void;
  addViewer: (storyId: string, username: string) => void;
  findStory: (idOrUsername: string) => Story | null;
  storyById: (id: string) => Story | null;
};

function storyMediaType(kind: Story['kind']): 'IMAGE' | 'VIDEO' | 'TEXT' | 'BOOMERANG' {
  if (kind === 'video') return 'VIDEO';
  if (kind === 'boomerang') return 'BOOMERANG';
  if (kind === 'text') return 'TEXT';
  return 'IMAGE';
}

function storyAudience(audience: Story['audience'] | undefined): 'EVERYONE' | 'CLOSE_FRIENDS' {
  return audience === 'close_friends' ? 'CLOSE_FRIENDS' : 'EVERYONE';
}

/** Uploads the local file first, then posts the full canvas to the Worker. */
async function publishStory(story: Story): Promise<void> {
  const source = story.image ?? (typeof story.video === 'string' ? story.video : undefined);
  let mediaKey: string | undefined;
  if (source && !/^https?:/.test(source)) {
    const isVideo = story.kind === 'video' || story.kind === 'boomerang';
    const extension = source.split('.').pop()?.toLowerCase() ?? (isVideo ? 'mp4' : 'jpg');
    try {
      const uploaded = await uploadStoryMedia({
        uri: source,
        kind: isVideo ? 'video' : 'image',
        fileName: `story-${story.id}.${extension}`,
        mimeType: isVideo ? 'video/mp4' : 'image/jpeg',
        width: 1080,
        height: 1920,
        fileSize: null,
        durationMs: story.durationMs ?? null,
      });
      if (!uploaded.mocked) mediaKey = uploaded.key;
    } catch {
      return;
    }
  }
  if (!mediaKey && story.kind !== 'text') return;
  await createStoryRemote({
    media_type: storyMediaType(story.kind),
    media_key: mediaKey,
    duration: Math.max(1, Math.round((story.durationMs ?? 5000) / 1000)),
    filter_id: story.filter ?? null,
    background_color: story.background ?? '#000000',
    audience: storyAudience(story.audience),
    stickers: story.stickers ?? [],
    text_layers: story.texts ?? [],
    caption: story.caption ?? story.text ?? null,
    music: story.music ?? null,
  });
}

function mergeStories(created: Story[], deletedIds: string[]): Record<string, Story[]> {
  const merged = seedStories();
  for (const story of created) {
    if (deletedIds.includes(story.id)) continue;
    merged[story.username] = [story, ...(merged[story.username] ?? [])];
  }
  for (const key of Object.keys(merged)) {
    merged[key] = merged[key].filter((story) => !deletedIds.includes(story.id));
  }
  return merged;
}

function collectArchived(stories: Record<string, Story[]>): Story[] {
  return Object.values(stories)
    .flat()
    .filter((story) => story.archived);
}

function persist(state: StoryState) {
  const data: Persisted = {
    seen: state.seen,
    liked: state.liked,
    pollVotes: state.pollVotes,
    quizChoices: state.quizChoices,
    answers: state.answers,
    sliders: state.sliders,
    reminders: state.reminders,
    drafts: state.drafts,
    settings: state.settings,
    createdStories: Object.values(state.stories)
      .flat()
      .filter((story) => !seedStories()[story.username]?.some((seed) => seed.id === story.id)),
    deletedIds: state.deletedIds,
  };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

/** Replaces the `answered` count on a poll option for the local view. */
function withVote(story: Story, stickerId: string, optionId: string): Story {
  return {
    ...story,
    stickers: story.stickers.map((sticker) => {
      if (sticker.id !== stickerId || sticker.type !== 'poll') return sticker;
      return {
        ...sticker,
        options: sticker.options.map((option) =>
          option.id === optionId ? { ...option, votes: option.votes + 1 } : option
        ),
      };
    }),
  };
}

export const useStoryStore = create<StoryState>((set, get) => ({
  stories: mergeStories([], []),
  seen: {},
  liked: {},
  pollVotes: {},
  quizChoices: {},
  answers: {},
  sliders: {},
  reminders: [],
  drafts: [],
  settings: DEFAULT_STORY_SETTINGS,
  archived: [],
  deletedIds: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    let data: Partial<Persisted> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) data = JSON.parse(raw) as Partial<Persisted>;
    } catch {
      // A corrupt blob starts from the seeds.
    }
    const settings = { ...DEFAULT_STORY_SETTINGS, ...(data.settings ?? {}) };
    const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];
    const created = Array.isArray(data.createdStories) ? data.createdStories : [];
    const stories = mergeStories(created, deletedIds);
    set({
      stories,
      seen: data.seen ?? {},
      liked: data.liked ?? {},
      pollVotes: data.pollVotes ?? {},
      quizChoices: data.quizChoices ?? {},
      answers: data.answers ?? {},
      sliders: data.sliders ?? {},
      reminders: data.reminders ?? [],
      drafts: data.drafts ?? [],
      settings,
      archived: collectArchived(stories),
      deletedIds,
      status: 'ready',
    });
  },

  addStory: (input) => {
    const username = input.username ?? 'alex_travels';
    const id = `story-user-${Date.now()}`;
    const story: Story = {
      id,
      username,
      kind: input.kind,
      image: input.image,
      video: input.video,
      text: input.text,
      background: input.background,
      durationMs:
        input.durationMs ??
        (input.kind === 'video'
          ? STORY_DURATION.videoFallback
          : input.kind === 'boomerang'
            ? STORY_DURATION.boomerang
            : STORY_DURATION.photo),
      createdAt: new Date().toISOString(),
      audience: input.audience ?? 'everyone',
      caption: input.caption,
      stickers: input.stickers ?? [],
      likes: 0,
      replies: 0,
      viewers: [],
      highlightId: input.highlightId,
      archived: get().settings.saveToArchive ? true : undefined,
      texts: input.texts,
      drawings: input.drawings,
      filter: input.filter,
      effect: input.effect,
      music: input.music,
    };
    set((state) => {
      const stories = {
        ...state.stories,
        [username]: [story, ...(state.stories[username] ?? [])],
      };
      return { stories, archived: collectArchived(stories) };
    });
    persist(get());
    void publishStory(story);
    return id;
  },

  deleteStory: (id) => {
    set((state) => {
      const stories: Record<string, Story[]> = {};
      for (const [username, list] of Object.entries(state.stories)) {
        stories[username] = list.filter((story) => story.id !== id);
      }
      return {
        stories,
        archived: collectArchived(stories),
        deletedIds: [...new Set([...state.deletedIds, id])],
      };
    });
    persist(get());
    void deleteStoryRemote(id).catch(() => {});
  },

  /** More → Save: keeps the story in the archive grid. */
  archiveStory: (id) => {
    set((state) => {
      const stories: Record<string, Story[]> = {};
      for (const [username, list] of Object.entries(state.stories)) {
        stories[username] = list.map((story) =>
          story.id === id ? { ...story, archived: true } : story
        );
      }
      return { stories, archived: collectArchived(stories) };
    });
    persist(get());
  },

  /** Seen after one second in the viewer: it fills the ring and adds a viewer. */
  markSeen: (id) => {
    if (get().seen[id]) return;
    set((state) => ({ seen: { ...state.seen, [id]: true } }));
    persist(get());
    void markStorySeen(id).catch(() => {});
  },

  toggleLike: (id) => {
    const next = !get().liked[id];
    const story = get().storyById(id);
    set((state) => ({
      liked: { ...state.liked, [id]: next },
      stories: story
        ? {
            ...state.stories,
            [story.username]: state.stories[story.username].map((item) =>
              item.id === id ? { ...item, likes: Math.max(0, item.likes + (next ? 1 : -1)) } : item
            ),
          }
        : state.stories,
    }));
    persist(get());
    void likeStoryRemote(id, next).catch(() => {});
    return next;
  },

  vote: (storyId, stickerId, optionId) => {
    if (get().pollVotes[storyId]) return;
    const story = get().storyById(storyId);
    set((state) => ({
      pollVotes: { ...state.pollVotes, [storyId]: optionId },
      stories: story
        ? {
            ...state.stories,
            [story.username]: state.stories[story.username].map((item) =>
              item.id === storyId ? withVote(item, stickerId, optionId) : item
            ),
          }
        : state.stories,
    }));
    persist(get());
    void votePoll(storyId, stickerId, optionId).catch(() => {});
  },

  answerQuiz: (storyId, stickerId, optionId) => {
    if (get().quizChoices[storyId]) return;
    set((state) => ({ quizChoices: { ...state.quizChoices, [storyId]: optionId } }));
    persist(get());
    void answerQuiz(storyId, stickerId, optionId).catch(() => {});
  },

  answerQuestion: (storyId, stickerId, text) => {
    const clean = text.trim();
    if (!clean) return;
    set((state) => ({
      answers: {
        ...state.answers,
        [storyId]: [...new Set([...(state.answers[storyId] ?? []), clean])],
      },
    }));
    persist(get());
    void answerQuestion(storyId, stickerId, clean).catch(() => {});
  },

  setSlider: (storyId, _stickerId, value) => {
    set((state) => ({ sliders: { ...state.sliders, [storyId]: value } }));
    persist(get());
    void slideEmoji(storyId, _stickerId, value).catch(() => {});
  },

  setReminder: (storyId) => {
    set((state) => ({
      reminders: [...new Set([...state.reminders, storyId])],
    }));
    persist(get());
  },

  addDraft: (draft) => {
    const row: StoryDraft = {
      ...draft,
      id: `draft-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    set((state) => ({ drafts: [row, ...state.drafts] }));
    persist(get());
  },

  removeDraft: (id) => {
    set((state) => ({ drafts: state.drafts.filter((draft) => draft.id !== id) }));
    persist(get());
  },

  updateSettings: (patch) => {
    set({ settings: { ...get().settings, ...patch } });
    persist(get());
  },

  receiveStory: (story) => {
    set((state) => ({
      stories: {
        ...state.stories,
        [story.username]: [
          story,
          ...(state.stories[story.username] ?? []).filter((item) => item.id !== story.id),
        ],
      },
    }));
    persist(get());
  },

  addViewer: (storyId, username) => {
    const story = get().storyById(storyId);
    if (!story || story.viewers.some((viewer) => viewer.username === username)) return;
    const viewer: StoryViewer = { username, at: new Date().toISOString() };
    set((state) => ({
      stories: {
        ...state.stories,
        [story.username]: state.stories[story.username].map((item) =>
          item.id === storyId ? { ...item, viewers: [viewer, ...item.viewers] } : item
        ),
      },
    }));
    persist(get());
  },

  /** The viewer resolves `instaclone://story/123` (an id) or a username. */
  findStory: (idOrUsername) => {
    const found = findStoryIn(get().stories, idOrUsername);
    return found ? found.story : null;
  },

  storyById: (id) => {
    for (const list of Object.values(get().stories)) {
      const row = list.find((story) => story.id === id);
      if (row) return row;
    }
    return null;
  },
}));

/** Loads the store once; the root layout also calls this. */
if (typeof window !== 'undefined') {
  void useStoryStore.getState().hydrate();
}

/** Stories for an account, newest first. */
export function storiesFor(
  state: Pick<StoryState, 'stories'>,
  username: string
): Story[] {
  return state.stories[username] ?? [];
}

/** A ring is unseen when any of that account's stories is unseen. */
export function hasUnseenStories(
  state: Pick<StoryState, 'stories' | 'seen'>,
  username: string
): boolean {
  const list = state.stories[username] ?? [];
  return list.some((story) => !state.seen[story.id]);
}

/** Short reply that becomes a DM: `POST /stories/:id/reply`. */
export function sendStoryReply(storyId: string, text: string): Promise<boolean> {
  return replyToStory(storyId, text);
}

import { auth } from '@/lib/firebase';
import { cacheMediaUri, freshSection, readBackgroundContent } from '@/lib/backgroundContentCache';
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
import { ensureLaunchCleanup } from '@/lib/launchCleanup';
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
import { resolveStoryDurationMs, STORY_PHOTO_DB_MUSIC_MS, STORY_VIDEO_MAX_MS } from '@/lib/storyDuration';
import { liveStories } from '@/lib/storyNavigation';
import { createPosterFrame, uploadStoryMedia } from '@/lib/uploads';
import { mixVideoAudio } from '@/lib/media/mixVideoAudio';
import { isApiConfigured } from '@/lib/config';
import { getUploadUrl, uploadToSignedUrl } from '@/utils/cloudflareApi';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  answerQuestion,
  answerQuiz,
  createStory as createStoryRemote,
  deleteStoryRemote,
  fetchStoryFeed,
  likeStoryRemote,
  isStoryPrivacyEnforced,
  isStoryPositionSupported,
  markStorySeen,
  replyToStory,
  slideEmoji,
  votePoll,
  type StoryFeedRow,
  type StoryReactionResult,
  type StoryReplyResult,
} from '@/lib/storyApi';

const STORAGE_KEY = 'instaclone.stories.v1';

/** The demo rows are fixtures, not accounts. A live feed replaces them. */
const SEED_IDS = new Set(Object.values(seedStories()).flat().map((story) => story.id));
/** Handles shipped only as local demo profiles in older builds. */
const LEGACY_DEMO_USERNAMES = new Set([
  'alex_travels',
  'jordan_hikes',
  'theo_wanders',
  'lina_bakes',
  'sam_surfs',
  'nora_shoots',
  'kai_eats',
  'maya.films',
]);
// Keep a refresh or socket event from putting a story back while its delete is pending.
const pendingStoryDeletes = new Set<string>();

export type NewStoryInput = {
  username?: string;
  kind: Story['kind'];
  image?: string;
  video?: number | string;
  text?: string;
  background?: string;
  durationMs?: number;
  audience?: Story['audience'];
  expiresIn?: '24h';
  photo?: string;
  viewers?: StoryViewer[];
  caption?: string;
  stickers?: StorySticker[];
  highlightId?: string;
  photoScale?: number;
  photoX?: number;
  photoY?: number;
  texts?: StoryTextLayer[];
  drawings?: StoryDrawing[];
  filter?: string;
  filterIntensity?: number;
  effect?: string;
  music?: Story['music'];
  /** Editor levels, 0 to 1; the viewer plays the story at the same mix. */
  videoVolume?: number;
  musicVolume?: number;
  /** Sound button off: no added music plays, but the music label stays. */
  musicMuted?: boolean;
};

export type PublishStoryResult =
  | { status: 'published' | 'local' | 'review'; id: string }
  | { status: 'failed'; message: string };

type Persisted = {
  seen: Record<string, boolean>;
  /** Username -> time that account's stories were finished, newest last. */
  seenOrder: Record<string, number>;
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
  /** True after a feed call succeeded, so a restart does not show the seeds. */
  serverSynced?: boolean;
};

export type StoryState = {
  stories: Record<string, Story[]>;
  seen: Record<string, boolean>;
  /** Username -> time that account's stories were finished, newest last. */
  seenOrder: Record<string, number>;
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
  pendingDeleteIds: string[];
  /** True after GET /api/stories/feed succeeded. The demo rows are then gone. */
  serverSynced: boolean;

  hydrate: () => Promise<void>;
  /** GET /api/stories/feed. Keeps the device rows when the call fails. */
  syncFromServer: () => Promise<boolean>;
  addStory: (input: NewStoryInput) => Promise<PublishStoryResult>;
  deleteStory: (id: string, reason?: string, note?: string) => Promise<boolean>;
  archiveStory: (id: string) => void;
  markSeen: (id: string) => void;
  /** Marks all live stories for one account as seen and moves the ring back. */
  markOwnerSeen: (username: string) => void;
  toggleLike: (id: string, onResult?: (result: StoryReactionResult | null) => void) => boolean;
  vote: (storyId: string, stickerId: string, optionId: string) => void;
  answerQuiz: (storyId: string, stickerId: string, optionId: string) => void;
  answerQuestion: (storyId: string, stickerId: string, text: string) => void;
  setSlider: (storyId: string, stickerId: string, value: number) => void;
  setReminder: (storyId: string) => void;
  addDraft: (draft: Omit<StoryDraft, 'id' | 'createdAt'>) => Promise<void>;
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

/** A Worker feed row as the viewer and the tray read it. */
export function storyFromRow(row: StoryFeedRow): Story {
  const kind: Story['kind'] =
    row.media_type === 'VIDEO'
      ? 'video'
      : row.media_type === 'BOOMERANG'
        ? 'boomerang'
        : row.media_type === 'TEXT'
          ? 'text'
          : 'photo';
  const isVideo = kind === 'video' || kind === 'boomerang';
  const music =
    row.music && typeof row.music === 'object'
      ? (row.music as { trackId?: string; title?: string; artist?: string; startTime?: number; startAt?: number; duration?: number; fromDatabase?: boolean })
      : null;
  const durationSeconds = Math.max(1, Number(row.duration ?? 60) || 60);
  return {
    id: row.id,
    remoteId: row.id,
    userId: row.user_id ?? undefined,
    visibilityVerified: row.visibility_verified === true,
    canReshare: row.can_reshare === true,
    originalUsername: row.original_username ?? undefined,
    username: row.username,
    isVerified: Boolean(row.is_verified),
    avatarUrl: row.avatar_url ?? undefined,
    replyPrivacy: row.reply_privacy === 'followers' || row.reply_privacy === 'off' ? row.reply_privacy : 'everyone',
    canReply: row.can_reply ?? row.reply_privacy !== 'off',
    kind,
    image: isVideo ? row.thumbnail_url ?? undefined : row.media_url ?? row.thumbnail_url ?? undefined,
    video: isVideo ? row.media_url ?? undefined : undefined,
    text: kind === 'text' ? row.caption ?? undefined : undefined,
    background: row.background_color,
    // Photos hold for 15s, or 30s with a database track. A video keeps its saved length, capped at 60s.
    durationMs: isVideo
      ? resolveStoryDurationMs({ kind, durationMs: Math.max(1000, durationSeconds * 1000) })
      : resolveStoryDurationMs({
          kind,
          music: music?.fromDatabase === true ? { fromDatabase: true } : undefined,
        }),
    createdAt: row.created_at,
    audience: row.audience === 'CLOSE_FRIENDS' ? 'close_friends' : 'everyone',
    caption: row.caption ?? undefined,
    stickers: Array.isArray(row.stickers) ? (row.stickers as StorySticker[]) : [],
    likes: Number(row.reaction_count ?? 0),
    replies: Number(row.answers_count ?? 0),
    viewers: [],
    viewCount: Number(row.viewer_count ?? 0),
    highlightId: row.highlight_id ?? undefined,
    filter: row.filter_id ?? undefined,
    filterIntensity: 0.9,
    photoScale: row.photo_scale ?? undefined,
    photoX: row.photo_x ?? undefined,
    photoY: row.photo_y ?? undefined,
    texts: Array.isArray(row.text_layers) ? (row.text_layers as StoryTextLayer[]) : undefined,
    drawings: Array.isArray(row.drawings) ? (row.drawings as StoryDrawing[]) : undefined,
    music: music?.trackId
      ? {
          id: music.trackId,
          title: music.title ?? '',
          artist: music.artist ?? '',
          startTime: music.startAt ?? music.startTime,
          duration: music.duration,
          fromDatabase: music.fromDatabase === true,
        }
      : undefined,
    videoVolume: typeof row.video_volume === 'number' ? row.video_volume : undefined,
    musicVolume: typeof row.music_volume === 'number' ? row.music_volume : undefined,
    musicMuted: row.music_muted === true || Number(row.music_muted ?? 0) === 1,
  };
}

/** Uploads the local file first, then posts the full canvas to the Worker. */
async function publishStory(story: Story): Promise<{ id: string; moderation?: { status: string } } | null> {
  const isVideo = story.kind === 'video' || story.kind === 'boomerang';
  let source = isVideo ? (typeof story.video === 'string' ? story.video : undefined) : story.image;
  // Video stories must contain the selected soundtrack in the exported media,
  // not merely store a music label for the viewer to play separately.
  if (isVideo && source && story.music?.id) {
    const videoDurationMs = Math.max(1000, story.durationMs || 5000);
    const requestedMusicMs = Math.max(1000, Math.round((story.music.duration ?? videoDurationMs / 1000) * 1000));
    const mixed = await mixVideoAudio(source, story.music.id, {
      musicStartMs: Math.max(0, Math.round((story.music.startTime ?? 0) * 1000)),
      musicDurationMs: Math.min(videoDurationMs, requestedMusicMs),
      videoDurationMs,
      videoVolume: story.videoVolume ?? 1,
      musicVolume: story.musicMuted ? 0 : story.musicVolume ?? 1,
    });
    source = mixed.uri;
  }
  let posterKey: string | undefined;
  if (isVideo && source && typeof createPosterFrame === 'function') {
    const poster = await createPosterFrame({
      uri: source,
      kind: 'video',
      fileName: `story-${story.id}.mp4`,
      mimeType: 'video/mp4',
      width: 1080,
      height: 1920,
      fileSize: null,
      durationMs: story.durationMs ?? null,
    }).catch(() => null);
    if (poster) {
      story.image = poster.uri;
      try {
        const uploadedPoster = await uploadStoryMedia(poster);
        if (!uploadedPoster.mocked && uploadedPoster.key) posterKey = uploadedPoster.key;
      } catch {
        // The client falls back to the first video frame when the poster upload fails.
      }
    }
  }
  let mediaKey: string | undefined;
  let mediaUrl: string | undefined;
  if (source && !/^https?:/.test(source)) {
    const suffix = source.split('?')[0].split('.').pop()?.toLowerCase();
    const extension = suffix && /^[a-z0-9]{2,5}$/.test(suffix) ? suffix : (isVideo ? 'mp4' : 'jpg');
    const mimeTypes: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
    const contentType = mimeTypes[extension] ?? (isVideo ? 'video/mp4' : 'image/jpeg');
    /*
     * Step 1 of the Cloudflare upload: POST /api/upload-url gives one signed
     * R2 slot. Step 2: PUT the photo to that URL. The Worker only sees the
     * key, so the bytes never travel through the JSON body.
     */
    const slot = isVideo ? null : await getUploadUrl(`story-${story.id}.${extension}`, contentType);
    if (slot) {
      try {
        const bytes = await (await fetch(source)).blob();
        if (await uploadToSignedUrl(slot, bytes, contentType)) mediaUrl = slot.publicUrl;
      } catch {
        // The multipart route below is the fallback.
      }
    }
    // Servers without /api/upload-url keep the older multipart upload.
    if (!mediaUrl) {
      try {
        const uploaded = await uploadStoryMedia({
          uri: source,
          kind: isVideo ? 'video' : 'image',
          fileName: `story-${story.id}.${extension}`,
          mimeType: contentType,
          width: 1080,
          height: 1920,
          fileSize: null,
          durationMs: story.durationMs ?? null,
        });
        if (!uploaded.mocked) {
          mediaKey = uploaded.key;
          if (isVideo) mediaUrl = uploaded.url;
        }
      } catch {
        return null;
      }
    }
  }
  if (!mediaKey && !mediaUrl && story.kind !== 'text') return null;
  // The poll goes up as its own object; the Worker writes story_polls and
  // rebuilds the sticker from it, so it is not sent twice.
  const pollSticker = story.stickers?.find((item) => item.type === 'poll');
  const poll = pollSticker && pollSticker.type === 'poll'
    ? {
        pollId: pollSticker.id,
        question: pollSticker.question,
        option1: pollSticker.options[0]?.label ?? 'Yes',
        option2: pollSticker.options[1]?.label ?? 'No',
        option1Votes: pollSticker.options[0]?.votes ?? 0,
        option2Votes: pollSticker.options[1]?.votes ?? 0,
      }
    : null;
  // Same for the question sticker: its own object, one row in story_questions.
  const questionSticker = story.stickers?.find((item) => item.type === 'question');
  const question = questionSticker && questionSticker.type === 'question'
    ? {
        questionId: questionSticker.id,
        questionText: questionSticker.question,
        stickerColor: questionSticker.color ?? 'gradient',
      }
    : null;
  // The five new stickers also go up as their own objects, one row each.
  const find = <T extends StorySticker['type']>(type: T) =>
    story.stickers?.find((item) => item.type === type) as Extract<StorySticker, { type: T }> | undefined;
  const quizSticker = find('quiz');
  const sliderSticker = find('slider');
  const musicSticker = find('music');
  const countdownSticker = find('countdown');
  const linkSticker = find('link');
  const quiz = quizSticker
    ? {
        quizId: quizSticker.id,
        question: quizSticker.question,
        options: quizSticker.options,
        correctIndex:
          quizSticker.correctIndex ??
          Math.max(0, quizSticker.options.findIndex((option) => option.id === quizSticker.answerId)),
      }
    : null;
  const slider = sliderSticker
    ? {
        sliderId: sliderSticker.id,
        question: sliderSticker.question ?? 'How do you like this',
        emoji: sliderSticker.emoji,
      }
    : null;
  const musicCard = musicSticker
    ? {
        musicId: musicSticker.id,
        songId: musicSticker.audioId,
        title: musicSticker.title,
        artist: musicSticker.artist,
        cover: musicSticker.cover,
        audioUrl: musicSticker.audioUrl ?? '',
        lyrics: musicSticker.lyrics ?? '',
        startTime: musicSticker.startTime ?? 0,
        duration: musicSticker.duration ?? 15,
        style: musicSticker.style ?? 'lyrics',
      }
    : null;
  const countdown = countdownSticker
    ? {
        countdownId: countdownSticker.id,
        title: countdownSticker.title,
        targetDate: countdownSticker.endsAt,
        color: countdownSticker.color,
      }
    : null;
  const storyLink = linkSticker
    ? { linkId: linkSticker.id, url: linkSticker.url, text: linkSticker.label }
    : null;
  const canvasStickers = (story.stickers ?? []).filter(
    (item) =>
      item.type !== 'poll' &&
      item.type !== 'question' &&
      item.type !== 'quiz' &&
      item.type !== 'slider' &&
      item.type !== 'music' &&
      item.type !== 'countdown' &&
      item.type !== 'link'
  );
  const created = await createStoryRemote({
    media_url: mediaUrl,
    poll,
    question,
    quiz,
    slider,
    story_music: musicCard,
    countdown,
    story_link: storyLink,
    media_type: storyMediaType(story.kind),
    media_key: mediaKey,
    poster_key: posterKey,
    save_to_archive: Boolean(story.archived),
    allow_reshare: Boolean(story.allowReshare),
    duration:
      story.kind === 'video' || story.kind === 'boomerang'
        ? Math.max(1, Math.min(STORY_VIDEO_MAX_MS / 1000, Math.round((story.durationMs ?? 5000) / 1000)))
        : resolveStoryDurationMs({ kind: story.kind, music: story.music }) / 1000,
    filter_id: story.filter ?? null,
    filter_intensity: story.filterIntensity ?? 0.9,
    photo_scale: story.photoScale,
    photo_x: story.photoX,
    photo_y: story.photoY,
    background_color: story.background ?? '#000000',
    audience: storyAudience(story.audience),
    // A close story carries the handles; the Worker maps them to account ids.
    closeFriendsIds:
      story.audience === 'close_friends' ? useSettingsStore.getState().closeFriends : [],
    stickers: canvasStickers,
    text_layers: story.texts ?? [],
    drawings: story.drawings ?? [],
    caption: story.caption ?? story.text ?? null,
    music: story.music
      ? {
          trackId: story.music.id,
          title: story.music.title,
          artist: story.music.artist,
          startTime: story.music.startTime ?? 0,
          startAt: story.music.startTime ?? 0,
          duration: Math.max(
            1,
            Math.min(
              story.kind === 'photo' && story.music.fromDatabase === true ? STORY_PHOTO_DB_MUSIC_MS / 1000 : 15,
              story.music.duration ?? (isVideo ? story.durationMs / 1000 : story.music.fromDatabase === true ? 30 : 15)
            )
          ),
          fromDatabase: story.music.fromDatabase === true,
        }
      : null,
    video_volume: story.videoVolume,
    music_volume: story.musicVolume,
    music_muted: story.musicMuted === true,
  });
  if (created?.id && isVideo && mediaUrl) story.video = mediaUrl;
  return created?.id ? created : null;
}

/** Deterministic ascending order: story time first, then id. */
function sortStoriesChronologically<T extends { id: string; createdAt: string }>(stories: readonly T[]): T[] {
  return stories.slice().sort((a, b) => {
    const timeOrder = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return Number.isFinite(timeOrder) && timeOrder !== 0 ? timeOrder : String(a.id).localeCompare(String(b.id));
  });
}

function mergeStories(
  created: Story[],
  deletedIds: string[],
  includeSeeds = true
): Record<string, Story[]> {
  const merged = includeSeeds ? seedStories() : {};
  for (const story of created) {
    if (deletedIds.includes(story.id)) continue;
    merged[story.username] = [story, ...(merged[story.username] ?? [])];
  }
  const profiles = useProfileStore.getState().users;
  for (const key of Object.keys(merged)) {
    merged[key] = sortStoriesChronologically(
      merged[key]
        .filter((story) => !deletedIds.includes(story.id))
        .map((story) =>
          story.userId || !profiles?.[story.username]?.id
            ? story
            : { ...story, userId: profiles[story.username].id }
        )
    );
  }
  return merged;
}

function collectArchived(stories: Record<string, Story[]>): Story[] {
  return Object.values(stories)
    .flat()
    .filter((story) => story.archived);
}

const backgroundStoryIds = new Set<string>();

let persistenceTail: Promise<void> = Promise.resolve();

function persistSnapshot(state: StoryState): Promise<void> {
  const data: Persisted = {
    seen: state.seen,
    seenOrder: state.seenOrder,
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
      .filter((story) => !SEED_IDS.has(story.id) && !backgroundStoryIds.has(story.id)),
    deletedIds: state.deletedIds,
    serverSynced: state.serverSynced,
  };
  const snapshot = JSON.stringify(data);
  const write = persistenceTail.then(() => AsyncStorage.setItem(STORAGE_KEY, snapshot));
  persistenceTail = write.catch(() => {});
  return write;
}

function persist(state: StoryState) {
  void persistSnapshot(state).catch(() => {});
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
  seenOrder: {},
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
  pendingDeleteIds: [],
  status: 'idle',
  serverSynced: false,

  hydrate: async () => {
    if (get().status !== 'idle') return;
    let data: Partial<Persisted> = {};
    try {
      // An app update clears saved story drafts before hydration.
      await ensureLaunchCleanup();
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) data = JSON.parse(raw) as Partial<Persisted>;
    } catch {
      // A corrupt blob starts from the seeds.
    }
    const settings = { ...DEFAULT_STORY_SETTINGS, ...(data.settings ?? {}) };
    const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];
    // Older builds persisted demo story fixtures under the same storage key.
    // Keep genuine Worker-backed rows and locally-created stories for other users;
    // discard only local-only rows belonging to the known bundled demo profiles.
    const created = (Array.isArray(data.createdStories) ? data.createdStories : []).filter(
      (story) => Boolean(story.remoteId) || !LEGACY_DEMO_USERNAMES.has(story.username)
    );
    const serverSynced = Boolean(data.serverSynced);
    const stories = mergeStories(created, deletedIds, !serverSynced);
    set({
      stories,
      seen: data.seen ?? {},
      seenOrder:
        data.seenOrder && typeof data.seenOrder === 'object' && !Array.isArray(data.seenOrder)
          ? data.seenOrder
          : {},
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
      serverSynced,
      status: 'ready',
    });
    // Rewrite the persisted snapshot without the removed demo fixtures.
    persist(get());
  },

  syncFromServer: async () => {
    const owner = auth?.currentUser?.uid;
    const pending = fetchStoryFeed();
    const background = await readBackgroundContent();
    const cached = freshSection(background?.stories);
    if (background && cached?.length && owner && auth?.currentUser?.uid === owner) {
      set((state) => {
        const stories = { ...state.stories };
        for (const row of cached) {
          if (Date.parse(row.expires_at) <= Date.now() || state.deletedIds.includes(row.id) ||
            pendingStoryDeletes.has(row.id) || stories[row.username]?.some((story) => story.id === row.id)) continue;
          const item = storyFromRow({
            ...row,
            avatar_url: row.avatar_url ? cacheMediaUri(background, row.avatar_url) : null,
            media_url: row.media_url ? cacheMediaUri(background, row.media_url) : null,
            thumbnail_url: row.thumbnail_url ? cacheMediaUri(background, row.thumbnail_url) : null,
          });
          backgroundStoryIds.add(item.id);
          stories[row.username] = sortStoriesChronologically([...(stories[row.username] ?? []), item]);
        }
        return { stories };
      });
    }
    const rows = await pending;
    // A failed call keeps the device rows: they are the offline fallback.
    if (!rows || auth?.currentUser?.uid !== owner) return false;
    set((state) => {
      const seen = { ...state.seen };
      /*
       * The Worker answered, so the demo rows go. Only rows this device made
       * stay, and they are the stories the feed has not answered yet. This
       * covers an empty feed too, and it never leaves a seed row beside a
       * server row for the same account.
       */
      const returned = new Set(rows.map((row) => row.id));
      const stories: Record<string, Story[]> = {};
      for (const [username, list] of Object.entries(state.stories)) {
        const kept = list.filter((item) => {
          if (SEED_IDS.has(item.id)) return false;
          // A row from the Worker must still be in this answer. A deleted or
          // expired story would otherwise stay on the device for good.
          if (item.remoteId) return returned.has(item.remoteId);
          return true;
        });
        if (kept.length) stories[username] = kept;
      }
      for (const row of rows) {
        if (pendingStoryDeletes.has(row.id) || state.deletedIds.includes(row.id)) continue;
        const remote = storyFromRow(row);
        if (row.seen) seen[remote.id] = true;
        const list = stories[remote.username] ?? [];
        const at = list.findIndex(
          (item) => item.id === remote.id || item.remoteId === remote.id
        );
        if (at >= 0) {
          // Keep the local canvas and id; take the live counts from the row.
          stories[remote.username] = list.map((item, index) =>
            index === at
              ? backgroundStoryIds.has(item.id) ? remote
                : {
                    ...item,
                    remoteId: remote.id,
                    visibilityVerified: remote.visibilityVerified,
                    likes: remote.likes,
                    replies: remote.replies,
                    userId: remote.userId ?? item.userId,
                    avatarUrl: remote.avatarUrl ?? item.avatarUrl,
                    replyPrivacy: remote.replyPrivacy,
                    canReply: remote.canReply,
                  }
              : item
          );
        } else {
          stories[remote.username] = sortStoriesChronologically([...(stories[remote.username] ?? []), remote]);
        }
      }
      for (const username of Object.keys(stories)) {
        stories[username] = sortStoriesChronologically(stories[username]);
      }
      backgroundStoryIds.clear();
      return { stories, seen, serverSynced: true, archived: collectArchived(stories) };
    });
    persist(get());
    return true;
  },

  addStory: async (input) => {
    // The story belongs to the signed-in account, so it becomes its own ring
    // and opens at /story/:me. The fallback covers a store used before the
    // session resolves.
    const profile = useProfileStore.getState();
    const username = input.username || profile.me;
    if (!username) return { status: 'failed', message: 'Sign in to share a story.' };
    const id = `story-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const story: Story = {
      id,
      username,
      userId: profile.users?.[username]?.id,
      kind: input.kind,
      image: input.image,
      video: input.video,
      text: input.text,
      background: input.background,
      durationMs:
        input.durationMs ??
        resolveStoryDurationMs({ kind: input.kind, music: input.music }),
      createdAt: new Date().toISOString(),
      audience: input.audience ?? 'everyone',
      allowReshare: get().settings.allowSharing,
      caption: input.caption,
      stickers: input.stickers ?? [],
      likes: 0,
      replies: 0,
      viewers: input.viewers ?? [],
      expiresIn: input.expiresIn,
      photo: input.photo,
      highlightId: input.highlightId,
      archived: get().settings.saveToArchive ? true : undefined,
      texts: input.texts,
      photoScale: input.photoScale,
      photoX: input.photoX,
      photoY: input.photoY,
      drawings: input.drawings,
      filter: input.filter,
      filterIntensity: input.filterIntensity,
      effect: input.effect,
      music: input.music,
      videoVolume: input.videoVolume,
      musicVolume: input.musicVolume,
      musicMuted: input.musicMuted,
    };
    if (isApiConfigured && !(await isStoryPrivacyEnforced())) {
      return { status: 'failed', message: 'Story privacy is not available on the server yet. Try again later.' };
    }
    if (isApiConfigured && (story.photoX || story.photoY) && !(await isStoryPositionSupported())) {
      return { status: 'failed', message: 'Moving photos is not available on the server yet. Try again after updating.' };
    }
    let created: Awaited<ReturnType<typeof publishStory>> = null;
    let releaseUpload: (() => void) | undefined;
    if (isApiConfigured) {
      try {
        const mod = await import('@/lib/backgroundWork');
        releaseUpload = mod.startBackgroundWork('upload', 'Uploading story', 'Your story keeps uploading while you use other apps.');
      } catch {
        // Background keep-alive is optional.
      }
    }
    try { created = isApiConfigured ? await publishStory(story) : null; }
    catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : 'Could not share your story. Try again.' }; }
    finally { releaseUpload?.(); }
    if (isApiConfigured && !created) return { status: 'failed', message: 'Could not share your story. Check your connection and try again.' };
    if (created?.moderation) {
      return created.moderation.status === 'review'
        ? { status: 'review', id: created.id }
        : { status: 'failed', message: 'This story could not be published.' };
    }
    if (created) story.remoteId = created.id;
    try {
      set((state) => {
        const stories = {
          ...state.stories,
          [username]: [story, ...(state.stories[username] ?? []).filter((item) => !created || (item.id !== created.id && item.remoteId !== created.id))],
        };
        return { stories, archived: collectArchived(stories) };
      });
      persist(get());
    } catch (error) {
      // The Worker already has the story; a local write must not crash the screen.
      return created
        ? { status: 'published', id: created.id }
        : { status: 'failed', message: error instanceof Error ? error.message : 'Could not save your story. Try again.' };
    }
    return { status: created ? 'published' : 'local', id };
  },

  deleteStory: async (id, reason, note) => {
    const story = get().storyById(id);
    if (!story) return false;
    const viewer = useProfileStore.getState().me;
    const remoteId = story.remoteId;
    const originalIndex = (get().stories[story.username] ?? []).findIndex((item) => item.id === id);
    pendingStoryDeletes.add(id);
    if (remoteId) pendingStoryDeletes.add(remoteId);
    set((state) => {
      const stories: Record<string, Story[]> = {};
      for (const [username, list] of Object.entries(state.stories)) {
        stories[username] = list.filter((story) => story.id !== id);
      }
      return {
        stories,
        archived: collectArchived(stories),
        pendingDeleteIds: [...state.pendingDeleteIds, id, ...(remoteId ? [remoteId] : [])],
      };
    });
    let deleted = true;
    try {
      if (remoteId) deleted = await deleteStoryRemote(remoteId, reason, note);
    } catch {
      deleted = false;
    }
    pendingStoryDeletes.delete(id);
    if (remoteId) pendingStoryDeletes.delete(remoteId);
    if (!deleted) {
      set((state) => {
        const current = state.stories[story.username] ?? [];
        if (useProfileStore.getState().me !== viewer || current.some((item) => item.id === id || (remoteId && item.remoteId === remoteId))) {
          return { pendingDeleteIds: state.pendingDeleteIds.filter((item) => item !== id && item !== remoteId) };
        }
        const restored = [...current];
        restored.splice(Math.max(0, Math.min(originalIndex, restored.length)), 0, story);
        const stories = { ...state.stories, [story.username]: restored };
        return { stories, archived: collectArchived(stories), pendingDeleteIds: state.pendingDeleteIds.filter((item) => item !== id && item !== remoteId) };
      });
      persist(get());
      return false;
    }
    set((state) => ({
      deletedIds: [...new Set([...state.deletedIds, id, ...(remoteId ? [remoteId] : [])])],
      pendingDeleteIds: state.pendingDeleteIds.filter((item) => item !== id && item !== remoteId),
    }));
    persist(get());
    return true;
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
    const state = get();
    const story = state.storyById(id);
    const remoteId = story?.remoteId;
    if (!state.seen[id]) {
      const seen = { ...state.seen, [id]: true };
      let seenOrder = state.seenOrder;
      if (story) {
        const ownerStories = liveStories(state.stories[story.username] ?? []);
        const allSeen =
          ownerStories.length > 0 &&
          ownerStories.every((item) => Boolean(seen[item.id] || (item.remoteId && seen[item.remoteId])));
        if (allSeen) seenOrder = { ...seenOrder, [story.username]: Date.now() };
      }
      set({ seen, seenOrder });
      persist(get());
    }
    if (remoteId) void markStorySeen(remoteId).catch(() => {});
  },

  /** Finishing an account's story sends its ring behind every unseen ring. */
  markOwnerSeen: (username) => {
    const state = get();
    const list = liveStories(state.stories[username] ?? []);
    if (!list.length) return;
    const seen = { ...state.seen };
    const remoteIds: string[] = [];
    for (const story of list) {
      if (!seen[story.id]) seen[story.id] = true;
      if (story.remoteId && !seen[story.remoteId]) {
        seen[story.remoteId] = true;
        remoteIds.push(story.remoteId);
      }
    }
    set({ seen, seenOrder: { ...state.seenOrder, [username]: Date.now() } });
    persist(get());
    for (const remoteId of remoteIds) void markStorySeen(remoteId).catch(() => {});
  },

  toggleLike: (id, onResult) => {
    const next = !get().liked[id];
    const story = get().storyById(id);
    // Optimistic: the heart fills red before the network answers.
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
    if (story?.remoteId) {
      const rollback = () => {
        if (get().liked[id] !== next) return;
        set((state) => ({
          liked: { ...state.liked, [id]: !next },
          stories: story
            ? {
                ...state.stories,
                [story.username]: state.stories[story.username].map((item) =>
                  item.id === id ? { ...item, likes: Math.max(0, item.likes + (next ? -1 : 1)) } : item
                ),
              }
            : state.stories,
        }));
        persist(get());
      };
      void likeStoryRemote(story.remoteId, next)
        .then((result) => {
          if (!result) rollback();
          onResult?.(result ?? null);
        })
        .catch(() => {
          rollback();
          onResult?.(null);
        });
    } else {
      onResult?.(null);
    }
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
    if (story?.remoteId) void votePoll(story.remoteId, stickerId, optionId).catch(() => {});
  },

  answerQuiz: (storyId, stickerId, optionId) => {
    if (get().quizChoices[storyId]) return;
    set((state) => ({ quizChoices: { ...state.quizChoices, [storyId]: optionId } }));
    persist(get());
    const remoteId = get().storyById(storyId)?.remoteId;
    if (remoteId) void answerQuiz(remoteId, stickerId, optionId).catch(() => {});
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
    const remoteId = get().storyById(storyId)?.remoteId;
    if (remoteId) void answerQuestion(remoteId, stickerId, clean).catch(() => {});
  },

  setSlider: (storyId, _stickerId, value) => {
    set((state) => ({ sliders: { ...state.sliders, [storyId]: value } }));
    persist(get());
    const remoteId = get().storyById(storyId)?.remoteId;
    if (remoteId) void slideEmoji(remoteId, _stickerId, value).catch(() => {});
  },

  setReminder: (storyId) => {
    set((state) => ({
      reminders: [...new Set([...state.reminders, storyId])],
    }));
    persist(get());
  },

  addDraft: async (draft) => {
    const row: StoryDraft = {
      ...draft,
      ownerId: auth?.currentUser?.uid,
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      createdAt: new Date().toISOString(),
    };
    set((state) => ({ drafts: [row, ...state.drafts] }));
    try {
      await persistSnapshot(get());
    } catch (error) {
      set((state) => ({ drafts: state.drafts.filter((item) => item.id !== row.id) }));
      persist(get());
      throw error;
    }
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
    if (pendingStoryDeletes.has(story.id) || (story.remoteId && pendingStoryDeletes.has(story.remoteId)) ||
      get().deletedIds.includes(story.id) || (story.remoteId && get().deletedIds.includes(story.remoteId))) return;
    set((state) => ({
      stories: {
        ...state.stories,
        [story.username]: sortStoriesChronologically([
          story,
          ...(state.stories[story.username] ?? []).filter((item) => item.id !== story.id),
        ]),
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

  /** The viewer resolves `esogram://story/123` (an id) or a username. */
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
  const list = liveStories(state.stories[username] ?? []);
  return list.some((story) => !state.seen[story.id] && !(story.remoteId && state.seen[story.remoteId]));
}

/** Short reply that becomes a private DM: `POST /stories/:id/reply`. */
export function sendStoryReply(storyId: string, text: string, clientReplyId?: string): Promise<StoryReplyResult | null> {
  const remoteId = useStoryStore.getState().storyById(storyId)?.remoteId;
  return remoteId ? replyToStory(remoteId, text, clientReplyId) : Promise.resolve(null);
}

if (auth) {
  let owner = auth.currentUser?.uid;
  auth.onAuthStateChanged((user) => {
    if (owner === user?.uid) return;
    owner = user?.uid;
    if (!backgroundStoryIds.size) return;
    useStoryStore.setState((state) => ({
      stories: Object.fromEntries(Object.entries(state.stories).map(([name, rows]) =>
        [name, rows.filter((story) => !backgroundStoryIds.has(story.id))])),
    }));
    backgroundStoryIds.clear();
  });
}

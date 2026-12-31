/**
 * Story API calls.
 *
 * The Worker serves the feed, viewers, reactions, polls and highlights. Every
 * read call answers `null` when the request fails, so the screens keep the
 * device state and work offline.
 * Endpoints are listed in docs/api-contract.md → "Stories".
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { Story } from '@/lib/storyData';
import type { AutoCutPlan } from '@/lib/media/autoCut';

async function send(path: string, init?: RequestInit): Promise<boolean> {
  try {
    await apiRequest(path, init);
    return true;
  } catch (error) {
    // Offline and "route not live" both keep the local state.
    if (error instanceof ApiError) return false;
    return false;
  }
}

/** Old servers must not accept private story changes without enforcing them. */
export async function isStoryPrivacyEnforced(): Promise<boolean> {
  try {
    const result = await apiRequest<{ visibility_enforced?: boolean }>('/api/stories/privacy-capabilities');
    return result.visibility_enforced === true;
  } catch {
    return false;
  }
}

export async function isStoryPositionSupported(): Promise<boolean> {
  try {
    const result = await apiRequest<{ photo_position?: boolean }>('/api/stories/privacy-capabilities');
    return result.photo_position === true;
  } catch { return false; }
}

/** Update one story privacy-list member and return the server's list. */
export async function updateStoryAudienceMember(
  list: 'closeFriends' | 'hideStoryFrom', username: string, included: boolean
): Promise<string[] | null> {
  try {
    const slug = list === 'closeFriends' ? 'close-friends' : 'hidden';
    const result = await apiRequest<{ users?: unknown }>(`/api/stories/privacy/${slug}/${encodeURIComponent(username)}`, {
      method: included ? 'POST' : 'DELETE',
    });
    return Array.isArray(result.users) && result.users.every((item) => typeof item === 'string') ? result.users : null;
  } catch {
    return null;
  }
}

/** GET /api/stories — every live story, grouped by username. */
export async function fetchStories(): Promise<Record<string, Story[]> | null> {
  try {
    return await apiRequest<Record<string, Story[]>>('/api/stories');
  } catch {
    return null;
  }
}

/** One row of GET /api/stories/feed, as the Worker sends it. */
export type StoryFeedRow = {
  id: string;
  user_id: string;
  username: string;
  avatar_url: string | null;
  is_verified?: number | boolean | null;
  media_type: string;
  media_url: string | null;
  thumbnail_url: string | null;
  duration: number;
  filter_id: string | null;
  filter_intensity: number;
  photo_scale?: number | null;
  photo_x?: number | null;
  photo_y?: number | null;
  music: unknown;
  /** Levels from the editor, 0 to 1. Missing means full volume. */
  video_volume?: number | null;
  music_volume?: number | null;
  /** True when the Sound button was off: the story keeps its music label but plays no added music. */
  music_muted?: number | boolean | null;
  background_color: string;
  audience: string;
  visibility_verified?: boolean;
  stickers: unknown[];
  text_layers: unknown[];
  drawings?: unknown[];
  link_url: string | null;
  caption: string | null;
  is_highlighted: boolean;
  highlight_id: string | null;
  created_at: string;
  expires_at: string;
  seen: boolean;
  is_mine: boolean;
  can_reshare?: boolean;
  original_username?: string | null;
  reply_privacy?: string | null;
  can_reply?: boolean | null;
  reaction_count: number;
  my_reaction: string | null;
  answers_count: number;
  viewer_count: number | null;
};

/** GET /api/stories/feed — the live stories this account may see. */
export async function fetchStoryFeed(): Promise<StoryFeedRow[] | null> {
  try {
    const body = await apiRequest<{ stories?: StoryFeedRow[] }>('/api/stories/feed');
    return Array.isArray(body?.stories) ? body.stories : [];
  } catch {
    return null;
  }
}

/** GET /api/stories/:username */
export async function fetchUserStories(username: string): Promise<StoryFeedRow[] | null> {
  try {
    const rows = await apiRequest<StoryFeedRow[]>(`/api/stories/${encodeURIComponent(username)}`);
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

/** The body of POST /api/stories: the canvas, not just the file. */
export type StoryPayload = {
  media_type: 'IMAGE' | 'VIDEO' | 'TEXT' | 'BOOMERANG';
  media_key?: string;
  poster_key?: string;
  duration?: number;
  save_to_archive?: boolean;
  allow_reshare?: boolean;
  filter_id?: string | null;
  filter_intensity?: number;
  photo_scale?: number;
  photo_x?: number;
  photo_y?: number;
  music?: unknown;
  /** Levels from the editor, 0 to 1. */
  video_volume?: number;
  music_volume?: number;
  /** True when the Sound button is off: no added music plays, but the music label stays. */
  music_muted?: boolean;
  background_color?: string;
  audience?: 'EVERYONE' | 'CLOSE_FRIENDS' | 'HIDE';
  stickers?: unknown[];
  text_layers?: unknown[];
  mention_usernames?: string[];
  drawings?: unknown[];
  link_url?: string | null;
  caption?: string | null;
  /** The R2 public address, when the photo went up through `/api/upload-url`. */
  media_url?: string;
  /** Non-destructive AutoCut plan chosen in the video editor. */
  auto_cut_plan?: AutoCutPlan | null;
  /** Unified editor draft snapshot for stories. */
  editor_draft?: Record<string, unknown> | null;
  /** One question per story; the Worker also writes `story_questions`. */
  question?: {
    questionId: string;
    questionText: string;
    stickerColor?: string;
  } | null;
  /** One poll per story; the Worker also writes a row in `story_polls`. */
  poll?: {
    pollId: string;
    question: string;
    option1: string;
    option2: string;
    option1Votes?: number;
    option2Votes?: number;
    createdAt?: string;
    expiresAt?: string;
  } | null;
  /** One quiz per story; the Worker writes `story_quizzes`. */
  quiz?: {
    quizId: string;
    question: string;
    options: { id: string; label: string }[];
    correctIndex: number;
    createdAt?: string;
    expiresAt?: string;
  } | null;
  /** One emoji slider per story; the Worker writes `story_sliders`. */
  slider?: {
    sliderId: string;
    question: string;
    emoji: string;
    createdAt?: string;
    expiresAt?: string;
  } | null;
  /** One music card per story; the Worker writes `story_music`. */
  story_music?: {
    musicId: string;
    songId: string;
    title: string;
    artist: string;
    cover?: string;
    audioUrl: string;
    lyrics: string;
    startTime: number;
    startAt?: number;
    duration: number;
    style: string;
    createdAt?: string;
    expiresAt?: string;
  } | null;
  /** One countdown per story; the Worker writes `story_countdowns`. */
  countdown?: {
    countdownId: string;
    title: string;
    targetDate: string;
    color?: string;
    createdAt?: string;
    expiresAt?: string;
  } | null;
  /** One link per story; the Worker writes `story_links`. */
  story_link?: {
    linkId: string;
    url: string;
    text: string;
    createdAt?: string;
    expiresAt?: string;
  } | null;
  /** The Close Friends ids that may see a close story. */
  closeFriendsIds?: string[];
};

export async function checkStoryMentionEligibility(username: string): Promise<void> {
  await apiRequest(`/api/stories/mention-eligibility/${encodeURIComponent(username)}`, undefined, 20000, false, true);
}

export async function fetchStoryById(id: string): Promise<StoryFeedRow | null> {
  try { return await apiRequest<StoryFeedRow>(`/api/stories/id/${encodeURIComponent(id)}`, undefined, 20000, false, true); }
  catch { return null; }
}

export async function reshareStory(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/stories/${encodeURIComponent(id)}/reshare`, { method: 'POST' }, 60000, false, true);
}

export function reshareArchivedStory(id: string): Promise<{ id: string }> {
  return apiRequest(`/api/stories/${encodeURIComponent(id)}/archive-reshare`, { method: 'POST' }, 60000, false, true);
}

/** POST /api/stories — answers the stored story, or null when it failed. */
export async function createStory(
  payload: StoryPayload,
  signal?: AbortSignal
): Promise<{ id: string; poll?: { pollId: string } | null; moderation?: { status: string } } | null> {
  try {
    return await apiRequest<{ id: string; poll?: { pollId: string } | null; moderation?: { status: string } }>('/api/stories', {
      method: 'POST', signal,
      body: JSON.stringify(payload),
    }, 60000);
  } catch {
    return null;
  }
}

/** DELETE /api/stories/:id */
export function deleteStoryRemote(id: string, reason?: string, note?: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    ...(reason ? { body: JSON.stringify({ reason, ...(note ? { note } : {}) }) } : {}),
  });
}

/** POST /api/stories/:id/seen */
export function markStorySeen(id: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/seen`, { method: 'POST' });
}

/** GET /api/stories/:id/viewers */
export async function fetchViewers(id: string): Promise<string[] | null> {
  try {
    const rows = await apiRequest<{ username: string; at: string }[]>(
      `/api/stories/${encodeURIComponent(id)}/viewers`
    );
    return (rows ?? []).map((row) => row.username);
  } catch {
    return null;
  }
}

export type StoryReactionResult = {
  ok: true;
  reactionCount: number;
  threadId: string;
  aiReplying: boolean;
};

/** POST /api/stories/:id/like — the ❤️ button. It also delivers the heart as a DM. */
export async function likeStoryRemote(id: string, liked: boolean): Promise<StoryReactionResult | null> {
  try {
    const data = await apiRequest<{ ok?: boolean; reaction_count?: number; thread_id?: string | null; ai_replying?: boolean }>(
      `/api/stories/${encodeURIComponent(id)}/like`,
      { method: 'POST', body: JSON.stringify({ liked }) }
    );
    return {
      ok: true,
      reactionCount: Number(data?.reaction_count ?? 0),
      threadId: typeof data?.thread_id === 'string' ? data.thread_id : '',
      aiReplying: data?.ai_replying === true,
    };
  } catch {
    return null;
  }
}

export type StoryReplyResult = {
  ok: true;
  threadId: string;
  messageId: string;
  aiReplying: boolean;
};

/** POST /api/stories/:id/reply — a reply becomes a private DM. */
export async function replyToStory(id: string, text: string, clientReplyId?: string): Promise<StoryReplyResult | null> {
  try {
    const data = await apiRequest<{ ok?: boolean; thread_id?: string; message_id?: string; ai_replying?: boolean }>(
      `/api/stories/${encodeURIComponent(id)}/reply`,
      { method: 'POST', body: JSON.stringify({ text, ...(clientReplyId ? { client_reply_id: clientReplyId } : null) }) }
    );
    return data?.ok === true && typeof data.thread_id === 'string'
      ? {
          ok: true,
          threadId: data.thread_id,
          messageId: String(data.message_id ?? ''),
          aiReplying: data.ai_replying === true,
        }
      : null;
  } catch {
    return null;
  }
}

/** POST /api/stories/:id/poll — `{ stickerId, optionId }` */
export function votePoll(id: string, stickerId: string, optionId: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/poll/vote`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, optionId }),
  });
}

/** POST /api/stories/:id/quiz — `{ stickerId, optionId }` */
export function answerQuiz(id: string, stickerId: string, optionId: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/quiz`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, optionId }),
  });
}

/** POST /api/stories/:id/question — a typed answer to a question sticker. */
export function answerQuestion(id: string, stickerId: string, text: string): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/question`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, text }),
  });
}

/** POST /api/stories/:id/slider — `{ stickerId, value }` */
export function slideEmoji(id: string, stickerId: string, value: number): Promise<boolean> {
  return send(`/api/stories/${encodeURIComponent(id)}/slider`, {
    method: 'POST',
    body: JSON.stringify({ stickerId, value }),
  });
}

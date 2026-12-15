/**
 * Story poll calls for the Cloudflare Worker.
 *
 *   POST /api/upload-url                     one short-lived R2 upload slot
 *   PUT  /api/upload/:ticket                  the photo bytes, straight to R2
 *   POST /api/stories                         the story row and its poll
 *   GET  /api/stories/:storyId                one story with poll totals
 *   POST /api/stories/:storyId/poll/vote      Yes or No, one time only
 *   GET  /api/stories/:storyId/poll/voters    the poster's list of voters
 *
 * Every call uses `apiRequest`, so the session token, the mock switch and the
 * error shape stay in one place (`lib/api.ts`). A failed read answers `null`;
 * the screens keep what the device already knows.
 */
import { ApiError, apiRequest } from '@/lib/api';
import { API_BASE_URL } from '@/lib/config';

/** The poll the editor creates and the viewer draws. */
export type StoryPoll = {
  pollId: string;
  question: string;
  option1: string;
  option2: string;
  option1Votes: number;
  option2Votes: number;
  createdAt: string;
  expiresAt: string;
};

/** One row of the poster's voter list. */
export type PollVoter = {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  option: 'Yes' | 'No';
};

export type UploadSlot = {
  uploadUrl: string;
  publicUrl: string;
  key: string;
  expiresAt: string;
};

/** `POST /api/upload-url` — the signed URL, or null when the Worker rejects it. */
export async function getUploadUrl(fileName = 'story.jpg', contentType = 'image/jpeg'): Promise<UploadSlot | null> {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? 'jpg';
  try {
    return await apiRequest<UploadSlot>('/api/upload-url', {
      method: 'POST',
      body: JSON.stringify({ extension, contentType }),
    });
  } catch {
    return null;
  }
}

/** Sends the bytes to the signed URL. True when R2 accepted the file. */
export async function uploadToSignedUrl(
  slot: UploadSlot,
  bytes: Blob,
  contentType = 'image/jpeg'
): Promise<boolean> {
  try {
    const response = await fetch(slot.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: bytes,
    });
    return response.ok;
  } catch {
    return false;
  }
}

export type CreateStoryInput = {
  storyId: string;
  posterId: string;
  posterUsername: string;
  mediaUrl: string;
  poll: StoryPoll | null;
  expiresAt?: string;
  /** The question sticker, when the story carries one. */
  question?: StoryQuestion | null;
  /** A reply story: the answer goes on the question sticker. */
  answer?: { answerId: string; text: string } | null;
  quiz?: StoryQuiz | null;
  slider?: StorySlider | null;
  music?: StoryMusic | null;
  countdown?: StoryCountdown | null;
  link?: StoryLink | null;
  /** `closeFriends` keeps the story out of the public tray. */
  audience?: 'everyone' | 'closeFriends';
  closeFriendsIds?: string[];
};

/** `POST /api/stories` — the story row, its poll row and its sticker. */
export async function createStory(
  input: CreateStoryInput
): Promise<{ storyId: string; pollId: string | null } | null> {
  try {
    const body = await apiRequest<{ id?: string; poll?: { pollId: string } | null }>('/api/stories', {
      method: 'POST',
      body: JSON.stringify({
        storyId: input.storyId,
        posterId: input.posterId,
        posterUsername: input.posterUsername,
        mediaUrl: input.mediaUrl,
        media_type: input.question && !input.mediaUrl && input.answer ? 'TEXT' : 'IMAGE',
        caption: input.answer?.text ?? null,
        background_color: '#111111',
        question: input.question ?? null,
        answer: input.answer ?? null,
        quiz: input.quiz ?? null,
        slider: input.slider ?? null,
        music: input.music ?? null,
        countdown: input.countdown ?? null,
        link: input.link ?? null,
        audience: input.audience === 'closeFriends' ? 'closeFriends' : 'everyone',
        closeFriendsIds: input.closeFriendsIds ?? [],
        poll: input.poll
          ? {
              pollId: input.poll.pollId,
              question: input.poll.question,
              option1: input.poll.option1,
              option2: input.poll.option2,
              option1Votes: input.poll.option1Votes,
              option2Votes: input.poll.option2Votes,
              createdAt: input.poll.createdAt,
              expiresAt: input.poll.expiresAt,
            }
          : null,
      }),
    }, 60000);
    if (!body?.id) return null;
    return { storyId: body.id, pollId: body.poll?.pollId ?? null };
  } catch {
    return null;
  }
}

export type StoryWithPoll = {
  story: Record<string, unknown>;
  poll: StoryPoll | null;
  /** The viewer's answer, 0 for the first option, 1 for the second. */
  myOption: number | null;
  /** Vote totals in option order. */
  votes: [number, number];
};

/** `GET /api/stories/:storyId` */
export async function getStory(storyId: string): Promise<StoryWithPoll | null> {
  try {
    const body = await apiRequest<{
      story?: Record<string, unknown>;
      poll?: { pollId: string; question: string; option1: string; option2: string; createdAt: string; expiresAt: string } | null;
    }>(`/api/stories/${encodeURIComponent(storyId)}`);
    if (!body?.story) return null;
    const totals = Array.isArray(body.story.poll_votes)
      ? (body.story.poll_votes as { option: number; total: number }[])
      : [];
    const votes: [number, number] = [0, 0];
    for (const row of totals) {
      if (row.option === 0) votes[0] = Number(row.total) || 0;
      if (row.option === 1) votes[1] = Number(row.total) || 0;
    }
    const raw = body.story.my_poll_option;
    return {
      story: body.story,
      poll: body.poll
        ? {
            ...body.poll,
            option1Votes: votes[0],
            option2Votes: votes[1],
          }
        : null,
      myOption: typeof raw === 'number' ? raw : null,
      votes,
    };
  } catch {
    return null;
  }
}

export type VoteResult =
  | { ok: true; result: 'counted'; votes: [number, number] }
  | { ok: false; result: 'already_voted' | 'failed'; votes: [number, number] };

/** `POST /api/stories/:storyId/poll/vote` — one vote per account. */
export async function votePoll(storyId: string, option: 'Yes' | 'No'): Promise<VoteResult> {
  try {
    const body = await apiRequest<{ votes?: { option: number; total: number }[] }>(
      `/api/stories/${encodeURIComponent(storyId)}/poll/vote`,
      { method: 'POST', body: JSON.stringify({ option }) }
    );
    const votes: [number, number] = [0, 0];
    for (const row of body?.votes ?? []) {
      if (row.option === 0) votes[0] = Number(row.total) || 0;
      if (row.option === 1) votes[1] = Number(row.total) || 0;
    }
    return { ok: true, result: 'counted', votes };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { ok: false, result: 'already_voted', votes: [0, 0] };
    return { ok: false, result: 'failed', votes: [0, 0] };
  }
}

/** `GET /api/stories/:storyId/poll/voters` — poster only. */
export async function getPollVoters(storyId: string): Promise<PollVoter[] | null> {
  try {
    const body = await apiRequest<{
      voters?: { username: string; display_name?: string; avatar_url?: string | null; option?: string }[];
    }>(`/api/stories/${encodeURIComponent(storyId)}/poll/voters`);
    return (body?.voters ?? []).map((row) => ({
      username: row.username,
      displayName: row.display_name ?? row.username,
      avatarUrl: row.avatar_url ?? null,
      option: row.option === 'No' ? 'No' : 'Yes',
    }));
  } catch {
    return null;
  }
}

/** The public R2 address of a story photo, from its key. */
export function publicMediaUrl(key: string): string {
  return `${API_BASE_URL}/media/${key.replace(/^\/+/, '')}`;
}

/** The question sticker: one row in `story_questions`. */
export type StoryQuestion = {
  questionId: string;
  questionText: string;
  stickerColor: string;
  createdAt: string;
  expiresAt: string;
};

/** One answer, with the poster's reply when there is one. */
export type QuestionAnswer = {
  answerId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  answerText: string;
  createdAt: string;
  replyText: string | null;
  repliedAt: string | null;
};

/** `POST /api/stories/:storyId/question/answer` — a viewer types an answer. */
export async function answerQuestion(storyId: string, answerText: string): Promise<boolean> {
  try {
    await apiRequest(`/api/stories/${encodeURIComponent(storyId)}/question/answer`, {
      method: 'POST',
      body: JSON.stringify({ answerText }),
    });
    return true;
  } catch {
    return false;
  }
}

/** `GET /api/stories/:storyId/question/answers` — the poster's list. */
export async function getQuestionAnswers(storyId: string): Promise<QuestionAnswer[] | null> {
  try {
    const body = await apiRequest<{
      answers?: {
        answerId?: string;
        id?: string;
        username: string;
        display_name?: string;
        avatar_url?: string | null;
        answer_text?: string;
        text?: string;
        created_at?: string;
        reply_text?: string | null;
        reply_at?: string | null;
      }[];
    }>(`/api/stories/${encodeURIComponent(storyId)}/question/answers`);
    return (body?.answers ?? []).map((row) => ({
      answerId: String(row.answerId ?? row.id ?? ''),
      username: row.username,
      displayName: row.display_name ?? row.username,
      avatarUrl: row.avatar_url ?? null,
      answerText: String(row.answer_text ?? row.text ?? ''),
      createdAt: row.created_at ?? new Date().toISOString(),
      replyText: row.reply_text ?? null,
      repliedAt: row.reply_at ?? null,
    }));
  } catch {
    return null;
  }
}

/**
 * `POST /api/stories/:storyId/question/answers/:answerId/reply` keeps the
 * reply on the answer, then `POST /api/stories` shares it as a new story with
 * the answer on the question sticker.
 */
export async function replyToAnswer(
  storyId: string,
  answerId: string,
  text: string,
  question?: { questionText: string; stickerColor?: string } | null
): Promise<boolean> {
  try {
    await apiRequest(
      `/api/stories/${encodeURIComponent(storyId)}/question/answers/${encodeURIComponent(answerId)}/reply`,
      { method: 'POST', body: JSON.stringify({ text }) }
    );
  } catch {
    return false;
  }
  // The reply also becomes a story: text on a colour, with the answer sticker.
  if (question) {
    await createStory({
      storyId: `reply-${Date.now()}`,
      posterId: '',
      posterUsername: '',
      mediaUrl: '',
      poll: null,
      question: {
        questionId: `reply-question-${Date.now()}`,
        questionText: question.questionText,
        stickerColor: question.stickerColor ?? 'gradient',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      },
      answer: { answerId, text },
    }).catch(() => null);
  }
  return true;
}

/* ------------------------------------------------------------------------- *
 * Quiz: `story_quizzes` and `quiz_votes`
 * ------------------------------------------------------------------------- */

/** The quiz sticker the editor creates and the viewer answers. */
export type StoryQuiz = {
  quizId: string;
  question: string;
  options: { id: string; label: string }[];
  correctIndex: number;
  createdAt: string;
  expiresAt: string;
};

export type QuizResults = {
  /** One count per option. */
  votes: number[];
  total: number;
  /** The viewer's answer, or null before they vote. */
  myVote: number | null;
  correctIndex: number;
};

/** `POST /api/stories/:storyId/quiz/vote` — one answer per account. */
export async function voteQuiz(storyId: string, optionIndex: number): Promise<QuizResults | null> {
  try {
    const body = await apiRequest<{
      votes?: { option: number; total: number }[];
      myVote?: number | null;
      correctIndex?: number;
      total?: number;
    }>(`/api/stories/${encodeURIComponent(storyId)}/quiz/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionIndex }),
    });
    return readQuizResults(body, optionIndex);
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const current = await getQuizResults(storyId);
      return current;
    }
    return null;
  }
}

function readQuizResults(
  body: { votes?: { option: number; total: number }[]; myVote?: number | null; correctIndex?: number; total?: number } | null,
  fallbackVote: number | null = null
): QuizResults {
  const votes = [0, 0, 0, 0];
  for (const row of body?.votes ?? []) {
    const at = Number(row.option);
    if (Number.isInteger(at) && at >= 0 && at < votes.length) votes[at] = Number(row.total) || 0;
  }
  const total = typeof body?.total === 'number' ? body.total : votes.reduce((sum, value) => sum + value, 0);
  const rawVote = body?.myVote;
  return {
    votes,
    total,
    myVote: typeof rawVote === 'number' ? rawVote : fallbackVote,
    correctIndex: typeof body?.correctIndex === 'number' ? body.correctIndex : 0,
  };
}

/** `GET /api/stories/:storyId/quiz/results` */
export async function getQuizResults(storyId: string): Promise<QuizResults | null> {
  try {
    const body = await apiRequest<{
      votes?: { option: number; total: number }[];
      myVote?: number | null;
      correctIndex?: number;
      total?: number;
    }>(`/api/stories/${encodeURIComponent(storyId)}/quiz/results`);
    return readQuizResults(body);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------------- *
 * Emoji slider: `story_sliders` and `slider_votes`
 * ------------------------------------------------------------------------- */

export type StorySlider = {
  sliderId: string;
  question: string;
  emoji: string;
  createdAt: string;
  expiresAt: string;
};

export type SliderVoter = { username: string; displayName: string; avatarUrl: string | null; value: number };

export type SliderResults = {
  average: number;
  votes: number;
  /** The viewer's own value, or null before they vote. */
  myValue: number | null;
  voters: SliderVoter[];
};

/** `POST /api/stories/:storyId/slider/vote` — one value per account. */
export async function voteSlider(storyId: string, value: number): Promise<SliderResults | null> {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  try {
    await apiRequest(`/api/stories/${encodeURIComponent(storyId)}/slider/vote`, {
      method: 'POST',
      body: JSON.stringify({ value: safe }),
    });
  } catch {
    // A second vote is a conflict; the results below still answer.
  }
  return getSliderResults(storyId);
}

/** `GET /api/stories/:storyId/slider/results` — average, count and voters. */
export async function getSliderResults(storyId: string): Promise<SliderResults | null> {
  try {
    const body = await apiRequest<{
      average?: number;
      votes?: number;
      myValue?: number | null;
      voters?: { username: string; display_name?: string; avatar_url?: string | null; value?: number }[];
    }>(`/api/stories/${encodeURIComponent(storyId)}/slider/results`);
    return {
      average: Math.round(Number(body?.average) || 0),
      votes: Number(body?.votes) || 0,
      myValue: typeof body?.myValue === 'number' ? body.myValue : null,
      voters: (body?.voters ?? []).map((row) => ({
        username: row.username,
        displayName: row.display_name ?? row.username,
        avatarUrl: row.avatar_url ?? null,
        value: Math.round(Number(row.value) || 0),
      })),
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------------- *
 * Music: `story_music`
 * ------------------------------------------------------------------------- */

export type StoryMusic = {
  musicId: string;
  songId: string;
  title: string;
  artist: string;
  cover?: string;
  audioUrl: string;
  lyrics: string;
  /** Seconds into the song where the clip starts. */
  startTime: number;
  /** Clip length, capped by the story duration. */
  duration: number;
  /** Seconds from the start of the story video where this clip begins. */
  timelineStart: number;
  style: 'lyrics' | 'cover' | 'minimal';
  createdAt: string;
  expiresAt: string;
};

export type SongHit = {
  songId: string;
  title: string;
  artist: string;
  cover: string;
  duration: string;
  audioUrl: string;
  lyrics: string;
};

/** `GET /api/music/search?q=` — the Worker's song list, filtered. */
export async function searchSongs(query: string): Promise<SongHit[]> {
  try {
    const body = await apiRequest<{
      songs?: {
        songId?: string;
        id?: string;
        title: string;
        artist: string;
        cover?: string;
        cover_url?: string;
        duration?: string;
        audioUrl?: string;
        audio_url?: string;
        lyrics?: string;
      }[];
    }>(`/api/music/search?q=${encodeURIComponent(query)}`);
    return (body?.songs ?? []).map((row) => ({
      songId: String(row.songId ?? row.id ?? ''),
      title: row.title,
      artist: row.artist,
      cover: row.cover ?? row.cover_url ?? '',
      duration: row.duration ?? '',
      audioUrl: row.audioUrl ?? row.audio_url ?? '',
      lyrics: row.lyrics ?? '',
    }));
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------------- *
 * Countdown: `story_countdowns` and `countdown_reminders`
 * ------------------------------------------------------------------------- */

export type StoryCountdown = {
  countdownId: string;
  title: string;
  targetDate: string;
  color: string;
  createdAt: string;
  expiresAt: string;
};

/** `POST /api/stories/:storyId/countdown/remind` — bell on, or `DELETE` for off. */
export async function setCountdownReminder(storyId: string, on = true): Promise<boolean> {
  try {
    await apiRequest(`/api/stories/${encodeURIComponent(storyId)}/countdown/remind`, {
      method: on ? 'POST' : 'DELETE',
      body: JSON.stringify({ on }),
    });
    return on;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------------- *
 * Link: `story_links` and `link_clicks`
 * ------------------------------------------------------------------------- */

export type StoryLink = {
  linkId: string;
  url: string;
  text: string;
  createdAt: string;
  expiresAt: string;
};

export type LinkClicker = {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  clickedAt: string;
};

/** `POST /api/stories/:storyId/link/click` — records one tap. */
export async function trackLinkClick(storyId: string): Promise<number | null> {
  try {
    const body = await apiRequest<{ clicks?: number }>(`/api/stories/${encodeURIComponent(storyId)}/link/click`, {
      method: 'POST',
    });
    return typeof body?.clicks === 'number' ? body.clicks : 0;
  } catch {
    return null;
  }
}

/** `GET /api/stories/:storyId/link/clicks` — poster only. */
export async function getLinkClicks(storyId: string): Promise<LinkClicker[] | null> {
  try {
    const body = await apiRequest<{
      clicks?: { username: string; display_name?: string; avatar_url?: string | null; clicked_at?: string }[];
    }>(`/api/stories/${encodeURIComponent(storyId)}/link/clicks`);
    return (body?.clicks ?? []).map((row) => ({
      username: row.username,
      displayName: row.display_name ?? row.username,
      avatarUrl: row.avatar_url ?? null,
      clickedAt: row.clicked_at ?? new Date().toISOString(),
    }));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------------- *
 * Close Friends: `close_friends`
 * ------------------------------------------------------------------------- */

/** `POST /api/users/:userId/close-friends` with `{ friendId, action }`. */
export async function updateCloseFriends(friendId: string, action: 'add' | 'remove'): Promise<boolean> {
  try {
    await apiRequest('/api/users/me/close-friends', {
      method: 'POST',
      body: JSON.stringify({ friendId, action }),
    });
    return true;
  } catch {
    return false;
  }
}

/** `GET /api/users/search?query=` — friends for the Close Friends list. */
export async function searchFriends(query: string): Promise<
  { username: string; displayName: string; avatarUrl: string | null; lastSeen: string }[]
> {
  try {
    const body = await apiRequest<{
      users?: { username: string; display_name?: string; avatar_url?: string | null; last_seen?: string }[];
    }>(`/api/users/search?query=${encodeURIComponent(query)}`);
    return (body?.users ?? []).map((row) => ({
      username: row.username,
      displayName: row.display_name ?? row.username,
      avatarUrl: row.avatar_url ?? null,
      lastSeen: row.last_seen ?? 'Recently',
    }));
  } catch {
    return [];
  }
}

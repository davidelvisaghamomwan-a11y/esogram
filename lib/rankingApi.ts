/**
 * Private ranking signals and interest management.
 * Signals only change ranking order. They never change likes, follows or
 * who can see a post.
 */
import { apiRequest } from './api';

export type RankingSignal =
  | 'impression'
  | 'watch'
  | 'skip'
  | 'photo_dwell'
  | 'carousel_swipe'
  | 'like'
  | 'comment'
  | 'save'
  | 'share'
  | 'copy_link'
  | 'profile_tap'
  | 'audio_tap'
  | 'follow'
  | 'search'
  | 'interested'
  | 'not_interested'
  | 'hide';

export type RankingSignalInput = {
  postId?: string;
  creatorId?: string;
  signal: RankingSignal;
  value?: number;
  seconds?: number;
  percent?: number;
  rewatched?: boolean;
  loops?: number;
  query?: string;
};

export type RankingInterest = {
  topic: string;
  score: number;
};

export type RankingInterests = {
  topics: RankingInterest[];
  blockedTopics: string[];
  resetAt: string | null;
};

const markedSeen = new Set<string>();

/** Best effort: record that this account saw a post, so Home moves it down. */
export function markPostSeen(postId: string): void {
  if (!postId || markedSeen.has(postId)) return;
  markedSeen.add(postId);
  void apiRequest(`/api/posts/${encodeURIComponent(postId)}/seen`, {
    method: 'POST',
    body: '{}',
  }, 8000, false, true).catch(() => {
    // A failed write can try again the next time the post appears.
    markedSeen.delete(postId);
  });
}

/** Best effort: a failed signal must never block a like, play or scroll. */
export function sendRankingSignal(input: RankingSignalInput): void {
  if (!input.signal) return;
  if (input.signal !== 'search' && !input.postId) return;
  void apiRequest('/api/ranking/signal', {
    method: 'POST',
    body: JSON.stringify(input),
  }, 8000, false, true).catch(() => {});
}

export async function fetchRankingInterests(): Promise<RankingInterests> {
  const raw = await apiRequest<RankingInterests & { topics?: unknown; blockedTopics?: unknown }>(
    '/api/ranking/interests'
  );
  const topics = Array.isArray(raw.topics)
    ? raw.topics
        .map((item) => (typeof item === 'string'
          ? { topic: item, score: 1 }
          : { topic: String((item as RankingInterest)?.topic ?? ''), score: Number((item as RankingInterest)?.score ?? 0) }))
        .filter((item) => item.topic)
    : [];
  const blockedTopics = Array.isArray(raw.blockedTopics) ? raw.blockedTopics.map(String) : [];
  return { topics, blockedTopics, resetAt: raw.resetAt ?? null };
}

export async function resetRankingInterests(): Promise<void> {
  await apiRequest('/api/ranking/reset', { method: 'POST', body: '{}' });
}

export async function removeRankingInterest(topic: string): Promise<void> {
  await apiRequest(`/api/ranking/interests/${encodeURIComponent(topic)}`, { method: 'DELETE' });
}

export type OnboardingCreator = {
  id: string;
  username: string;
  name?: string;
  avatarUrl?: string;
  isVerified?: boolean;
  reasonOverride?: string;
  reason?: string;
};

export type OnboardingState = {
  categories: string[];
  selected: string[];
  locale: { country: string; city: string; language: string };
  profile: {
    interests: string[];
    country: string;
    city: string;
    language: string;
    skipped: boolean;
    learned: boolean;
    coldStart: boolean;
    signalCount: number;
  } | null;
  creators: OnboardingCreator[];
};

export async function fetchOnboarding(interests?: string[]): Promise<OnboardingState> {
  const query = interests && interests.length
    ? `?interests=${encodeURIComponent(interests.join(','))}`
    : '';
  const raw = await apiRequest<Partial<OnboardingState>>(`/api/ranking/onboarding${query}`);
  return {
    categories: Array.isArray(raw.categories) ? raw.categories.map(String) : [],
    selected: Array.isArray(raw.selected) ? raw.selected.map(String) : [],
    locale: raw.locale ?? { country: '', city: '', language: '' },
    profile: raw.profile ?? null,
    creators: Array.isArray(raw.creators) ? raw.creators : [],
  };
}

export async function saveOnboardingPreferences(input: {
  interests?: string[];
  skipped?: boolean;
  country?: string;
  city?: string;
  language?: string;
}): Promise<{ ok: boolean; skipped: boolean; interests: string[] }> {
  return apiRequest('/api/ranking/onboarding', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateRankingLocale(input: { language?: string; country?: string; city?: string }): Promise<void> {
  await apiRequest('/api/ranking/locale', { method: 'POST', body: JSON.stringify(input) }).catch(() => {});
}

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
  | 'profile_tap'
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

/** Best effort: a failed signal must never block a like, play or scroll. */
export function sendRankingSignal(input: RankingSignalInput): void {
  if (!input.signal) return;
  if (input.signal !== 'search' && !input.postId) return;
  void apiRequest('/api/ranking/signal', {
    method: 'POST',
    body: JSON.stringify(input),
  }).catch(() => {});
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

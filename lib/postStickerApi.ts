/** Poll voting for Poll stickers on posted posts, reels and carousels. */
import { apiRequest, isApiConfigured } from './api';

export type PostPollResult = {
  votes: { option: number; total: number }[];
  my_option: number | null;
};

/** GET /api/posts/:id/polls/:stickerId — current tallies and this viewer's vote. */
export async function fetchPostPoll(postId: string, stickerId: string): Promise<PostPollResult | null> {
  if (!isApiConfigured) return null;
  try {
    return await apiRequest<PostPollResult>(
      `/api/posts/${encodeURIComponent(postId)}/polls/${encodeURIComponent(stickerId)}`,
      undefined,
      10000,
      false,
      true
    );
  } catch {
    return null;
  }
}

/** POST /api/posts/:id/polls/:stickerId — one vote per account, a second vote replaces it. */
export async function votePostPoll(postId: string, stickerId: string, optionIndex: number): Promise<PostPollResult | null> {
  if (!isApiConfigured) return null;
  try {
    return await apiRequest<PostPollResult>(
      `/api/posts/${encodeURIComponent(postId)}/polls/${encodeURIComponent(stickerId)}`,
      { method: 'POST', body: JSON.stringify({ option_index: optionIndex }) },
      10000,
      false,
      true
    );
  } catch {
    return null;
  }
}

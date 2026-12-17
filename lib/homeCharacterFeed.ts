import type { AiCharacter, AiCharacterEntry } from '@/lib/aiCharactersApi';
import type { FeedPost } from '@/lib/feed';

type HomeItem =
  | { id: string; type: 'post'; post: FeedPost }
  | { id: string; type: 'ai'; post: AiCharacterEntry; author?: AiCharacter };

const time = (value: string) => {
  const result = Date.parse(value);
  return Number.isFinite(result) ? result : Number.NEGATIVE_INFINITY;
};

/** Insert character posts by age while preserving the server's order for other posts. */
export function mergeHomeCharacterPosts(
  posts: FeedPost[],
  characters: AiCharacterEntry[],
  authors: Record<string, AiCharacter>,
  loadedPostIds: Set<string>
): HomeItem[] {
  const people: HomeItem[] = [];
  const ai: HomeItem[] = [];
  for (const post of posts) {
    const item: HomeItem = { id: post.id, type: 'post', post };
    (post.author.isAi || authors[post.author.id] ? ai : people).push(item);
  }
  const seen = new Set(loadedPostIds);
  for (const post of characters) {
    if (seen.has(post.id)) continue;
    seen.add(post.id);
    ai.push({ id: `ai-${post.id}`, type: 'ai', post, author: authors[post.character_id] });
  }
  const dateOf = (item: HomeItem) => time(item.type === 'ai' ? item.post.created_at : item.post.createdAt);
  ai.sort((a, b) => dateOf(b) - dateOf(a) || b.post.id.localeCompare(a.post.id));
  const result: HomeItem[] = [];
  let index = 0;
  for (const person of people) {
    while (index < ai.length && dateOf(ai[index]) > dateOf(person)) result.push(ai[index++]);
    result.push(person);
  }
  return result.concat(ai.slice(index));
}

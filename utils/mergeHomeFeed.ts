export type FeedSource = 'followingUser' | 'followedHashtag';
type Item = { id: string; createdAt: string };

/** Preserve newest-first order within each source and insert one hashtag after two followed posts. */
export function mergeHomeFeed<T extends Item>(following: T[], hashtags: T[]): (T & { source: FeedSource })[] {
  const users = [...new Map(following.map((post) => [post.id, post])).values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tags = [...hashtags].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const seen = new Set(users.map((post) => post.id));
  const uniqueTags = tags.filter((post) => !seen.has(post.id) && (seen.add(post.id), true));
  const result: (T & { source: FeedSource })[] = [];
  let a = 0, b = 0, position = 0;
  while (a < users.length || b < uniqueTags.length) {
    if ((position % 3 === 2 && b < uniqueTags.length) || a >= users.length) result.push({ ...uniqueTags[b++], source: 'followedHashtag' });
    else result.push({ ...users[a++], source: 'followingUser' });
    position += 1;
  }
  return result;
}

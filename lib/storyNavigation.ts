import type { Story } from './storyData';

/** Live stories play in the order they were posted. */
export function liveStories(stories: readonly Story[], now = Date.now()): Story[] {
  return stories
    .filter((story) => {
      const created = Date.parse(story.createdAt);
      return Number.isFinite(created) && now - created < 86_400_000;
    })
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** Open the first unseen story, or the first story when all have been seen. */
export function firstUnseenStory(stories: readonly Story[], seen: Record<string, boolean>): number {
  const index = stories.findIndex((story) => !seen[story.id] && !(story.remoteId && seen[story.remoteId]));
  return index < 0 ? 0 : index;
}

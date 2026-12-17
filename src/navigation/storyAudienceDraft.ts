/**
 * Shared draft for the new Who Can See Your Story page (/story/audience).
 *
 * storyAudience = { type: 'close_friends', closeFriends: ['user1','user2'],
 *                   hiddenFrom: ['userX'] }
 *
 * The audience page writes it on Done. The Your Story page reads `type` when
 * it posts: 'everyone' goes to all followers (and public when the account is
 * public); 'close_friends' goes only to the Close Friends list.
 */
export type StoryAudienceType = 'everyone' | 'close_friends';

export type StoryAudienceData = {
  type: StoryAudienceType;
  closeFriends: string[];
  hiddenFrom: string[];
  /** Page the poster came from, e.g. 'StoryAudienceEveryone' or 'Settings'. */
  cameFrom?: string;
  /** Page to open after Done, e.g. 'StoryViewer' or 'Settings'. */
  nextPage?: string;
};

let draft: StoryAudienceData | null = null;

export function setStoryAudienceDraft(next: StoryAudienceData): void {
  draft = {
    type: next.type === 'close_friends' ? 'close_friends' : 'everyone',
    closeFriends: [...new Set(next.closeFriends)],
    hiddenFrom: [...new Set(next.hiddenFrom)],
    ...(next.cameFrom ? { cameFrom: next.cameFrom } : {}),
    ...(next.nextPage ? { nextPage: next.nextPage } : {}),
  };
}

export function peekStoryAudienceDraft(): StoryAudienceData | null {
  return draft;
}

export function clearStoryAudienceDraft(): void {
  draft = null;
}

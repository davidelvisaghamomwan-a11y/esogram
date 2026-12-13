/**
 * Empty compatibility shape for screens migrated to live profile endpoints.
 * This module intentionally contains no bundled people, posts, reels or follows.
 */
export type MockUser = {
  id: string; username: string; name: string; avatarUrl: string; bio: string;
  link: string | null; postsCount: number; followers: number; following: number;
};
export type MockHighlight = { id: string; title: string; imageUrl: string; stories: { id: string; imageUrl: string }[] };
export type MockPost = { id: string; imageUrl: string; likes: number; comments: number };
export type MockReel = { id: string; imageUrl: string; views: number };
export type MockPerson = { id: string; username: string; name: string; avatarUrl: string; isFollowing: boolean };

export const mockProfile = {
  user: { id: '', username: '', name: '', avatarUrl: '', bio: '', link: null, postsCount: 0, followers: 0, following: 0 } as MockUser,
  highlights: [] as MockHighlight[],
  posts: [] as MockPost[],
  reels: [] as MockReel[],
  followers: [] as MockPerson[],
  following: [] as MockPerson[],
};
export default mockProfile;

/**
 * Legacy profile fixture export. Demo profile content is disabled; real
 * profiles are loaded from the authenticated Worker API.
 */
export type MockUser = {
  id: string; username: string; name: string; avatarUrl: string; bio: string;
  link: string | null; postsCount: number; followers: number; following: number;
};
export type MockHighlight = { id: string; title: string; imageUrl: string; stories: { id: string; imageUrl: string }[] };
export type MockPost = { id: string; imageUrl: string; likes: number; comments: number };
export type MockReel = { id: string; imageUrl: string; views: number };
export type MockPerson = { id: string; username: string; name: string; avatarUrl: string; isFollowing: boolean };
export const mockProfile = null;
export default mockProfile;

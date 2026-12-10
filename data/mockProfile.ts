/**
 * The profile-shaped mock object used by the profile system.
 *
 * The single demo data set lives in `lib/profileData.ts`; this file only maps it
 * into the smaller shape that the profile UI talks about
 * (`user`, `highlights`, `posts`, `reels`, `followers`, `following`). Nothing is
 * duplicated, so a change in the demo data shows here too.
 */
import {
  DEMO_FOLLOWING,
  DEMO_HIGHLIGHTS,
  DEMO_ME,
  DEMO_POSTS,
  DEMO_REELS,
  DEMO_USERS,
} from '@/lib/profileData';

export type MockUser = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  bio: string;
  link: string | null;
  postsCount: number;
  followers: number;
  following: number;
};

export type MockHighlight = {
  id: string;
  title: string;
  imageUrl: string;
  stories: { id: string; imageUrl: string }[];
};

export type MockPost = { id: string; imageUrl: string; likes: number; comments: number };
export type MockReel = { id: string; imageUrl: string; views: number };
export type MockPerson = { id: string; username: string; name: string; avatarUrl: string; isFollowing: boolean };

function followersOf(username: string): string[] {
  return Object.keys(DEMO_FOLLOWING).filter((handle) => DEMO_FOLLOWING[handle].includes(username));
}

export const mockProfile = (() => {
  const account = DEMO_USERS[DEMO_ME];
  const posts = DEMO_POSTS.filter((post) => post.username === DEMO_ME);
  const reels = DEMO_REELS.filter((reel) => reel.username === DEMO_ME);
  const followerNames = followersOf(DEMO_ME);
  const followingNames = DEMO_FOLLOWING[DEMO_ME] ?? [];

  const user: MockUser = {
    id: account.id,
    username: account.username,
    name: account.displayName,
    avatarUrl: account.avatar,
    bio: account.bio,
    link: account.links.find((link) => link.visible)?.url ?? null,
    postsCount: posts.length,
    followers: followerNames.length,
    following: followingNames.length,
  };

  const highlights: MockHighlight[] = DEMO_HIGHLIGHTS.filter(
    (highlight) => highlight.ownerUsername === DEMO_ME
  ).map((highlight) => ({
    id: highlight.id,
    title: highlight.title,
    imageUrl: highlight.stories[0]?.image ?? account.avatar,
    stories: highlight.stories.map((story) => ({ id: story.id, imageUrl: story.image })),
  }));

  const mockPosts: MockPost[] = posts.map((post) => ({
    id: post.id,
    imageUrl: post.image,
    likes: post.likes,
    comments: 0,
  }));

  const mockReels: MockReel[] = reels.map((reel) => ({
    id: reel.id,
    imageUrl: reel.image,
    views: reel.views,
  }));

  const people = (handles: string[]): MockPerson[] =>
    handles
      .map((handle) => DEMO_USERS[handle])
      .filter(Boolean)
      .map((person) => ({
        id: person.id,
        username: person.username,
        name: person.displayName,
        avatarUrl: person.avatar,
        isFollowing: (DEMO_FOLLOWING[DEMO_ME] ?? []).includes(person.username),
      }));

  return {
    user,
    highlights,
    posts: mockPosts,
    reels: mockReels,
    followers: people(followerNames),
    following: people(followingNames),
  };
})();

export default mockProfile;

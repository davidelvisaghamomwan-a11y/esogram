/**
 * Offline fixtures for frontend development.
 *
 * There are no demo accounts in this app: every list below is empty, and the
 * local profile is a neutral placeholder for the device user. Real people and
 * posts come from the Worker. Never import this file from a screen.
 */
import type { FeedComment, FeedUser } from './feed';
import type { SearchUser, UserPostTile, UserProfile } from './api';

/** The device user, used for posts created without a Worker. */
export const MOCK_ME: FeedUser = {
  id: 'me',
  username: 'you',
  avatar: '',
};

export const MOCK_PROFILE: UserProfile = {
  id: 'me',
  username: 'you',
  avatar: '',
  displayName: '',
  bio: '',
  website: null,
  posts: 0,
  followers: 0,
  following: 0,
  isFollowing: false,
  isMe: true,
};

export const MOCK_USER_POSTS: UserPostTile[] = [];

export const MOCK_COMMENTS: FeedComment[] = [];

/* -------------------------------------------------------------------------- */
/* Explore + search                                                           */
/* -------------------------------------------------------------------------- */

/** An explore tile carries what search can match on; the UI only needs id+image. */
type MockExploreItem = UserPostTile & {
  caption: string;
  tags: string[];
};

export const MOCK_EXPLORE: MockExploreItem[] = [];

export const MOCK_TRENDING_TAGS: string[] = [];

export const MOCK_SUGGESTED_USERS: SearchUser[] = [];

export type MockSearchResults = {
  users: SearchUser[];
  hashtags: string[];
  posts: MockExploreItem[];
};

/** Client-side search over the fixtures; the Worker does this in D1. */
export function mockSearch(query: string): MockSearchResults {
  const needle = query.trim().toLowerCase().replace(/^#/, '');
  if (!needle) return { users: [], hashtags: [], posts: [] };
  return {
    users: MOCK_SUGGESTED_USERS.filter(
      (user) =>
        user.username.toLowerCase().includes(needle) ||
        user.displayName.toLowerCase().includes(needle)
    ),
    hashtags: MOCK_TRENDING_TAGS.filter((tag) => tag.includes(needle)),
    posts: MOCK_EXPLORE.filter(
      (post) =>
        post.caption.toLowerCase().includes(needle) ||
        post.tags.some((tag) => tag.includes(needle))
    ),
  };
}

/**
 * Mock fixtures for frontend development.
 *
 * These are the only fake responses in the app: production modules
 * (`lib/api.ts`, `lib/feed.ts`) return them only while
 * `EXPO_PUBLIC_API_URL` is unset. Never import this file from a screen.
 */
import type { FeedComment, FeedUser } from './feed';
import type { SearchUser, UserPostTile, UserProfile } from './api';

/** The signed-in account, used for posts created on this device. */
export const MOCK_ME: FeedUser = {
  id: 'me',
  username: 'you',
  avatar: require('@/assets/images/profile1.jpg'),
};

export const MOCK_PROFILE: UserProfile = {
  id: 'u-craby',
  username: 'crabyatwork',
  avatar: require('@/assets/images/profile6.jpg'),
  displayName: 'Craby At Work',
  bio: 'Working as hard as my shell 🦀\nPhotos, planes and airports.',
  website: 'esogram.app/craby',
  posts: 3,
  followers: 1284,
  following: 312,
  isFollowing: false,
  isMe: false,
};

export const MOCK_USER_POSTS: UserPostTile[] = [
  { id: 'sample-craby', image: require('@/assets/images/profile6.jpg') },
  { id: 'sample-billa', image: require('@/assets/images/profile3.jpg') },
  { id: 'sample-shin', image: require('@/assets/images/profile2.jpg') },
  { id: 'sample-stuart', image: require('@/assets/images/profile4.jpg') },
  { id: 'sample-chipku', image: require('@/assets/images/profile5.jpg') },
  { id: 'sample-mine', image: require('@/assets/images/profile1.jpg') },
];

export const MOCK_COMMENTS: FeedComment[] = [
  {
    id: 'sample-c1',
    userId: 'u-shin',
    username: 'shinchan',
    text: 'This is everything 😂',
    createdAt: new Date(Date.now() - 5 * 3_600_000).toISOString(),
  },
  {
    id: 'sample-c2',
    userId: 'u-billa',
    username: 'billa_bad',
    text: 'Shell yeah 🐚',
    createdAt: new Date(Date.now() - 4 * 3_600_000).toISOString(),
  },
  {
    id: 'sample-c3',
    userId: 'u-stuart',
    username: 'stuartlittle',
    text: 'Colours are unreal',
    createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  },
];

/* -------------------------------------------------------------------------- */
/* Explore + search                                                           */
/* -------------------------------------------------------------------------- */

/** An explore tile carries what search can match on; the UI only needs id+image. */
type MockExploreItem = UserPostTile & {
  caption: string;
  tags: string[];
};

export const MOCK_EXPLORE: MockExploreItem[] = [
  { id: 'explore-1', image: require('@/assets/images/profile6.jpg'), caption: 'Working as hard as my shell', tags: ['shellfish', 'work'] },
  { id: 'explore-2', image: require('@/assets/images/profile3.jpg'), caption: 'Black orange', tags: ['newyear', 'colour'] },
  { id: 'explore-3', image: require('@/assets/images/profile2.jpg'), caption: 'Cabin crew life', tags: ['planes', 'airports'] },
  { id: 'explore-4', image: require('@/assets/images/profile4.jpg'), caption: 'Window seat again', tags: ['planes', 'travel'] },
  { id: 'explore-5', image: require('@/assets/images/profile5.jpg'), caption: 'Golden hour on the ramp', tags: ['airports', 'sunset'] },
  { id: 'explore-6', image: require('@/assets/images/profile1.jpg'), caption: 'Crew snacks', tags: ['food', 'crew'] },
  { id: 'explore-7', image: require('@/assets/images/profile6.jpg'), caption: 'Six hour layover', tags: ['airports', 'travel'] },
  { id: 'explore-8', image: require('@/assets/images/profile3.jpg'), caption: 'New year, new route', tags: ['newyear', 'travel'] },
  { id: 'explore-9', image: require('@/assets/images/profile4.jpg'), caption: 'Shell yeah', tags: ['shellfish', 'crew'] },
];

export const MOCK_TRENDING_TAGS = ['planes', 'airports', 'shellfish', 'newyear', 'travel', 'crew'];

export const MOCK_SUGGESTED_USERS: SearchUser[] = [
  { id: 'u-craby', username: 'crabyatwork', avatar: require('@/assets/images/profile6.jpg'), displayName: 'Craby At Work' },
  { id: 'u-shin', username: 'shinchan', avatar: require('@/assets/images/profile2.jpg'), displayName: 'Shin Chan' },
  { id: 'u-billa', username: 'billa_bad', avatar: require('@/assets/images/profile3.jpg'), displayName: 'Billa Bad' },
  { id: 'u-stuart', username: 'stuartlittle', avatar: require('@/assets/images/profile4.jpg'), displayName: 'Stuart Little' },
  { id: 'u-chipku', username: 'chipku', avatar: require('@/assets/images/profile5.jpg'), displayName: 'Chipku' },
];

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

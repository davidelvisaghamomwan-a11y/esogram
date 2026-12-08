/**
 * Mock fixtures for frontend development.
 *
 * These are the only fake responses in the app: production modules
 * (`lib/api.ts`, `lib/feed.ts`) return them only while
 * `EXPO_PUBLIC_API_URL` is unset. Never import this file from a screen.
 */
import type { FeedComment, FeedUser } from './feed';
import type { UserPostTile, UserProfile } from './api';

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

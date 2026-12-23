/**
 * Demo data for the profile system.
 *
 * The Worker has no profile, follow-list, highlight or archive endpoints yet,
 * so the screens read from `store/profileStore.ts`, which is seeded from here.
 * Every shape below matches the fields the screens need, so replacing this file
 * with real `lib/api.ts` calls later does not change the UI.
 *
 * Accounts: `alex_travels` is the device user. The other handles exist so the
 * deep link `esogram://profile/alex_travels` and the follow lists have real
 * rows to open.
 */

import type { PostMediaItem } from './feed';

export type ProfileLink = {
  id: string;
  title: string;
  url: string;
  visible: boolean;
};

export type ProfileUser = {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  bio: string;
  website: string | null;
  pronouns: string;
  gender: string;
  isPrivate: boolean;
  isVerified: boolean;
  /** Cached header counters, so a repeat profile open paints exact numbers. */
  postsCount?: number;
  followersCount?: number;
  followingCount?: number;
  /** Shown under the name on a verified creator profile. */
  verifiedLabel?: string;
  links: ProfileLink[];
};

export type PostComment = {
  id: string;
  username: string;
  text: string;
  createdAt: string;
  isVerified?: boolean;
};

export type PostAudience = 'everyone' | 'close_friends' | 'friends' | 'subscribers' | 'only_me';

export type ProfilePost = {
  id: string;
  username: string;
  image: string;
  caption: string;
  locationId: string;
  locationName: string;
  hashtags: string[];
  tagged: string[];
  likes: number;
  /** Whether the signed-in user has saved this profile post. */
  savedByMe?: boolean;
  createdAt: string;
  /** Ordered media for device posts; older posts keep their single cover. */
  media?: Omit<PostMediaItem, 'id'>[];
  /** Missing means everyone, which keeps older rows valid. */
  audience?: PostAudience;
  /** Gifts already sent on this post, under the gift icon in the feed. */
  gifts?: number;
};

export type ProfileReel = {
  id: string;
  username: string;
  image: string;
  caption: string;
  isVerified?: boolean;
  audioId: string;
  audioName: string;
  videoVolume?: number;
  musicVolume?: number;
  musicMuted?: boolean;
  likes: number;
  comments: number;
  /** Play count, shown on the Reels tab tile. */
  views: number;
  /** Gifts already sent on this reel, under the gold gift icon. */
  gifts?: number;
  /** Bundled video asset or a URL. A photo reel leaves it empty. */
  video?: number | string;
  /** Camera effects behind `/reels/effects/:effectId`. */
  effects?: string[];
  createdAt?: string;
  tagged?: string[];
  location?: string;
  locationId?: string;
  shares?: number;
  /** False hides the Download action on this reel. */
  allowDownloads?: boolean;
  audience?: string;
  allowComments?: boolean;
  allowReuse?: boolean;
  contentDisclosure?: 'none' | 'own_brand' | 'third_party';
  aiGenerated?: boolean;
  subscriberPreviewSeconds?: number;
  /** Reel tag positions, show times and movement keyframes. */
  tagPins?: { username: string; x: number; y: number; time?: number; track?: { t: number; x: number; y: number }[] }[];
};

export type StorySlide = {
  id: string;
  image: string;
  createdAt: string;
  viewers: number;
};

export type Highlight = {
  id: string;
  ownerUsername: string;
  title: string;
  stories: StorySlide[];
};

export type ArchivePost = {
  id: string;
  username: string;
  image: string;
  caption: string;
  archivedAt: string;
};

export type ArchiveStory = {
  id: string;
  username: string;
  image: string;
  archivedAt: string;
};

export type SavedCollection = {
  id: string;
  ownerUsername: string;
  name: string;
  cover: string;
  postIds: string[];
};

export type ActivityItem = {
  id: string;
  kind: 'like' | 'comment' | 'history';
  text: string;
  postId?: string;
  at: string;
};

/** Deterministic photo URL, so a tile looks the same on every launch. */
const photo = (seed: string, width = 800, height = 800) =>
  `https://picsum.photos/seed/${encodeURIComponent(seed)}/${width}/${height}`;

export const DEMO_ME = '';

export const DEMO_USERS: Record<string, ProfileUser> = {};

/** Who follows whom. The follower list is derived from this map. */
export const DEMO_FOLLOWING: Record<string, string[]> = {};

export const DEMO_POSTS: ProfilePost[] = [];

/** Tagged tab: photos other people put Alex in, plus this user when shown. */
export const DEMO_TAGGED_POST_IDS = [] as string[];

/**
 * The reels the player can show before the Worker has reel rows. All three use
 * the one bundled clip so playback works offline and on the web build.
 */
export const DEMO_REELS: ProfileReel[] = [];

export const DEMO_HIGHLIGHTS: Highlight[] = [];

export const DEMO_COMMENTS: Record<string, PostComment[]> = {};

export const DEMO_SAVED_POST_IDS = [] as string[];

export const DEMO_COLLECTIONS: SavedCollection[] = [];

export const DEMO_ARCHIVE_POSTS: ArchivePost[] = [];

export const DEMO_ARCHIVE_STORIES: ArchiveStory[] = [];

export const DEMO_ACTIVITY: ActivityItem[] = [];

export const DEMO_BLOCKED = [] as string[];

export const DEMO_HASHTAG_LIBRARY: Record<string, string[]> = {};

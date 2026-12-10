/**
 * Demo data for the profile system.
 *
 * The Worker has no profile, follow-list, highlight or archive endpoints yet,
 * so the screens read from `store/profileStore.ts`, which is seeded from here.
 * Every shape below matches the fields the screens need, so replacing this file
 * with real `lib/api.ts` calls later does not change the UI.
 *
 * Accounts: `alex_travels` is the device user. The other handles exist so the
 * deep link `instaclone://profile/alex_travels` and the follow lists have real
 * rows to open.
 */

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
  /** Shown under the name on a verified creator profile. */
  verifiedLabel?: string;
  links: ProfileLink[];
};

export type PostComment = {
  id: string;
  username: string;
  text: string;
  createdAt: string;
};

export type PostAudience = 'everyone' | 'close_friends';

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
  createdAt: string;
  /** Missing means everyone, which keeps older rows valid. */
  audience?: PostAudience;
};

export type ProfileReel = {
  id: string;
  username: string;
  image: string;
  caption: string;
  audioId: string;
  audioName: string;
  likes: number;
  comments: number;
  /** Play count, shown on the Reels tab tile. */
  views: number;
  /** Bundled video asset or a URL. A photo reel leaves it empty. */
  video?: number | string;
  /** Camera effects behind `/reels/effects/:effectId`. */
  effects?: string[];
  createdAt?: string;
  tagged?: string[];
  location?: string;
  shares?: number;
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

// Demo profiles and fixture content are intentionally disabled in production.
export const DEMO_ME = '';
export const DEMO_USERS: Record<string, ProfileUser> = {};
export const DEMO_FOLLOWING: Record<string, string[]> = {};
export const DEMO_POSTS: ProfilePost[] = [];
export const DEMO_TAGGED_POST_IDS: string[] = [];
export const DEMO_REELS: ProfileReel[] = [];
export const DEMO_HIGHLIGHTS: Highlight[] = [];
export const DEMO_COMMENTS: Record<string, PostComment[]> = {};
export const DEMO_SAVED_POST_IDS: string[] = [];
export const DEMO_COLLECTIONS: SavedCollection[] = [];
export const DEMO_ARCHIVE_POSTS: ArchivePost[] = [];
export const DEMO_ARCHIVE_STORIES: ArchiveStory[] = [];
export const DEMO_ACTIVITY: ActivityItem[] = [];
export const DEMO_BLOCKED: string[] = [];
export const DEMO_HASHTAG_LIBRARY: Record<string, string[]> = {};

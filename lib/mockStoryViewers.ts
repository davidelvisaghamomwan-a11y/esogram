/**
 * Story viewers fixtures and builders.
 *
 * The story store already carries one row per viewer (`{ username, at }`) and a
 * like count. Instagram's sheet needs more per row: a name, a photo, whether we
 * follow them, whether they follow us, close-friend and verified flags, and
 * whether they also liked the story. This file builds those rows from the same
 * seeded stories, so there is still one source of story data.
 *
 * Fixtures live in `lib/` in this project (see `lib/storyData.ts`).
 */
import type { ProfileUser } from '@/lib/profileData';
import type { Story, StoryViewer } from '@/lib/storyData';

/** One row in the Viewers or Likes sheet. */
export type ViewerRow = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  /** I follow them. */
  isFollowing: boolean;
  /** They follow me. */
  isFollower: boolean;
  /** "2h ago", built from the timestamp. */
  viewedAt: string;
  /** ISO time they opened the story. */
  viewedAtTimestamp: string;
  /** They tapped the heart on this story. */
  liked: boolean;
  isCloseFriend: boolean;
  isVerified: boolean;
};

export type StoryReplyRow = {
  id: string;
  storyId: string;
  username: string;
  text: string;
  at: string;
  /** I liked this reply (heart next to it). */
  liked: boolean;
};

/** See `GET /stories/:storyId/insights`. */
export type StoryInsights = {
  views: number;
  likes: number;
  replies: number;
  shares: number;
  profileVisits: number;
  follows: number;
  linkClicks: number;
  exits: number;
  /** Twelve hourly bars, from the first hour the story was live. */
  hourly: { hour: string; views: number }[];
  followerShare: number;
  nonFollowerShare: number;
  locations: { city: string; share: number }[];
  ages: { range: string; share: number }[];
  /** People who watched every story from this account today. */
  topViewers: ViewerRow[];
};

const FALLBACK_NAMES: Record<string, string> = {
  alex_travels: 'Alex Rivera',
  maya_films: 'Maya Okafor',
  jordan_hikes: 'Jordan Lee',
  lina_bakes: 'Lina Haddad',
  theo_wanders: 'Theo Martins',
  sam_surfs: 'Sam Costa',
  nora_shoots: 'Nora Adler',
  kai_eats: 'Kai Tanaka',
};

export function displayNameOf(user: ProfileUser | undefined, username: string): string {
  return user?.displayName ?? FALLBACK_NAMES[username] ?? username.replace(/[._]/g, ' ');
}

/** "2h ago" / "18m ago" / "3d ago" from an ISO time. */
export function timeAgoLabel(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'just now';
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/** A photo for a viewer from the profile store, or a stable placeholder. */
function avatarFor(users: Record<string, ProfileUser>, username: string): string {
  const user = users[username];
  if (user?.avatar) return user.avatar;
  return `https://i.pravatar.cc/120?u=${encodeURIComponent(username)}`;
}

/** Extra people, so a seeded story has a believable list and not four rows. */
const EXTRA_VIEWERS = [
  'nora_shoots',
  'kai_eats',
  'maya.films',
  'theo_wanders',
  'lina_bakes',
  'jordan_hikes',
  'sam_surfs',
  'zara_creates',
  'omar_codes',
  'ines_reads',
  'tobi_music',
  'grace_art',
];

/** Half of the like list, at most, so Viewers and Likes differ. */
function likedNames(story: Story): string[] {
  const rows = story.viewers.map((viewer) => viewer.username);
  const target = Math.min(story.likes, rows.length);
  return rows.filter((_, index) => index % 2 === 0).slice(0, target);
}

/**
 * Build every viewer row for a story.
 *
 * @param story        the story whose `viewers` list is the seed
 * @param users        profile rows, for names and photos
 * @param following    `following[me]`: who I follow
 * @param followsMe    people who follow me (for "Follows you")
 * @param closeFriends the owner's close-friends list
 */
export function buildViewers(
  story: Story,
  users: Record<string, ProfileUser>,
  following: string[],
  followsMe: string[],
  closeFriends: string[]
): ViewerRow[] {
  const seen = new Set<string>();
  const closeOnly = story.audience === 'close_friends';
  // A Close Friends story can only have Close Friends viewers. Filter the seed
  // instead of padding it with accounts that could not see the story.
  const base: StoryViewer[] = closeOnly
    ? story.viewers.filter((row) => closeFriends.includes(row.username))
    : [...story.viewers];

  // Pad the list when likes or the demo count are higher than seed viewers.
  const target = closeOnly
    ? base.length
    : Math.max(base.length, Math.min(story.likes + 2, EXTRA_VIEWERS.length + base.length));
  for (const username of closeOnly ? [] : EXTRA_VIEWERS) {
    if (base.length >= target) break;
    if (base.some((row) => row.username === username)) continue;
    base.push({
      username,
      at: new Date(Date.now() - (base.length + 1) * 22 * 60_000).toISOString(),
    });
  }

  const liked = likedNames(story);

  return base
    .filter((row) => {
      if (seen.has(row.username)) return false;
      seen.add(row.username);
      return true;
    })
    .map((row, index) => {
      const user = users[row.username];
      return {
        id: `${story.id}-${row.username}`,
        username: row.username,
        name: displayNameOf(user, row.username),
        avatarUrl: avatarFor(users, row.username),
        isFollowing: following.includes(row.username),
        isFollower: followsMe.includes(row.username),
        viewedAt: timeAgoLabel(row.at),
        viewedAtTimestamp: row.at,
        liked: liked.includes(row.username) || row.username === liked[index],
        isCloseFriend: closeFriends.includes(row.username),
        isVerified: Boolean(user?.isVerified),
      };
    });
}

/** Likes are the same rows with `liked` true. */
export function buildLikes(rows: ViewerRow[]): ViewerRow[] {
  return rows.filter((row) => row.liked);
}

const REPLY_LINES = [
  'This light is unreal 😍',
  'Where is this?',
  'Okay this made me smile',
  'Saving this for later',
  'The colours!!',
  'Need this playlist',
];

/** One reply per few viewers, so the Replies tab has real text. */
export function buildReplies(story: Story, rows: ViewerRow[]): StoryReplyRow[] {
  const count = Math.min(Math.max(story.replies, 0), 6);
  return rows.slice(0, count).map((row, index) => ({
    id: `${story.id}-reply-${row.username}`,
    storyId: story.id,
    username: row.username,
    text: REPLY_LINES[index % REPLY_LINES.length],
    at: new Date(new Date(row.viewedAtTimestamp).getTime() + 90_000).toISOString(),
    liked: index === 1,
  }));
}

/** Deterministic hourly curve with a peak early in the story's life. */
function hourlyCurve(views: number): { hour: string; views: number }[] {
  const weights = [0.28, 0.42, 0.55, 1, 0.86, 0.62, 0.48, 0.36, 0.3, 0.22, 0.16, 0.12];
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map((weight, index) => ({
    hour: `${index + 1}h`,
    views: Math.max(1, Math.round((views * weight) / total)),
  }));
}

export function buildInsights(story: Story, rows: ViewerRow[]): StoryInsights {
  const views = rows.length;
  const likes = rows.filter((row) => row.liked).length || story.likes;
  const replies = Math.min(story.replies, rows.length);
  const followers = rows.filter((row) => row.isFollower).length;
  const followerShare = views ? Math.round((followers / views) * 100) : 0;

  return {
    views,
    likes,
    replies,
    shares: Math.max(1, Math.round(views * 0.06)),
    profileVisits: Math.max(1, Math.round(views * 0.16)),
    follows: Math.max(0, Math.round(views * 0.04)),
    linkClicks: story.stickers.some((sticker) => sticker.type === 'link')
      ? Math.max(1, Math.round(views * 0.03))
      : 0,
    exits: Math.max(0, Math.round(views * 0.08)),
    hourly: hourlyCurve(views),
    followerShare,
    nonFollowerShare: Math.max(0, 100 - followerShare),
    locations: [
      { city: 'Lagos', share: 38 },
      { city: 'Abuja', share: 22 },
      { city: 'Lisbon', share: 17 },
      { city: 'London', share: 12 },
      { city: 'Other', share: 11 },
    ],
    ages: [
      { range: '18-24', share: 60 },
      { range: '25-34', share: 27 },
      { range: '35-44', share: 9 },
      { range: '45+', share: 4 },
    ],
    topViewers: rows.slice(0, 4),
  };
}

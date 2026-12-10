/**
 * Explore data layer.
 *
 * Explore is discovery: a wall of photos and reels from accounts the viewer
 * does not follow, ordered by a simple interest score. The rows here turn the
 * app's real content (the feed page, the device's posts and the reels) into one
 * tile shape, and hold the category, hashtag, location, trending and search
 * catalogues every Explore screen reads.
 *
 * Nothing here invents an account: a tile always points at a post or a reel
 * that exists. Hashtag and location counts are display counters on top of the
 * real rows, which is what the Worker will return later.
 */
import { ApiError, apiRequest } from './api';
import { isApiConfigured } from './config';
import { toImageSource, type FeedPost, type MediaSource } from './feed';
import type { ProfilePost, ProfileReel } from './profileData';

export type ExploreTileKind = 'post' | 'reel' | 'sponsored';

/** One square (or 2x2) cell of the Explore wall. */
export type ExploreTile = {
  /** Unique tile id: `post-123`, `reel-456`. */
  id: string;
  kind: ExploreTileKind;
  postId?: string;
  reelId?: string;
  username: string;
  avatar: MediaSource;
  image: MediaSource;
  caption: string;
  tags: string[];
  /** Category id from `EXPLORE_CATEGORIES`; `all` when nothing matched. */
  category: string;
  likes: number;
  comments: number;
  /** Play count, reels only. */
  views?: number;
  isCarousel: boolean;
  mediaCount: number;
  isVideo: boolean;
  locationId?: string;
  locationName?: string;
  createdAt: string;
  /** Where the row came from, so Save writes to the same store. */
  source: 'post' | 'reel' | 'feed';
  sponsored?: { advertiser: string; label: string };
};

export type ExploreCategory = {
  id: string;
  label: string;
  icon: string;
  /** Words in a caption or hashtag that put a tile in this category. */
  keywords: string[];
  subcategories: { id: string; label: string }[];
};

export const EXPLORE_CATEGORIES: ExploreCategory[] = [
  {
    id: 'all',
    label: 'All',
    icon: 'grid',
    keywords: [],
    subcategories: [],
  },
  {
    id: 'travel',
    label: 'Travel',
    icon: 'airplane',
    keywords: ['travel', 'kyoto', 'japan', 'lisbon', 'portugal', 'madeira', 'roadtrip', 'algarve', 'evora', 'osaka', 'sunset', 'slowliving', 'wanderlust'],
    subcategories: [
      { id: 'city', label: 'City breaks' },
      { id: 'coast', label: 'Coast' },
      { id: 'mountains', label: 'Mountains' },
    ],
  },
  {
    id: 'food',
    label: 'Food',
    icon: 'restaurant',
    keywords: ['food', 'baking', 'market', 'recipes', 'coffee', 'streetfood'],
    subcategories: [
      { id: 'street', label: 'Street food' },
      { id: 'fine', label: 'Fine dining' },
      { id: 'baking', label: 'Baking' },
    ],
  },
  {
    id: 'fashion',
    label: 'Fashion',
    icon: 'shirt',
    keywords: ['fashion', 'style', 'outfit', 'ootd'],
    subcategories: [
      { id: 'streetwear', label: 'Streetwear' },
      { id: 'vintage', label: 'Vintage' },
    ],
  },
  {
    id: 'fitness',
    label: 'Fitness',
    icon: 'barbell',
    keywords: ['fitness', 'gym', 'run', 'training'],
    subcategories: [
      { id: 'gym', label: 'Gym' },
      { id: 'outdoor', label: 'Outdoor' },
    ],
  },
  {
    id: 'music',
    label: 'Music',
    icon: 'musical-notes',
    keywords: ['music', 'audio', 'osaka', 'nightmarket'],
    subcategories: [
      { id: 'live', label: 'Live' },
      { id: 'studio', label: 'Studio' },
    ],
  },
  {
    id: 'art',
    label: 'Art',
    icon: 'color-palette',
    keywords: ['art', 'film', 'portrait', '35mm', 'photography', 'behindthescenes'],
    subcategories: [
      { id: 'photo', label: 'Photography' },
      { id: 'film', label: 'Film' },
    ],
  },
  {
    id: 'nature',
    label: 'Nature',
    icon: 'leaf',
    keywords: ['nature', 'hiking', 'madeira', 'trail', 'mountain', 'summit', 'coast'],
    subcategories: [
      { id: 'hiking', label: 'Hiking' },
      { id: 'beaches', label: 'Beaches' },
    ],
  },
  {
    id: 'tech',
    label: 'Tech',
    icon: 'hardware-chip',
    keywords: ['tech', 'camera', 'setup', 'build', 'apk'],
    subcategories: [
      { id: 'gear', label: 'Gear' },
      { id: 'code', label: 'Code' },
    ],
  },
];

export function categoryById(id: string | undefined): ExploreCategory {
  return EXPLORE_CATEGORIES.find((item) => item.id === id) ?? EXPLORE_CATEGORIES[0];
}

/* -------------------------------------------------------------------------- */
/* Places                                                                     */
/* -------------------------------------------------------------------------- */

export type ExploreLocation = {
  id: string;
  name: string;
  city: string;
  address: string;
  /** Text used by the Google Maps link. */
  mapsQuery: string;
  /** Display counter on top of the real rows. */
  basePosts: number;
  nearby: string[];
};

export const EXPLORE_LOCATIONS: ExploreLocation[] = [
  { id: 'lagos', name: 'Lagos', city: 'Nigeria', address: 'Lekki Phase 1, Lagos, Nigeria', mapsQuery: 'Lagos, Nigeria', basePosts: 86400, nearby: ['kyoto', 'lisbon', 'algarve'] },
  { id: 'kyoto', name: 'Kyoto', city: 'Japan', address: 'Gion, Kyoto, Japan', mapsQuery: 'Kyoto, Japan', basePosts: 128400, nearby: ['osaka', 'lagos', 'lisbon'] },
  { id: 'lisbon', name: 'Lisbon', city: 'Portugal', address: 'Alfama, Lisbon, Portugal', mapsQuery: 'Lisbon, Portugal', basePosts: 96300, nearby: ['algarve', 'evora', 'kyoto'] },
  { id: 'madeira', name: 'Madeira', city: 'Portugal', address: 'Pico do Arieiro, Madeira, Portugal', mapsQuery: 'Madeira, Portugal', basePosts: 41200, nearby: ['lisbon', 'algarve', 'lagos'] },
  { id: 'algarve', name: 'Algarve', city: 'Portugal', address: 'Costa Vicentina, Algarve, Portugal', mapsQuery: 'Algarve, Portugal', basePosts: 58700, nearby: ['lisbon', 'evora', 'madeira'] },
  { id: 'evora', name: 'Évora', city: 'Portugal', address: 'Centro Histórico, Évora, Portugal', mapsQuery: 'Evora, Portugal', basePosts: 15900, nearby: ['lisbon', 'algarve', 'madeira'] },
  { id: 'osaka', name: 'Osaka', city: 'Japan', address: 'Namba, Osaka, Japan', mapsQuery: 'Osaka, Japan', basePosts: 73400, nearby: ['kyoto', 'lagos', 'lisbon'] },
  // Search's place examples. They are real rows here, so /explore/place/napoli
  // and /explore/place/rome open a full place page, not a fallback.
  { id: 'napoli', name: 'Naples', city: 'Italy', address: 'Centro Storico, Naples, Italy', mapsQuery: 'Naples, Italy', basePosts: 124000, nearby: ['rome', 'lisbon', 'kyoto'] },
  { id: 'rome', name: 'Rome', city: 'Italy', address: 'Trastevere, Rome, Italy', mapsQuery: 'Rome, Italy', basePosts: 189000, nearby: ['napoli', 'lisbon', 'kyoto'] },
];

/**
 * One place, two names. `naples` is the English handle a shared link may use;
 * `napoli` is the id the app stores. Both open the same page.
 */
export const LOCATION_ALIASES: Record<string, string> = { naples: 'napoli' };

export function resolveLocationId(id: string | undefined): string {
  const key = (id ?? '').toLowerCase();
  if (!key) return 'lagos';
  return LOCATION_ALIASES[key] ?? key;
}

export function locationById(id: string | undefined): ExploreLocation {
  const key = resolveLocationId(id);
  return EXPLORE_LOCATIONS.find((item) => item.id === key) ?? EXPLORE_LOCATIONS[0];
}

/* -------------------------------------------------------------------------- */
/* Category + tag helpers                                                     */
/* -------------------------------------------------------------------------- */

export function categoryForTile(text: string, tags: string[]): string {
  const haystack = `${text} ${tags.join(' ')}`.toLowerCase();
  for (const category of EXPLORE_CATEGORIES) {
    if (category.id === 'all') continue;
    if (category.keywords.some((word) => haystack.includes(word))) return category.id;
  }
  return 'all';
}

/** Real rows with this hashtag, case-insensitive, `#` optional. */
export function tilesForTag(tiles: ExploreTile[], tag: string): ExploreTile[] {
  const needle = tag.toLowerCase().replace(/^#/, '');
  return tiles.filter(
    (tile) =>
      tile.tags.some((item) => item.toLowerCase() === needle) ||
      tile.caption.toLowerCase().includes(`#${needle}`)
  );
}

export function tilesForLocation(tiles: ExploreTile[], locationId: string): ExploreTile[] {
  return tiles.filter((tile) => tile.locationId === locationId.toLowerCase());
}

/** Hashtags that travel together with `tag`, from the real rows first. */
export function relatedTags(tiles: ExploreTile[], tag: string): string[] {
  const needle = tag.toLowerCase();
  const counts = new Map<string, number>();
  for (const tile of tiles) {
    if (!tilesForTag([tile], needle).length) continue;
    for (const item of tile.tags) {
      const key = item.toLowerCase();
      if (key === needle) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const fromRows = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  const extra = [`${needle}gram`, `${needle}lover`, `${needle}daily`, 'travelgram', 'wanderlust'];
  return [...new Set([...fromRows, ...extra])].slice(0, 8);
}

const HASHTAG_COUNTS: Record<string, number> = {
  travel: 128400,
  kyoto: 94200,
  japan: 86200,
  lisbon: 61800,
  portugal: 52400,
  roadtrip: 74200,
  food: 224000,
  hiking: 141000,
  madeira: 31200,
  film: 88200,
  osaka: 72600,
  sunset: 96300,
  baking: 51900,
  portrait: 66400,
  slowliving: 18700,
  // The Search catalogue's examples. One counter for both screens: the Tags
  // row and the hashtag page must show the same number.
  napoli: 1_240_000,
  italy: 2_810_000,
  streetphotography: 1_485_000,
  architecture: 3_260_000,
  art: 5_210_000,
  mountains: 2_140_000,
};

export function hashtagPostCount(tiles: ExploreTile[], tag: string): number {
  const needle = tag.toLowerCase().replace(/^#/, '');
  const local = tilesForTag(tiles, needle).length;
  return (HASHTAG_COUNTS[needle] ?? 8200) + local * 317;
}

export function locationPostCount(tiles: ExploreTile[], locationId: string): number {
  const location = locationById(locationId);
  return location.basePosts + tilesForLocation(tiles, location.id).length * 41;
}

/* -------------------------------------------------------------------------- */
/* Tiles from the app's real content                                          */
/* -------------------------------------------------------------------------- */

type BuildInput = {
  posts: ProfilePost[];
  reels: ProfileReel[];
  feedPosts: FeedPost[];
  users: Record<string, { avatar: MediaSource; isVerified?: boolean }>;
};

function fromProfilePost(post: ProfilePost, users: BuildInput['users']): ExploreTile {
  return {
    id: `post-${post.id}`,
    kind: 'post',
    postId: post.id,
    username: post.username,
    avatar: users[post.username]?.avatar ?? post.image,
    image: post.image,
    caption: post.caption,
    tags: post.hashtags,
    category: categoryForTile(post.caption, post.hashtags),
    likes: post.likes,
    comments: 0,
    isCarousel: false,
    mediaCount: 1,
    isVideo: false,
    locationId: post.locationId,
    locationName: post.locationName,
    createdAt: post.createdAt,
    source: 'post',
  };
}

function fromProfileReel(reel: ProfileReel, users: BuildInput['users']): ExploreTile {
  const tags = (reel.caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1));
  const category = categoryForTile(`${reel.caption} ${reel.audioName}`, tags);
  return {
    id: `reel-${reel.id}`,
    kind: 'reel',
    reelId: reel.id,
    username: reel.username,
    avatar: users[reel.username]?.avatar ?? reel.image,
    image: reel.image,
    caption: reel.caption,
    tags,
    category: category === 'all' ? 'music' : category,
    likes: reel.likes,
    comments: reel.comments,
    views: reel.views,
    isCarousel: false,
    mediaCount: 1,
    isVideo: true,
    locationId: reel.location ? slugify(reel.location) : undefined,
    locationName: reel.location && reel.location !== '' ? reel.location : undefined,
    createdAt: reel.createdAt ?? new Date().toISOString(),
    source: 'reel',
  };
}

function fromFeedPost(post: FeedPost): ExploreTile {
  const media = post.media[0];
  const image = post.image ?? media?.url ?? '';
  const isVideo = post.media.some((item) => item.type === 'video');
  return {
    id: `feed-${post.id}`,
    kind: 'post',
    postId: post.id,
    username: post.author.username,
    avatar: post.author.avatar,
    image,
    caption: post.caption,
    tags: post.tags,
    category: categoryForTile(post.caption, post.tags),
    likes: post.likes,
    comments: post.comments.length,
    views: isVideo ? undefined : undefined,
    isCarousel: post.media.length > 1,
    mediaCount: post.media.length || 1,
    isVideo,
    locationId: post.locationId,
    locationName: post.location,
    createdAt: post.createdAt,
    source: 'feed',
  };
}

/** One pool of tiles from the feed, the device's posts and the reels. */
export function buildExploreTiles(input: BuildInput): ExploreTile[] {
  const posts = input.posts.map((post) => fromProfilePost(post, input.users));
  const reels = input.reels.map((reel) => fromProfileReel(reel, input.users));
  const feed = input.feedPosts.map(fromFeedPost);

  const seen = new Set<string>();
  const all: ExploreTile[] = [];
  for (const tile of [...reels, ...feed, ...posts]) {
    const key = tile.reelId ?? tile.postId ?? tile.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    all.push(tile);
  }
  return all;
}

/** A reel earns a 2x2 tile when it has real reach. */
export function isLargeTile(tile: ExploreTile): boolean {
  return tile.kind === 'reel' && (tile.views ?? 0) >= 5000;
}

/* -------------------------------------------------------------------------- */
/* Personalisation                                                            */
/* -------------------------------------------------------------------------- */

/** The categories behind the posts the viewer already liked. */
export function likedCategoriesFrom(
  likedPostIds: string[],
  posts: ProfilePost[],
  tiles: ExploreTile[]
): string[] {
  const found = new Set<string>();
  for (const tile of tiles) {
    if (tile.postId && likedPostIds.includes(tile.postId) && tile.category !== 'all') {
      found.add(tile.category);
    }
  }
  for (const post of posts) {
    if (!likedPostIds.includes(post.id)) continue;
    const category = categoryForTile(post.caption, post.hashtags);
    if (category !== 'all') found.add(category);
  }
  return [...found];
}

function hash(text: string): number {
  let value = 0;
  for (let index = 0; index < text.length; index += 1) {
    value = (value * 31 + text.charCodeAt(index)) % 100000;
  }
  return value;
}

/**
 * The mock ranking: a liked category scores highest, then reels (they have
 * reach), then recency and likes. `seed` reshuffles on pull-to-refresh so the
 * wall never looks frozen.
 */
export function rankTiles(
  tiles: ExploreTile[],
  options: { likedCategories: string[]; seed: number; category?: string }
): ExploreTile[] {
  const category = options.category ?? 'all';
  const filtered = tiles.filter(
    (tile) => category === 'all' || tile.category === category
  );
  return [...filtered]
    .map((tile) => {
      const age = Math.max(0, Date.now() - new Date(tile.createdAt).getTime());
      const recency = 1 - Math.min(1, age / (1000 * 60 * 60 * 24 * 30));
      const interest = options.likedCategories.includes(tile.category) ? 2.5 : 0;
      const reach = tile.kind === 'reel' ? 1.4 : 0.7;
      const popularity = Math.log10(Math.max(10, tile.likes + (tile.views ?? 0))) / 3;
      const jitter = (hash(`${tile.id}-${options.seed}`) % 100) / 260;
      return { tile, score: interest + reach + recency + popularity + jitter };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.tile);
}

/* -------------------------------------------------------------------------- */
/* Display helpers                                                            */
/* -------------------------------------------------------------------------- */

export function formatViews(value: number): string {
  const count = Math.max(0, Number(value) || 0);
  if (count < 1000) return `${count}`;
  if (count < 1_000_000) {
    const thousands = count / 1000;
    return `${thousands >= 100 ? Math.round(thousands) : thousands.toFixed(1).replace(/\.0$/, '')}K`;
  }
  const millions = count / 1_000_000;
  return `${millions >= 100 ? Math.round(millions) : millions.toFixed(1).replace(/\.0$/, '')}M`;
}

export function formatCount(value: number): string {
  const count = Math.max(0, Number(value) || 0);
  if (count < 1000) return `${count}`;
  if (count < 1_000_000) return `${Math.round(count / 1000)}K`;
  return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

export function postCountLabel(value: number): string {
  return `${formatCount(value)} ${value === 1 ? 'post' : 'posts'}`;
}

export function exploreTimeAgo(iso: string): string {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** The image source a tile's `Image` should use. */
export function tileImageSource(tile: ExploreTile) {
  return toImageSource(tile.image);
}

/* -------------------------------------------------------------------------- */
/* Trending                                                                   */
/* -------------------------------------------------------------------------- */

export type TrendingHashtag = {
  tag: string;
  posts: number;
  growth: string;
};

export function trendingHashtags(tiles: ExploreTile[]): TrendingHashtag[] {
  const counts = new Map<string, number>();
  for (const tile of tiles) {
    for (const tag of tile.tags) {
      const key = tag.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const growth = ['+245% this week', '+188% this week', '+164% this week', '+142% this week', '+119% this week', '+96% this week', '+81% this week'];
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag, local], index) => ({
      tag,
      posts: hashtagPostCount(tiles, tag) + local,
      growth: growth[index % growth.length],
    }));
}

export type TrendingAudio = {
  id: string;
  name: string;
  artist: string;
  reels: number;
};

export function trendingAudio(reels: ProfileReel[]): TrendingAudio[] {
  const map = new Map<string, TrendingAudio>();
  for (const reel of reels) {
    const current = map.get(reel.audioId);
    const [name, artist] = reel.audioName.split('·').map((part) => part.trim());
    if (current) {
      current.reels += 1;
      continue;
    }
    map.set(reel.audioId, {
      id: reel.audioId,
      name: name || reel.audioName,
      artist: artist || reel.username,
      reels: 1,
    });
  }
  return [...map.values()].sort((a, b) => b.reels - a.reels);
}

export type TrendingCreator = {
  username: string;
  name: string;
  avatar: MediaSource;
  verified: boolean;
  reason: string;
};

/* -------------------------------------------------------------------------- */
/* Search                                                                     */
/* -------------------------------------------------------------------------- */

export type ExploreSearchResults = {
  users: { username: string; displayName: string; avatar: MediaSource; verified: boolean }[];
  hashtags: { tag: string; posts: number }[];
  locations: { id: string; name: string; city: string; posts: number }[];
  audios: TrendingAudio[];
  posts: ExploreTile[];
};

export const EMPTY_SEARCH: ExploreSearchResults = {
  users: [],
  hashtags: [],
  locations: [],
  audios: [],
  posts: [],
};

/** Client-side search over the tiles and the accounts on the device. */
export function searchExplore(input: {
  query: string;
  tiles: ExploreTile[];
  users: Record<
    string,
    { username: string; avatar: MediaSource; displayName: string; isVerified: boolean }
  >;
  reels: ProfileReel[];
}): ExploreSearchResults {
  const needle = input.query.trim().toLowerCase().replace(/^#/, '');
  if (!needle) return EMPTY_SEARCH;

  const users = Object.values(input.users)
    .filter(
      (user) =>
        user.username.toLowerCase().includes(needle) ||
        user.displayName.toLowerCase().includes(needle)
    )
    .slice(0, 12)
    .map((user) => ({
      username: user.username,
      displayName: user.displayName,
      avatar: user.avatar,
      verified: user.isVerified,
    }));

  const tagCounts = new Map<string, number>();
  const postMatches: ExploreTile[] = [];
  for (const tile of input.tiles) {
    const inTags = tile.tags.some((tag) => tag.toLowerCase().includes(needle));
    const inCaption = tile.caption.toLowerCase().includes(needle);
    const inUser = tile.username.toLowerCase().includes(needle);
    if (inTags || inCaption || inUser) postMatches.push(tile);
    for (const tag of tile.tags) {
      if (tag.toLowerCase().includes(needle)) {
        tagCounts.set(tag.toLowerCase(), (tagCounts.get(tag.toLowerCase()) ?? 0) + 1);
      }
    }
  }

  const featuredTags = ['travel', 'food', 'hiking', 'film', 'sunset', 'baking', 'kyoto', 'travelgram'];
  for (const tag of featuredTags) {
    if (tag.includes(needle)) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }

  const hashtags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag, local]) => ({ tag, posts: hashtagPostCount(input.tiles, tag) + local }));

  const locations = EXPLORE_LOCATIONS.filter(
    (location) =>
      location.name.toLowerCase().includes(needle) ||
      location.city.toLowerCase().includes(needle)
  ).map((location) => ({
    id: location.id,
    name: location.name,
    city: location.city,
    posts: locationPostCount(input.tiles, location.id),
  }));

  const audios = trendingAudio(input.reels).filter(
    (audio) =>
      audio.name.toLowerCase().includes(needle) || audio.artist.toLowerCase().includes(needle)
  );

  return {
    users,
    hashtags,
    locations,
    audios,
    posts: postMatches.slice(0, 30),
  };
}

/* -------------------------------------------------------------------------- */
/* Network                                                                    */
/* -------------------------------------------------------------------------- */

async function post(path: string, body: unknown) {
  if (!isApiConfigured) return 'unsupported' as const;
  try {
    await apiRequest(path, { method: 'POST', body: JSON.stringify(body) });
    return 'stored' as const;
  } catch (error) {
    // The Worker has no Explore routes yet: keep the local behaviour.
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return 'unsupported' as const;
    }
    throw error;
  }
}

/** POST /explore/hide/:postId — "not interested". */
export async function hideExploreTile(tileId: string) {
  return post(`/explore/hide/${encodeURIComponent(tileId)}`, { hidden: true });
}

/** POST /explore/personalisation — "Reset Explore". */
export async function resetExploreRemote() {
  return post('/explore/personalisation', { reset: true });
}

/** POST /tags/:tag/follow — a followed tag appears in the feed. */
export async function setTagFollowing(tag: string, following: boolean) {
  return post(`/tags/${encodeURIComponent(tag)}/follow`, { following });
}

/** GET /explore?page=1&category=food, kept for the Worker turn. */
export async function fetchExplorePage(page: number, category = 'all') {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{ posts?: { id: string; image_key: string }[] }>(
      `/explore?page=${page}&category=${encodeURIComponent(category)}`
    );
    return data.posts ?? null;
  } catch {
    return null;
  }
}

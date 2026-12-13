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

export const DEMO_ME = 'alex_travels';

export const DEMO_USERS: Record<string, ProfileUser> = {
  alex_travels: {
    id: 'u-alex',
    username: 'alex_travels',
    displayName: 'Alex Rivera',
    avatar: photo('avatar-alex', 240, 240),
    bio: 'Chasing golden hour around the world 🌍\nLisbon → Kyoto → everywhere between.',
    website: 'https://esogram.app/profile/alex_travels',
    pronouns: 'he/him',
    gender: 'Male',
    isPrivate: false,
    // The stored subscription decides the badge on your own account.
    isVerified: false,
    verifiedLabel: 'Verified Creator',
    links: [
      {
        id: 'link-travel-blog',
        title: 'Travel blog',
        url: 'https://example.com/alex-travels',
        visible: true,
      },
      {
        id: 'link-youtube',
        title: 'YouTube',
        url: 'https://youtube.com/@alextravels',
        visible: true,
      },
    ],
  },
  jordan_hikes: {
    id: 'u-jordan',
    username: 'jordan_hikes',
    displayName: 'Jordan Lee',
    avatar: photo('avatar-jordan', 240, 240),
    bio: 'Mountains, coffee, repeat. Trail maps in my highlights.',
    website: 'https://example.com/jordan',
    pronouns: 'they/them',
    gender: 'Non-binary',
    isPrivate: false,
    isVerified: false,
    links: [{ id: 'link-jordan', title: 'Trail guide', url: 'https://example.com/trails', visible: true }],
  },
  'maya.films': {
    id: 'u-maya',
    username: 'maya.films',
    displayName: 'Maya Okafor',
    avatar: photo('avatar-maya', 240, 240),
    bio: '35mm and 16mm. Short films every Friday.',
    website: null,
    pronouns: 'she/her',
    gender: 'Female',
    isPrivate: false,
    isVerified: true,
    links: [],
  },
  theo_wanders: {
    id: 'u-theo',
    username: 'theo_wanders',
    displayName: 'Theo Martins',
    avatar: photo('avatar-theo', 240, 240),
    bio: 'Slow travel, long walks, small towns.',
    website: null,
    pronouns: 'he/him',
    gender: 'Male',
    isPrivate: true,
    isVerified: false,
    links: [],
  },
  lina_bakes: {
    id: 'u-lina',
    username: 'lina_bakes',
    displayName: 'Lina Haddad',
    avatar: photo('avatar-lina', 240, 240),
    bio: 'Sourdough, cardamom buns, and a very loud oven timer.',
    website: 'https://example.com/lina-bakes',
    pronouns: 'she/her',
    gender: 'Female',
    isPrivate: false,
    isVerified: false,
    links: [{ id: 'link-lina', title: 'Recipes', url: 'https://example.com/recipes', visible: true }],
  },
  sam_surfs: {
    id: 'u-sam',
    username: 'sam_surfs',
    displayName: 'Sam Costa',
    avatar: photo('avatar-sam', 240, 240),
    bio: 'Dawn patrol. Salt in everything.',
    website: null,
    pronouns: 'he/him',
    gender: 'Male',
    isPrivate: false,
    isVerified: false,
    links: [],
  },
  nora_shoots: {
    id: 'u-nora',
    username: 'nora_shoots',
    displayName: 'Nora Silva',
    avatar: photo('avatar-nora', 240, 240),
    bio: 'Portraits in natural light.',
    website: null,
    pronouns: 'she/her',
    gender: 'Female',
    isPrivate: false,
    isVerified: false,
    links: [],
  },
  kai_eats: {
    id: 'u-kai',
    username: 'kai_eats',
    displayName: 'Kai Nakamura',
    avatar: photo('avatar-kai', 240, 240),
    bio: 'One bowl at a time.',
    website: null,
    pronouns: 'he/him',
    gender: 'Male',
    isPrivate: false,
    isVerified: false,
    links: [],
  },
};

/** Who follows whom. The follower list is derived from this map. */
export const DEMO_FOLLOWING: Record<string, string[]> = {
  alex_travels: ['jordan_hikes', 'maya.films', 'lina_bakes'],
  jordan_hikes: ['alex_travels', 'maya.films', 'theo_wanders'],
  'maya.films': ['alex_travels', 'lina_bakes', 'nora_shoots'],
  theo_wanders: ['jordan_hikes'],
  lina_bakes: ['alex_travels', 'jordan_hikes', 'kai_eats'],
  sam_surfs: ['alex_travels', 'jordan_hikes'],
  nora_shoots: ['maya.films', 'alex_travels'],
  kai_eats: ['lina_bakes'],
};

export const DEMO_POSTS: ProfilePost[] = [
  {
    id: '123',
    username: 'alex_travels',
    image: photo('post-kyoto-lanterns'),
    caption:
      'Lanterns on every corner in Gion tonight. The whole street smelled of cedar. #kyoto #japan #travel',
    locationId: 'kyoto',
    locationName: 'Kyoto, Japan',
    hashtags: ['kyoto', 'japan', 'travel'],
    tagged: ['jordan_hikes', 'maya.films'],
    likes: 1284,
    gifts: 125,
    createdAt: '2026-12-08T18:20:00.000Z',
  },
  {
    id: '124',
    username: 'alex_travels',
    image: photo('post-lisbon-tram'),
    caption: 'The 28 tram at 7am, before the city wakes up. #lisbon #portugal',
    locationId: 'lisbon',
    locationName: 'Lisbon, Portugal',
    hashtags: ['lisbon', 'portugal'],
    tagged: [],
    likes: 942,
    createdAt: '2026-12-05T07:10:00.000Z',
  },
  {
    id: '125',
    username: 'alex_travels',
    image: photo('post-coast-road'),
    caption: 'Rented a tiny car and drove the whole coast. #roadtrip #travel',
    locationId: 'algarve',
    locationName: 'Algarve, Portugal',
    hashtags: ['roadtrip', 'travel'],
    tagged: ['theo_wanders'],
    likes: 701,
    createdAt: '2026-12-01T16:05:00.000Z',
  },
  {
    id: '126',
    username: 'alex_travels',
    image: photo('post-morning-market'),
    caption: 'Market breakfast: figs, olives, and the strongest coffee in Europe.',
    locationId: 'lisbon',
    locationName: 'Lisbon, Portugal',
    hashtags: ['lisbon', 'food'],
    tagged: ['lina_bakes'],
    likes: 655,
    gifts: 42,
    createdAt: '2026-11-27T09:32:00.000Z',
  },
  {
    id: '127',
    username: 'alex_travels',
    image: photo('post-mountain-fog'),
    caption: 'Walked into the cloud line and stayed for an hour. #hiking',
    locationId: 'madeira',
    locationName: 'Madeira, Portugal',
    hashtags: ['hiking', 'madeira'],
    tagged: ['jordan_hikes'],
    likes: 1102,
    createdAt: '2026-11-22T11:45:00.000Z',
  },
  {
    id: '128',
    username: 'alex_travels',
    image: photo('post-sunset-rooftop'),
    caption: 'Rooftop, last light, good company. #travel',
    locationId: 'lisbon',
    locationName: 'Lisbon, Portugal',
    hashtags: ['travel', 'sunset'],
    tagged: ['maya.films', 'nora_shoots'],
    likes: 834,
    createdAt: '2026-11-18T19:02:00.000Z',
  },
  {
    id: '201',
    username: 'jordan_hikes',
    image: photo('jordan-summit'),
    caption: 'Started at 4am to catch this. Worth every step. #hiking #madeira',
    locationId: 'madeira',
    locationName: 'Madeira, Portugal',
    hashtags: ['hiking', 'madeira'],
    tagged: ['alex_travels'],
    likes: 512,
    createdAt: '2026-12-07T06:15:00.000Z',
  },
  {
    id: '202',
    username: 'jordan_hikes',
    image: photo('jordan-trail'),
    caption: 'The ridge trail, no one else on it all morning.',
    locationId: 'madeira',
    locationName: 'Madeira, Portugal',
    hashtags: ['trail'],
    tagged: [],
    likes: 288,
    createdAt: '2026-12-02T08:40:00.000Z',
  },
  {
    id: '301',
    username: 'maya.films',
    image: photo('maya-portrait'),
    caption: 'Portrait test with the new lens. #film #portrait',
    locationId: 'lisbon',
    locationName: 'Lisbon, Portugal',
    hashtags: ['film', 'portrait'],
    tagged: ['nora_shoots'],
    likes: 976,
    createdAt: '2026-12-06T14:25:00.000Z',
  },
  {
    id: '302',
    username: 'maya.films',
    image: photo('maya-set'),
    caption: 'Behind the scenes of Friday’s short. #behindthescenes',
    locationId: 'lisbon',
    locationName: 'Lisbon, Portugal',
    hashtags: ['behindthescenes', 'film'],
    tagged: ['alex_travels'],
    likes: 431,
    createdAt: '2026-11-30T17:55:00.000Z',
    // Only accounts on maya.films's Close Friends list see this post.
    audience: 'close_friends',
  },
  {
    id: '401',
    username: 'lina_bakes',
    image: photo('lina-buns'),
    caption: 'Cardamom buns, third try. Finally the crumb is right. #baking',
    locationId: 'lisbon',
    locationName: 'Lisbon, Portugal',
    hashtags: ['baking', 'food'],
    tagged: [],
    likes: 389,
    createdAt: '2026-12-04T10:12:00.000Z',
  },
  {
    id: '403',
    username: 'lina_bakes',
    image: photo('lina-buns'),
    caption: 'A small test batch, only for the people I trust. #baking #closefriends',
    locationId: 'lisbon',
    locationName: 'Lisbon, Portugal',
    hashtags: ['baking', 'closefriends'],
    tagged: [],
    likes: 54,
    createdAt: '2026-12-09T09:40:00.000Z',
    audience: 'close_friends',
  },
  {
    id: '402',
    username: 'theo_wanders',
    image: photo('theo-street'),
    caption: 'Small town, long afternoon. #slowliving',
    locationId: 'evora',
    locationName: 'Évora, Portugal',
    hashtags: ['slowliving'],
    tagged: [],
    likes: 204,
    createdAt: '2026-11-25T15:30:00.000Z',
  },
];

/** Tagged tab: photos other people put Alex in, plus this user when shown. */
export const DEMO_TAGGED_POST_IDS = ['201', '302', '203'];

/**
 * The reels the player can show before the Worker has reel rows. All three use
 * the one bundled clip so playback works offline and on the web build.
 */
export const DEMO_REELS: ProfileReel[] = [
  {
    id: '456',
    username: 'alex_travels',
    image: photo('reel-coast-drive', 720, 1280),
    video: require('@/assets/videos/sample-flower.mp4'),
    caption: 'Six hours of coast road in fifteen seconds. #roadtrip #travel',
    audioId: 'audio-original-alex',
    audioName: 'Original audio · alex_travels',
    effects: ['glitter', 'film-grain'],
    createdAt: '2026-12-09T17:20:00.000Z',
    location: 'Algarve, Portugal',
    tagged: [],
    likes: 4120,
    comments: 128,
    shares: 214,
    views: 12400,
    gifts: 125,
  },
  {
    id: '457',
    username: 'alex_travels',
    image: photo('reel-night-market', 720, 1280),
    video: require('@/assets/videos/sample-flower.mp4'),
    caption: 'Night market in Osaka. Sound on. #osaka #food',
    audioId: 'audio-night-market',
    audioName: 'Night Market · Kaito',
    effects: ['vhs'],
    createdAt: '2026-12-08T20:10:00.000Z',
    location: 'Osaka, Japan',
    tagged: [],
    likes: 2870,
    comments: 94,
    shares: 141,
    views: 8900,
    gifts: 48,
  },
  {
    id: '458',
    username: 'maya.films',
    image: photo('reel-35mm', 720, 1280),
    video: require('@/assets/videos/sample-flower.mp4'),
    caption: 'Loading a roll in the dark. #film #35mm',
    audioId: 'audio-original-maya',
    audioName: 'Original audio · maya.films',
    effects: ['film-grain', 'glitter'],
    createdAt: '2026-12-06T11:40:00.000Z',
    location: '',
    tagged: [],
    likes: 1930,
    comments: 61,
    shares: 88,
    views: 5600,
    gifts: 312,
  },
];

export const DEMO_HIGHLIGHTS: Highlight[] = [
  {
    id: 'travel',
    ownerUsername: 'alex_travels',
    title: 'travel',
    stories: [
      {
        id: 'travel-1',
        image: photo('story-kyoto', 720, 1280),
        createdAt: '2026-12-08T18:00:00.000Z',
        viewers: 312,
      },
      {
        id: 'travel-2',
        image: photo('story-lisbon', 720, 1280),
        createdAt: '2026-12-05T07:00:00.000Z',
        viewers: 288,
      },
      {
        id: 'travel-3',
        image: photo('story-madeira', 720, 1280),
        createdAt: '2026-11-22T11:30:00.000Z',
        viewers: 401,
      },
    ],
  },
  {
    id: 'food',
    ownerUsername: 'alex_travels',
    title: 'food',
    stories: [
      {
        id: 'food-1',
        image: photo('story-market', 720, 1280),
        createdAt: '2026-11-27T09:20:00.000Z',
        viewers: 190,
      },
      {
        id: 'food-2',
        image: photo('story-cafe', 720, 1280),
        createdAt: '2026-11-20T08:10:00.000Z',
        viewers: 156,
      },
    ],
  },
  {
    id: 'friends',
    ownerUsername: 'alex_travels',
    title: 'friends',
    stories: [
      {
        id: 'friends-1',
        image: photo('story-friends', 720, 1280),
        createdAt: '2026-11-18T20:00:00.000Z',
        viewers: 220,
      },
    ],
  },
  {
    id: 'film',
    ownerUsername: 'maya.films',
    title: 'film',
    stories: [
      {
        id: 'film-1',
        image: photo('story-film-set', 720, 1280),
        createdAt: '2026-12-06T14:00:00.000Z',
        viewers: 98,
      },
    ],
  },
];

export const DEMO_COMMENTS: Record<string, PostComment[]> = {
  '123': [
    { id: 'c1', username: 'jordan_hikes', text: 'This light is unreal.', createdAt: '2026-12-08T18:40:00.000Z' },
    { id: 'c2', username: 'maya.films', text: 'Need the recipe for this grade.', createdAt: '2026-12-08T19:02:00.000Z' },
    { id: 'c3', username: 'lina_bakes', text: 'Take me next time.', createdAt: '2026-12-08T20:11:00.000Z' },
  ],
  '124': [{ id: 'c4', username: 'theo_wanders', text: 'Best hour of the day.', createdAt: '2026-12-05T08:00:00.000Z' }],
  '201': [{ id: 'c5', username: 'alex_travels', text: 'That ridge is no joke.', createdAt: '2026-12-07T07:20:00.000Z' }],
};

export const DEMO_SAVED_POST_IDS = ['201', '301', '402', '457'];

export const DEMO_COLLECTIONS: SavedCollection[] = [
  {
    id: 'travel-spots',
    ownerUsername: 'alex_travels',
    name: 'Travel spots',
    cover: photo('collection-travel'),
    postIds: ['201', '402'],
  },
  {
    id: 'film-look',
    ownerUsername: 'alex_travels',
    name: 'Film look',
    cover: photo('collection-film'),
    postIds: ['301', '457'],
  },
];

export const DEMO_ARCHIVE_POSTS: ArchivePost[] = [
  {
    id: 'archive-1',
    username: 'alex_travels',
    image: photo('archive-taxi'),
    caption: 'Wrong airport, right photo. Kept for the story.',
    archivedAt: '2026-11-10T12:00:00.000Z',
  },
  {
    id: 'archive-2',
    username: 'alex_travels',
    image: photo('archive-rain'),
    caption: 'Rainy day in Porto.',
    archivedAt: '2026-11-02T09:15:00.000Z',
  },
];

export const DEMO_ARCHIVE_STORIES: ArchiveStory[] = [
  {
    id: 'archive-story-1',
    username: 'alex_travels',
    image: photo('archive-story-beach', 720, 1280),
    archivedAt: '2026-11-29T17:00:00.000Z',
  },
  {
    id: 'archive-story-2',
    username: 'alex_travels',
    image: photo('archive-story-street', 720, 1280),
    archivedAt: '2026-11-15T20:30:00.000Z',
  },
];

export const DEMO_ACTIVITY: ActivityItem[] = [
  { id: 'act-1', kind: 'like', text: 'You liked a photo by jordan_hikes.', postId: '201', at: '2026-12-08T21:00:00.000Z' },
  { id: 'act-2', kind: 'like', text: 'You liked a photo by maya.films.', postId: '301', at: '2026-12-07T11:30:00.000Z' },
  { id: 'act-3', kind: 'comment', text: 'You commented on jordan_hikes: “That ridge is no joke.”', postId: '201', at: '2026-12-07T07:20:00.000Z' },
  { id: 'act-4', kind: 'history', text: 'You viewed maya.films’s profile.', at: '2026-12-06T16:45:00.000Z' },
  { id: 'act-5', kind: 'history', text: 'You searched for “#kyoto”.', at: '2026-12-04T10:05:00.000Z' },
];

export const DEMO_BLOCKED = ['sam_surfs'];

export const DEMO_HASHTAG_LIBRARY: Record<string, string[]> = {
  kyoto: ['123'],
  japan: ['123'],
  travel: ['123', '125', '128'],
  lisbon: ['124', '126', '128', '301', '302', '401'],
  portugal: ['124'],
  roadtrip: ['125', '456'],
  food: ['126', '401', '457'],
  hiking: ['127', '201'],
  madeira: ['127', '201', '202'],
  sunset: ['128'],
  film: ['301', '302', '458'],
  portrait: ['301'],
  baking: ['401'],
  slowliving: ['402'],
  osaka: ['457'],
};

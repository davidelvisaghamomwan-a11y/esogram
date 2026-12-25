export type EsogramCarouselSlide = {
  image_key?: string | null;
  image_url?: string | null;
  media_type?: string | null;
  poster_key?: string | null;
  poster_url?: string | null;
  thumb_key?: string | null;
  thumb_url?: string | null;
  preview_key?: string | null;
  preview_url?: string | null;
};

export type EsogramAudio = {
  id?: string | null;
  title?: string | null;
  name?: string | null;
  artist?: string | null;
  cover_url?: string | null;
};

export type EsogramPost = {
  id: string;
  user_id: string;
  username: string;
  avatar_key?: string | null;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  is_ai?: number | boolean | null;
  ai_generated?: number | boolean | null;
  image_key?: string | null;
  image_url?: string | null;
  poster_key?: string | null;
  poster_url?: string | null;
  thumb_key?: string | null;
  thumb_url?: string | null;
  preview_key?: string | null;
  preview_url?: string | null;
  low_url?: string | null;
  media_type?: string | null;
  media?: unknown;
  caption?: string | null;
  title?: string | null;
  link_url?: string | null;
  location_id?: string | null;
  location_name?: string | null;
  tags?: string[] | string | null;
  audio?: EsogramAudio | null;
  created_at?: string | null;
  sensitive?: number | boolean | null;
  like_count?: number | null;
  view_count?: number | null;
  liked_by_me?: boolean | number | null;
  saved_by_me?: boolean | number | null;
  comments?: number | null;
  carousel?: EsogramCarouselSlide[] | null;
  tagged_users?: Array<{ username?: string; display_name?: string }> | null;
};

export type EsogramStory = {
  id: string;
  user_id: string;
  username: string;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  media_type?: string | null;
  media_url?: string | null;
  thumbnail_url?: string | null;
  duration?: number | null;
  background_color?: string | null;
  caption?: string | null;
  link_url?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  seen?: boolean | number | null;
  is_ai?: boolean | number | null;
  reaction_count?: number | null;
  viewer_count?: number | null;
};

export type StoryGroup = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  isVerified: boolean;
  items: EsogramStory[];
};

export type EsogramReel = {
  id: string;
  user_id: string;
  username: string;
  display_name?: string | null;
  is_private?: boolean | number | null;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  video_url?: string | null;
  low_url?: string | null;
  poster_url?: string | null;
  caption?: string | null;
  title?: string | null;
  media_type?: string | null;
  audio_id?: string | null;
  audio_name?: string | null;
  audio_artist?: string | null;
  has_music?: boolean | number | null;
  ai_generated?: boolean | number | null;
  created_at?: string | null;
  likes?: number | null;
  comments?: number | null;
  saves?: number | null;
  shares?: number | null;
  views?: number | null;
  liked_by_me?: boolean | number | null;
  saved_by_me?: boolean | number | null;
  comment_preview?: Array<{ username?: string; body?: string; text?: string }> | null;
};

export type EsogramUserSummary = {
  id: string;
  username: string;
  display_name?: string | null;
  name?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
  avatarUrl?: string | null;
  is_verified?: number | boolean | null;
  isVerified?: number | boolean | null;
  is_private?: number | boolean | null;
  isPrivate?: number | boolean | null;
  is_ai?: number | boolean | null;
  is_following?: number | boolean | null;
  is_follower?: number | boolean | null;
};

export type EsogramAudioDetail = {
  id: string;
  name: string;
  artist?: string | null;
  artworkUrl?: string | null;
  duration?: number | null;
  postsCount?: number | null;
  streamUrl?: string | null;
};

export type EsogramProfile = {
  id: string;
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  isVerified?: boolean | number | null;
  isPrivate?: boolean | number | null;
  isFollowing?: boolean | number | null;
  followersCount?: number | null;
  followingCount?: number | null;
  postsCount?: number | null;
};

export type EsogramProfilePostItem = {
  id: string;
  thumbUrl?: string | null;
  type?: string | null;
  carousel?: boolean | null;
  audience?: string | null;
  duration?: number | null;
};

export type EsogramComment = {
  id: string;
  user_id?: string | null;
  username?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  body?: string | null;
  text?: string | null;
  content?: string | null;
  like_count?: number | null;
  likes?: number | null;
  liked_by_me?: boolean | number | null;
  created_at?: string | null;
};

export type EsogramSearchResult = {
  users: EsogramUserSummary[];
  hashtags: string[];
  posts: EsogramPost[];
};

export type NavTab = 'home' | 'explore' | 'reels' | 'profile';

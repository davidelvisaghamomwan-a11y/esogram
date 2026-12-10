/**
 * Video post fixtures and ratio helpers.
 *
 * These values are for the demo and for tests. They follow the Instagram feed
 * rule: the video keeps its own ratio and the card keeps the photo layout.
 *
 *   4:5  portrait  (default feed video)
 *   1:1  square
 *   16:9 landscape (a wide clip is pillarboxed inside the same column)
 *
 * A feed video is capped at 60 seconds. Longer clips get a "Watch more" button
 * that opens the full Reels player.
 */
import type { PostMediaItem } from '@/lib/feed';

export const FEED_VIDEO_MAX_SECONDS = 60;

export type MockFeedVideo = {
  postId: string;
  username: string;
  src: string;
  poster: string;
  width: number;
  height: number;
  durationSeconds: number;
  caption: string;
  audioId?: string;
};

/** A small public sample clip. The Worker serves real files in production. */
const SAMPLE_VIDEO =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

export const MOCK_FEED_VIDEOS: MockFeedVideo[] = [
  {
    postId: 'video-alex-portrait',
    username: 'alex_travels',
    src: SAMPLE_VIDEO,
    poster: 'https://i.pravatar.cc/800?u=video-alex-portrait',
    width: 1080,
    height: 1350,
    durationSeconds: 12,
    caption: 'Sunset over the old town. #lisbon',
    audioId: 'audio-sunset',
  },
  {
    postId: 'video-sam-square',
    username: 'sam_surfs',
    src: SAMPLE_VIDEO,
    poster: 'https://i.pravatar.cc/800?u=video-sam-square',
    width: 1080,
    height: 1080,
    durationSeconds: 8,
    caption: 'One clean wave.',
  },
  {
    postId: 'video-maya-wide',
    username: 'maya.films',
    src: SAMPLE_VIDEO,
    poster: 'https://i.pravatar.cc/800?u=video-maya-wide',
    width: 1920,
    height: 1080,
    durationSeconds: 45,
    caption: 'Behind the scenes of the new short.',
  },
  {
    postId: 'video-long',
    username: 'theo_wanders',
    src: SAMPLE_VIDEO,
    poster: 'https://i.pravatar.cc/800?u=video-long',
    width: 1080,
    height: 1350,
    durationSeconds: 92,
    caption: 'The full walk. 90 seconds.',
  },
];

/** The width / height ratio, clamped so a bad file cannot break the card. */
export function videoAspect(width?: number, height?: number): number {
  if (!width || !height || width <= 0 || height <= 0) return 4 / 5;
  const ratio = width / height;
  if (ratio >= 1.5) return 16 / 9;
  if (ratio > 1.05) return 1;
  if (ratio < 0.72) return 3 / 4;
  return 4 / 5;
}

/** 12 -> "0:12"; 92 -> "1:32". */
export function formatVideoTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/** True when the clip is longer than a feed post may play. */
export function needsWatchMore(durationSeconds: number): boolean {
  return durationSeconds > FEED_VIDEO_MAX_SECONDS;
}

/** POST /posts/:id/view reports a real view after 3 seconds of playback. */
export function isRealView(secondsWatched: number): boolean {
  return secondsWatched >= 3;
}

/**
 * Data Saver asks for a smaller source. The Worker can return `?quality=480`.
 * A source without the parameter is used unchanged.
 */
export function withQuality(uri: string, dataSaver: boolean): string {
  if (!dataSaver || !uri.startsWith('http')) return uri;
  if (uri.includes('quality=')) return uri;
  return `${uri}${uri.includes('?') ? '&' : '?'}quality=480`;
}

/** Turns a fixture into the media shape the feed renders. */
export function toVideoMedia(item: MockFeedVideo): PostMediaItem {
  return {
    id: `${item.postId}-media`,
    type: 'video',
    url: item.src,
    thumbnail: { uri: item.poster },
    width: item.width,
    height: item.height,
    duration: item.durationSeconds,
  };
}

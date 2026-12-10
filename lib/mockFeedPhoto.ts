/**
 * Photo post fixtures and pure helpers.
 *
 * Shapes follow `FeedPost`: one photo is a single card; two or more is a
 * carousel. Alt text is part of the media item, so a screen can show it without
 * a second request.
 *
 * The positions below are demo tag positions. The real API sends x/y in 0–1
 * space; `tagPosition` converts either a point or an index into a safe spot.
 */
import type { FeedPost, PostMediaItem } from '@/lib/feed';

export type MockFeedPhoto = {
  postId: string;
  username: string;
  src: string;
  width: number;
  height: number;
  altText: string;
  caption: string;
  taggedUsers?: string[];
};

const portrait = (id: string): PostMediaItem => ({
  id,
  type: 'image',
  url: `https://picsum.photos/seed/${id}/1080/1350`,
  width: 1080,
  height: 1350,
  altText: 'A quiet street with warm light on the walls.',
});

const square = (id: string): PostMediaItem => ({
  id,
  type: 'image',
  url: `https://picsum.photos/seed/${id}/1080/1080`,
  width: 1080,
  height: 1080,
  altText: 'A person sitting by an airplane window at sunset.',
});

export const MOCK_FEED_PHOTOS: FeedPost[] = [
  {
    id: 'photo-single',
    author: {
      id: 'user-alex',
      username: 'alex_travels',
      avatar: 'https://i.pravatar.cc/120?u=alex_travels',
    },
    media: [portrait('photo-single')],
    caption: 'A slow morning in Lisbon. #lisbon #travel',
    tags: ['lisbon', 'travel'],
    taggedUsers: ['maya.films'],
    createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    likes: 128,
    likedByMe: false,
    savedByMe: false,
    comments: [],
    location: 'Lisbon, Portugal',
    locationId: 'lisbon',
  },
  {
    id: 'photo-carousel',
    author: {
      id: 'user-maya',
      username: 'maya.films',
      avatar: 'https://i.pravatar.cc/120?u=maya.films',
    },
    media: [square('photo-carousel-1'), portrait('photo-carousel-2'), square('photo-carousel-3')],
    caption: 'Three frames from the same roll. Swipe.',
    tags: ['film'],
    taggedUsers: ['alex_travels', 'sam_surfs'],
    createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
    likes: 412,
    likedByMe: true,
    savedByMe: false,
    comments: [],
  },
];

/** A safe tag spot, from an API point or from the chip's index. */
export function tagPosition(
  point: { x?: number; y?: number } | undefined,
  index: number
): { left: `${number}%`; top: `${number}%` } {
  const fallback = [
    { x: 0.22, y: 0.24 },
    { x: 0.62, y: 0.42 },
    { x: 0.32, y: 0.64 },
    { x: 0.7, y: 0.76 },
  ][index % 4];
  const x = Math.min(0.85, Math.max(0.08, point?.x ?? fallback.x));
  const y = Math.min(0.85, Math.max(0.1, point?.y ?? fallback.y));
  return { left: `${Math.round(x * 100)}%` as `${number}%`, top: `${Math.round(y * 100)}%` as `${number}%` };
}

/** The counter text: "1/4". */
export function carouselCounter(index: number, total: number): string {
  return `${Math.min(total, Math.max(1, index + 1))}/${total}`;
}

/** 4:5 for a portrait file, 1:1 for a square file, clamped like the feed. */
export function photoAspect(width?: number, height?: number): number {
  if (!width || !height) return 1;
  return Math.min(1.25, Math.max(0.8, width / height));
}

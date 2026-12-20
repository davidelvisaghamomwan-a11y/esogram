/**
 * Caption parsing.
 *
 * A caption is plain text with `#hashtags` and `@mentions` inside it. Instagram
 * colours only those words blue and makes them links, so the feed splits the
 * text into pieces instead of styling the whole caption.
 */
import { hashtagPattern, mentionPattern } from './textLimits';

export type CaptionSegment = {
  type: 'text' | 'hashtag' | 'mention';
  /** The word itself, with or without its # or @. */
  value: string;
  key: string;
};

const TOKEN = new RegExp(`${hashtagPattern.source}|${mentionPattern.source}`, 'gu');

/** Splits a caption into plain text, hashtags and mentions. */
export function parseCaption(caption: string): CaptionSegment[] {
  const segments: CaptionSegment[] = [];
  let lastIndex = 0;

  // `matchAll` keeps the order and gives us indexes for the plain text.
  for (const found of caption.matchAll(TOKEN)) {
    const index = found.index ?? 0;
    if (index > lastIndex) {
      segments.push({
        type: 'text',
        value: caption.slice(lastIndex, index),
        key: `text-${lastIndex}`,
      });
    }
    const raw = found[0];
    segments.push({
      type: raw.startsWith('#') ? 'hashtag' : 'mention',
      value: raw.slice(1),
      key: `${raw.startsWith('#') ? 'tag' : 'mention'}-${index}`,
    });
    lastIndex = index + raw.length;
  }

  if (lastIndex < caption.length) {
    segments.push({ type: 'text', value: caption.slice(lastIndex), key: `text-${lastIndex}` });
  }

  return segments;
}

/** Route for a hashtag, and for a mention. */
export function hashtagRoute(tag: string): string {
  return `/explore/tags/${encodeURIComponent(tag)}`;
}

export function mentionRoute(username: string): string {
  return `/profile/${encodeURIComponent(username)}`;
}

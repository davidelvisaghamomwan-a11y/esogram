import { parseCaption } from '@/lib/postText';

export function parseHashtags(caption: string) {
  const parts = parseCaption(caption);
  const hashtags = [...new Set(parts.filter((part) => part.type === 'hashtag').map((part) => part.value.toLowerCase()))];
  return { parts, hashtags };
}

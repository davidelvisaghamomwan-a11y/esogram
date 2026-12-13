import { parseCaption } from '@/lib/postText';

export function parseCaptionMentions(caption: string) {
  const parts = parseCaption(caption);
  const mentionedUsernames = [...new Set(parts.filter((part) => part.type === 'mention').map((part) => part.value.toLowerCase()))];
  return { parts, mentionedUsernames };
}

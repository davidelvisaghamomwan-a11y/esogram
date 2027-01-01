/**
 * Bulk auto-scheduler helper for AI characters.
 *
 * Spreads a batch of uploaded photos/videos evenly across active AI
 * characters without manual per-post date picking. Any item without a custom
 * caption receives a short fallback caption based on the character's name/bio.
 */
export type BulkCharacterTarget = {
  id: string;
  name: string;
  bio?: string | null;
};

export type BulkMediaItem = {
  mediaKey: string;
  mediaType: 'image' | 'video';
  caption?: string;
};

export type BulkScheduledPost = {
  characterId: string;
  mediaKey: string;
  mediaKeys?: string[];
  mediaType: 'image' | 'video';
  body: string;
  scheduledAt: string;
  isCarousel?: boolean;
};

export type BulkCarouselGroup = {
  mediaKeys: string[];
  caption?: string;
};

const FALLBACK_PROMPTS = [
  'New drop — what do you think?',
  'Pick your favorite vibe below.',
  'Rate this 1–10 in the comments.',
  'Checking in with you today.',
  'Saving this moment for the feed.',
];

/** Minimum offset before the first scheduled post so it is strictly in the future
 *  by the time the Worker validates `date.getTime() <= Date.parse(now())`. */
const START_BUFFER_MS = 5 * 60 * 1000;

function buildAutoCaption(character: BulkCharacterTarget, index: number): string {
  const prompt = FALLBACK_PROMPTS[index % FALLBACK_PROMPTS.length];
  return character.name ? `${prompt} — ${character.name}` : prompt;
}

/**
 * Distribute `items` round-robin across `characters`, advancing each
 * character's next publish time by `intervalHours` (default 48h / 2 days).
 */
export function buildBulkSchedule(
  characters: BulkCharacterTarget[],
  items: BulkMediaItem[],
  options: { startAt?: Date; intervalHours?: number } = {},
): BulkScheduledPost[] {
  const validChars = characters.filter((c) => Boolean(c.id));
  if (!validChars.length || !items.length) return [];

  const startMs = (options.startAt ?? new Date()).getTime() + START_BUFFER_MS;
  const intervalMs = Math.max(1, options.intervalHours ?? 48) * 60 * 60 * 1000;
  const perCharCount = new Map<string, number>();

  return items.map((item, idx) => {
    const character = validChars[idx % validChars.length];
    const slot = perCharCount.get(character.id) ?? 0;
    perCharCount.set(character.id, slot + 1);
    const scheduledMs = startMs + slot * intervalMs + (idx % validChars.length) * 10 * 60 * 1000;
    const custom = item.caption?.trim();
    return {
      characterId: character.id,
      mediaKey: item.mediaKey,
      mediaType: item.mediaType,
      body: custom && custom.length > 0 ? custom : buildAutoCaption(character, idx),
      scheduledAt: new Date(scheduledMs).toISOString(),
    };
  });
}

/**
 * Groups picked images into carousels of up to `maxPerCarousel` photos each,
 * spreading the carousel posts evenly across `characters` with auto captions.
 * Only images are grouped; videos are excluded from carousels.
 */
export function buildBulkCarouselSchedule(
  characters: BulkCharacterTarget[],
  groups: BulkCarouselGroup[],
  options: { startAt?: Date; intervalHours?: number } = {},
): BulkScheduledPost[] {
  const validChars = characters.filter((c) => Boolean(c.id));
  if (!validChars.length || !groups.length) return [];

  const startMs = (options.startAt ?? new Date()).getTime() + START_BUFFER_MS;
  const intervalMs = Math.max(1, options.intervalHours ?? 48) * 60 * 60 * 1000;
  const perCharCount = new Map<string, number>();

  return groups.map((group, idx) => {
    const character = validChars[idx % validChars.length];
    const slot = perCharCount.get(character.id) ?? 0;
    perCharCount.set(character.id, slot + 1);
    const scheduledMs = startMs + slot * intervalMs + (idx % validChars.length) * 10 * 60 * 1000;
    const custom = group.caption?.trim();
    return {
      characterId: character.id,
      mediaKey: group.mediaKeys[0] ?? '',
      mediaKeys: group.mediaKeys,
      mediaType: 'image',
      body: custom && custom.length > 0 ? custom : buildAutoCaption(character, idx),
      scheduledAt: new Date(scheduledMs).toISOString(),
      isCarousel: group.mediaKeys.length > 1,
    };
  });
}

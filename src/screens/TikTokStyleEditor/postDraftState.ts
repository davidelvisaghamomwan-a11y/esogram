import type { PostAudience } from '@/lib/api';

export type PostPrivacy = 'everyone' | 'friends' | 'only_me' | 'subscribers' | 'followers_only' | 'close_friends';
export type ShareTarget = 'whatsapp' | 'instagram' | 'copy_link';
export type PostTag = { username: string; x: number; y: number };

export interface PostDraftState {
  mediaItems: { uri: string; type: 'image' | 'video'; coverUri?: string }[];
  title: string;
  description: string;
  location: string | null;
  linkUrl: string | null;
  linkedPostId: string | null;
  linkedPostLabel: string | null;
  taggedUsers: PostTag[];
  scheduledAt: string | null;
  privacy: PostPrivacy;
  allowComments: boolean;
  allowReuse: boolean;
  contentDisclosure: { ownBrand: boolean; brandedContent: boolean; aiGenerated: boolean };
  moreOptions: { saveToDevice: boolean; highQualityUpload: boolean };
  shareTo: ShareTarget | null;
}

export type PostDetails = Pick<PostDraftState, 'title' | 'linkUrl' | 'linkedPostId' | 'linkedPostLabel' | 'taggedUsers' | 'scheduledAt' | 'moreOptions' | 'shareTo'>;
export const DEFAULT_POST_DETAILS: PostDetails = {
  title: '', linkUrl: null, linkedPostId: null, linkedPostLabel: null, taggedUsers: [], scheduledAt: null,
  moreOptions: { saveToDevice: false, highQualityUpload: false }, shareTo: null,
};

/** Ignore the retired title while keeping other settings from older drafts. */
export function restorePostDetails(details?: Partial<PostDetails>): PostDetails {
  const taggedUsers = Array.isArray(details?.taggedUsers)
    ? details!.taggedUsers
        .filter((tag) => tag && typeof tag.username === 'string' && tag.username.trim())
        .map((tag) => ({
          username: tag.username.trim().replace(/^@/, ''),
          x: Number.isFinite(Number(tag.x)) ? Math.max(0.08, Math.min(0.92, Number(tag.x))) : 0.5,
          y: Number.isFinite(Number(tag.y)) ? Math.max(0.08, Math.min(0.92, Number(tag.y))) : 0.5,
        }))
    : [];
  const scheduledAt = typeof details?.scheduledAt === 'string' && Number.isFinite(new Date(details.scheduledAt).getTime())
    ? details.scheduledAt : null;
  const linkedPostId = typeof details?.linkedPostId === 'string' && details.linkedPostId.trim() ? details.linkedPostId.trim() : null;
  const linkedPostLabel = linkedPostId && typeof details?.linkedPostLabel === 'string' && details.linkedPostLabel.trim()
    ? details.linkedPostLabel.trim() : null;
  return { ...DEFAULT_POST_DETAILS, ...details, title: '', taggedUsers, scheduledAt, linkedPostId, linkedPostLabel };
}

export function draftAudience(audience: PostAudience): PostPrivacy {
  return audience.toLowerCase() as PostPrivacy;
}

export function parsePostLink(value: string): string | null {
  if (!value.trim() || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password && url.href.length <= 2048
      ? url.href : null;
  } catch { return null; }
}

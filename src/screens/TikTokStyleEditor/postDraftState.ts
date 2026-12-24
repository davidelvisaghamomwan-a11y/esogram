import type { PostAudience } from '@/lib/api';

export type PostPrivacy = 'everyone' | 'friends' | 'only_me' | 'subscribers' | 'followers_only' | 'close_friends';
export type ShareTarget = 'whatsapp' | 'instagram' | 'copy_link';

export interface PostDraftState {
  mediaItems: { uri: string; type: 'image' | 'video'; coverUri?: string }[];
  title: string;
  description: string;
  location: string | null;
  linkUrl: string | null;
  privacy: PostPrivacy;
  allowComments: boolean;
  allowReuse: boolean;
  contentDisclosure: { ownBrand: boolean; brandedContent: boolean; aiGenerated: boolean };
  moreOptions: { saveToDevice: boolean; highQualityUpload: boolean };
  shareTo: ShareTarget | null;
}

export type PostDetails = Pick<PostDraftState, 'title' | 'linkUrl' | 'moreOptions' | 'shareTo'>;
export const DEFAULT_POST_DETAILS: PostDetails = {
  title: '', linkUrl: null, moreOptions: { saveToDevice: false, highQualityUpload: false }, shareTo: null,
};

/** Ignore the retired title while keeping other settings from older drafts. */
export function restorePostDetails(details?: Partial<PostDetails>): PostDetails {
  return { ...DEFAULT_POST_DETAILS, ...details, title: '' };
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

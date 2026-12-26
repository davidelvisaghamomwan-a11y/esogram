import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest, isApiConfigured, type PostAudience } from './api';

export type ContentDisclosure = 'none' | 'own_brand' | 'third_party';

export type PostPrivacySettings = {
  audience: PostAudience;
  allowComments: boolean;
  allowReuse: boolean;
  contentDisclosure: ContentDisclosure;
  aiGenerated: boolean;
  subscriberPreviewSeconds: number;
};

export const DEFAULT_POST_PRIVACY: PostPrivacySettings = {
  audience: 'EVERYONE',
  allowComments: true,
  allowReuse: false,
  contentDisclosure: 'none',
  aiGenerated: false,
  subscriberPreviewSeconds: 0,
};

const STORAGE_KEY = 'esogram.postPrivacyDefaults.v1';

export function normalizeContentDisclosure(value: unknown): ContentDisclosure {
  return value === 'own_brand' || value === 'third_party' ? value : 'none';
}

export function normalizePostPrivacy(value: Partial<PostPrivacySettings> | null | undefined): PostPrivacySettings {
  const raw = value ?? {};
  const audience = raw.audience === 'FRIENDS' || raw.audience === 'SUBSCRIBERS' || raw.audience === 'ONLY_ME' || raw.audience === 'EVERYONE'
    ? raw.audience
    : raw.audience === 'FOLLOWERS_ONLY' ? 'FRIENDS' : raw.audience === 'CLOSE_FRIENDS' ? 'ONLY_ME' : 'EVERYONE';
  return {
    audience,
    allowComments: raw.allowComments !== false,
    allowReuse: raw.allowReuse === true,
    contentDisclosure: normalizeContentDisclosure(raw.contentDisclosure),
    aiGenerated: raw.aiGenerated === true,
    subscriberPreviewSeconds: Math.max(0, Math.min(60, Math.round(Number(raw.subscriberPreviewSeconds ?? 0) || 0))),
  };
}

/** Labels shown on a published post for disclosure and AI content. */
export function postPrivacyLabels(input: {
  contentDisclosure?: string | null;
  aiGenerated?: boolean | number | null;
}): string[] {
  const labels: string[] = [];
  const disclosure = normalizeContentDisclosure(input.contentDisclosure);
  if (disclosure === 'own_brand') labels.push('Paid partnership');
  if (disclosure === 'third_party') labels.push('Promotional content');
  if (input.aiGenerated === true || Number(input.aiGenerated ?? 0) === 1) labels.push('AI-generated');
  return labels;
}

export async function loadRememberedPrivacy(): Promise<PostPrivacySettings | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PostPrivacySettings>;
    // Comments are on for every new post unless the user turns them off on that post.
    return normalizePostPrivacy({ ...parsed, allowComments: true });
  } catch {
    return null;
  }
}

/**
 * Remember the last used audience and reuse choice. The comment choice is not
 * remembered: every new post starts with comments allowed, and the owner turns
 * them off on that post when they want to.
 */
export async function rememberPrivacy(patch: Partial<PostPrivacySettings>): Promise<void> {
  try {
    const previous = (await loadRememberedPrivacy()) ?? DEFAULT_POST_PRIVACY;
    const next = normalizePostPrivacy({
      audience: patch.audience ?? previous.audience,
      allowReuse: patch.allowReuse ?? previous.allowReuse,
    });
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
      audience: next.audience,
      allowReuse: next.allowReuse,
    }));
  } catch {
    // Remembering defaults must never block a choice.
  }
}

export type MutualFriend = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  isVerified: boolean;
};

export async function fetchMutualFriends(username: string): Promise<{ count: number; users: MutualFriend[] }> {
  if (!isApiConfigured || !username) return { count: 0, users: [] };
  const data = await apiRequest<{ count?: number; users?: Array<Record<string, unknown>> }>(
    `/api/users/${encodeURIComponent(username)}/mutual`
  );
  const users = (data.users ?? []).map((row) => ({
    id: String(row.id ?? row.user_id ?? row.username ?? ''),
    username: String(row.username ?? ''),
    displayName: String(row.display_name ?? row.displayName ?? row.username ?? ''),
    avatarUrl: String(row.avatar_url ?? row.avatarUrl ?? ''),
    isVerified: Boolean(row.is_verified ?? row.isVerified),
  })).filter((row) => row.username);
  return { count: Math.max(users.length, Number(data.count ?? 0) || 0), users };
}

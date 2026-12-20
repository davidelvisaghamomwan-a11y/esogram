import { apiRequest } from '@/lib/api';
import { Platform } from 'react-native';
import type { PickedMedia } from '@/lib/uploads';

export type AiCharacter = { id: string; handle: string; name: string; bio: string; avatar_url?: string | null };
export type ManagedAiCharacter = AiCharacter & {
  active: 0 | 1; post_count?: number;
  instagram_username?: string | null; instagram_auto_sync?: number | boolean;
  instagram_connected_at?: string | null; instagram_checked_at?: string | null;
  instagram_last_synced_at?: string | null; instagram_last_error?: string | null;
};
export type InstagramSyncResult = { ok: boolean; characterId: string; username: string; imported: number; skipped: number; failed: number };
export type AiCharacterReply = {
  id: string; post_id: string; character_id: string; body: string; created_at: string;
  author_name: string; author_handle?: string; author_avatar_url?: string | null;
};
export type AiCharacterEntry = {
  id: string; character_id: string; author_name: string; body: string; created_at: string; media_url?: string | null; media_urls?: string[]; media_type?: 'image' | 'video';
  audio_id?: string | null; audio_name?: string | null; audio_artist?: string | null;
  poster_url?: string | null; source?: string | null; source_url?: string | null; published_at?: string | null;
  like_count?: number; liked_by_me?: boolean | number; saved_by_me?: boolean | number;
  /** The comments the other characters left on this post. */
  replies?: AiCharacterReply[]; reply_count?: number;
};
export type ScheduledAiPost = {
  id: string; character_id: string; author_name: string; body: string; media_type: 'image' | 'video';
  media_count: number; scheduled_at: string; created_at: string; character_active: number;
};
export type InstagramImportUnavailable = { shortcode: string; kind: string; reason: string; url?: string | null };
export type InstagramImportProfile = {
  username: string; fullName?: string | null; bio?: string | null; externalUrl?: string | null; avatar?: string | null;
  followers?: number; following?: number; isVerified?: boolean; hasReels?: boolean;
};
export type InstagramImportJob = {
  id: string; characterId: string; username: string; status: 'running' | 'completed' | 'failed'; done?: boolean; page: number;
  avatarImported: boolean; seen: number; imported: number; photos: number; videos: number; reels: number; carousels: number;
  skipped: number; failed: number; unavailable: InstagramImportUnavailable[]; resolverError?: string | null; lastError?: string | null;
  profile?: InstagramImportProfile;
};

const adminPath = '/api/admin/ai-characters';
const publicPosts = '/api/ai/character-posts';
const adminPosts = '/api/admin/ai-character-posts';

function write<T>(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: object, timeout?: number) {
  return apiRequest<T>(path, { method, body: body && JSON.stringify(body) }, timeout);
}

async function withPhoto<T>(path: string, fields: Record<string, string>, photos: PickedMedia[] = [], video?: PickedMedia | null) {
  if (!photos.length && !video) return write<T>(path, 'POST', fields);
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  for (const [field, media] of [...photos.map((photo) => ['photo', photo] as const), ...(video ? [['video', video] as const] : [])]) {
    if (Platform.OS === 'web') {
      const response = await fetch(media.uri);
      if (!response.ok) throw new Error('Could not read the selected file.');
      form.append(field, await response.blob(), media.fileName);
    } else {
      form.append(field, { uri: media.uri, name: media.fileName, type: media.mimeType } as unknown as Blob);
    }
  }
  return apiRequest<T>(path, { method: 'POST', body: form }, 120000);
}

export const aiCharacters = {
  list: () => apiRequest<{ characters: AiCharacter[] }>('/api/ai/characters'),
  /** One character as the profile screen needs it: the person and their photos. */
  profile: async (handle: string) => {
    const { characters } = await aiCharacters.list();
    const wanted = handle.replace(/^@/, '').toLowerCase();
    const character = (characters ?? []).find((item) => item.handle?.toLowerCase() === wanted);
    if (!character) throw new Error('This profile is not available.');
    const page = await apiRequest<{ posts: AiCharacterEntry[]; next: string | null }>(
      `${publicPosts}?character=${encodeURIComponent(character.id)}&before=`
    );
    return { character, posts: (page.posts ?? []).filter((post) => post.media_url || post.media_urls?.length) };
  },
  manage: () => apiRequest<{ characters: ManagedAiCharacter[]; is_admin?: boolean }>(adminPath),
  posts: (character?: string, before?: string) => apiRequest<{ posts: AiCharacterEntry[]; next: string | null }>(
    `${publicPosts}?character=${encodeURIComponent(character ?? '')}&before=${encodeURIComponent(before ?? '')}`
  ),
  replies: (post: string) => apiRequest<{ replies: AiCharacterEntry[] }>(`${publicPosts}/${encodeURIComponent(post)}/replies`),
  /** Send a direct message to one character and get its reply. */
  chat: (character: string, message: string, history: { role: 'user' | 'assistant'; content: string }[] = []) =>
    write<{ reply: string }>(`/api/ai/characters/${encodeURIComponent(character)}/chat`, 'POST', { message, history }, 60000),
  draft: (input: { kind: 'bio' | 'post' | 'reply'; brief: string; name?: string; characterId?: string; postId?: string }) =>
    write<{ draft: string }>(`${adminPath}/draft`, 'POST', input, 60000),
  create: (input: { handle: string; name: string; bio: string }, photo?: PickedMedia | null) => withPhoto<{ character: ManagedAiCharacter }>(adminPath, input, photo ? [photo] : []),
  startInstagramImport: (profileUrl: string, ownershipConfirmed: boolean) =>
    write<{ job: InstagramImportJob; character: ManagedAiCharacter; profile: InstagramImportProfile; resolver: { serpApi: boolean; apify: boolean } }>(
      `${adminPath}/import-instagram`, 'POST', { profileUrl, ownershipConfirmed }, 300000
    ),
  instagramImportStep: (jobId: string) =>
    write<{ job: InstagramImportJob }>(`${adminPath}/import-instagram/${encodeURIComponent(jobId)}/step`, 'POST', {}, 120000),
  /** Connect a character to a public Instagram profile for automatic new-post import. */
  connectInstagram: (character: string, profileUrl: string, ownershipConfirmed: boolean) =>
    write<{ ok: boolean; character: ManagedAiCharacter; profile: InstagramImportProfile }>(
      `${adminPath}/${encodeURIComponent(character)}/instagram`, 'POST', { profileUrl, ownershipConfirmed }, 60000
    ),
  disconnectInstagram: (character: string) =>
    write<{ ok: boolean }>(`${adminPath}/${encodeURIComponent(character)}/instagram`, 'DELETE'),
  /** Check the connected profile now and import its new public posts. */
  syncInstagram: (character: string) =>
    write<InstagramSyncResult>(`${adminPath}/${encodeURIComponent(character)}/instagram/sync`, 'POST', {}, 180000),
  setActive: (character: string, active: boolean) => write(`${adminPath}/${encodeURIComponent(character)}`, 'PATCH', { active }),
  remove: (character: string) => write<{ ok: boolean; deleted: string }>(`${adminPath}/${encodeURIComponent(character)}`, 'DELETE'),
  publish: (character: string, body: string, photos: PickedMedia[] = [], video?: PickedMedia | null, scheduledAt?: string, soundtrack?: { audioId: string; audioName: string; audioArtist: string }) =>
    withPhoto<{ id: string; scheduled_at?: string }>(`${adminPath}/${encodeURIComponent(character)}/posts`, { body, ...(scheduledAt ? { scheduledAt } : {}), ...soundtrack }, photos, video),
  generateAndSchedule: (character: string, body: string, prompt: string, scheduledAt: string) =>
    write<{ id: string; scheduled_at: string; media_type: 'image' }>(`${adminPath}/${encodeURIComponent(character)}/generate-and-schedule`, 'POST', { body, prompt, scheduledAt }, 180000),
  scheduled: (after?: string) => apiRequest<{ posts: ScheduledAiPost[]; next: string | null }>(
    `/api/admin/ai-character-scheduled-posts${after ? `?after=${encodeURIComponent(after)}` : ''}`
  ),
  cancelScheduled: (post: string) => write(`/api/admin/ai-character-scheduled-posts/${encodeURIComponent(post)}`, 'DELETE'),
  reply: (post: string, characterId: string, body: string) => write(`${adminPosts}/${encodeURIComponent(post)}/replies`, 'POST', { characterId, body }),
  removePost: (post: string) => write(`${adminPosts}/${encodeURIComponent(post)}`, 'DELETE'),
  removeReply: (reply: string) => write(`/api/admin/ai-character-replies/${encodeURIComponent(reply)}`, 'DELETE'),
};

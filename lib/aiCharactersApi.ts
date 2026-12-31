import { apiRequest, getTwoFactorDeviceToken } from '@/lib/api';
import { loadSession } from '@/lib/session';
import { API_BASE_URL as API_BASE } from '@/lib/config';
import { DEFAULT_QUALITY, optimizeMedia } from '@/lib/media/optimize';
import { rememberCharacterDirectory } from '@/lib/profileCache';
import { Platform } from 'react-native';
import { uploadAiMedia, type PickedMedia } from '@/lib/uploads';

export type AiCharacter = { id: string; handle: string; name: string; bio: string; avatar_url?: string | null };
export type AiAdminFollowCheck = {
  admin: { id: string; username: string } | null;
  total: number;
  following: number;
  missing: { id: string; handle: string; name: string; blocked: 0 | 1 }[];
};
export type CommentFrequency = 'low' | 'medium' | 'high';
export type CharacterComment = { id: string; post_id: string; body: string; created_at: string };
export type ManagedAiCharacter = AiCharacter & {
  active: 0 | 1; post_count?: number;
  comment_frequency?: CommentFrequency; commenting_paused?: boolean;
  ai_following?: number; ai_auto_follow?: number;
  instagram_progress?: number | null; instagram_initial_count?: number | null; instagram_new_count?: number; instagram_next_sync?: string | null;
  instagram_username?: string | null; instagram_auto_sync?: number | boolean;
  instagram_connected_at?: string | null; instagram_checked_at?: string | null;
  instagram_last_synced_at?: string | null; instagram_last_error?: string | null;
};
export type InstagramSyncResult = { ok: boolean; characterId: string; username: string; imported: number; skipped: number; failed: number };
export type HighlightAdminItem = {
  id: string; story_id: string; instagram_item_id?: string | null; media_type: 'image' | 'video';
  media_url: string | null; video_url?: string | null; thumbnail_url: string | null;
  source_date?: string | null; date_label: string; position?: number | null; status: 'Active' | 'Unknown date';
};
export type HighlightAdminEntry = {
  id: string; instagram_highlight_id?: string | null; instagram_username?: string | null; title: string;
  cover_url: string | null; item_count: number; held_count: number;
  oldest_date?: string | null; newest_date?: string | null; oldest_label?: string | null; newest_label?: string | null;
  status: 'Active' | 'Paused' | 'Unknown date' | 'Empty'; paused: boolean; source?: string | null;
  created_at?: string; last_synced_at?: string | null; items: HighlightAdminItem[];
};
export type HighlightAdminCharacter = {
  id: string; handle: string; name: string; active: number; instagram_username?: string | null;
  last_checked?: string | null; next_check?: string | null; last_new: number;
  status: 'ok' | 'failed' | 'never' | string; error?: string | null; fail_count?: number; removed_pre_2026?: number;
  highlights: HighlightAdminEntry[];
};
export type HighlightCheckResult = {
  ok: boolean; skipped?: boolean; reason?: string; characterId: string; username?: string;
  newItems: number; newHighlights?: number; removedItems?: number; removedPre2026?: number;
  heldItems?: number; error?: string; checkedAt?: string; nextCheckAt?: string; status?: string;
};
export type AiCharacterReply = {
  id: string; post_id: string; character_id: string; body: string; parent_id?: string | null; created_at: string;
  author_name: string; author_handle?: string; author_avatar_url?: string | null;
};
export type AiCharacterEntry = {
  id: string; character_id: string; author_name: string; body: string; created_at: string; media_url?: string | null; media_urls?: string[]; media_type?: 'image' | 'video';
  audio_id?: string | null; audio_name?: string | null; audio_artist?: string | null;
  poster_url?: string | null;
  /** 320 px thumbnail (always present for new photos and videos). */
  thumbnail_url?: string | null;
  thumb_url?: string | null;
  thumb_urls?: Array<string | null>;
  /** 1080 px preview; for a video it is the poster frame. */
  preview_url?: string | null;
  preview_urls?: Array<string | null>;
  /** Smaller H.264 copy for slow networks and Data Saver. */
  low_url?: string | null;
  /** Every stored video quality, high first. */
  qualities?: Array<{ quality: string; label?: string; url: string; mime_type?: string }>;
  media_metadata?: Record<string, unknown> | null;
  source?: string | null; source_url?: string | null; published_at?: string | null;
  like_count?: number; liked_by_me?: boolean | number; saved_by_me?: boolean | number;
  /** The comments the other characters left on this post. */
  replies?: AiCharacterReply[]; reply_count?: number;
};
export type AiPostFolder = { letter: string; character_count: number; post_count: number };
export type AiPostFolderCharacter = Pick<ManagedAiCharacter, 'id' | 'name' | 'handle' | 'active' | 'avatar_url'> & {
  letter: string; post_count: number; last_post_at: string | null;
};
export type AiPostFilter = 'all' | 'photos' | 'videos' | 'scheduled' | 'paused';
export type AiManagedPost = Pick<AiCharacterEntry, 'id' | 'character_id' | 'author_name' | 'body' | 'created_at' | 'media_type'> & {
  character_active: number; scheduled_at: string | null;
  thumbnail_path: string | null; duration_ms: number | null;
};
export type AiManagedPostDetail = Omit<AiManagedPost, 'thumbnail_path' | 'duration_ms'> & { media_paths: string[] };
export type AiManagedPostPage = { character: AiPostFolderCharacter | null; posts: AiManagedPost[]; next: string | null };
export type ScheduledAiPost = {
  id: string; character_id: string; author_name: string; author_handle?: string | null; body: string; media_type: 'image' | 'video';
  media_count: number; scheduled_at: string; scheduled_date?: string; created_at: string; character_active: number;
};
export type ScheduledAiFolderCharacter = {
  id: string; name: string; handle: string; active: number; letter: string; post_count: number; posts: ScheduledAiPost[];
};
export type ScheduledAiFolder = {
  letter: string; character_count: number; post_count: number; characters: ScheduledAiFolderCharacter[];
};
export type InstagramImportUnavailable = { shortcode: string; kind: string; reason: string; url?: string | null };
export type GoogleDriveFolder = { id: string; name: string; mimeType: 'application/vnd.google-apps.folder'; parents?: string[] };
export type GoogleDriveFile = { id: string; name: string; mimeType: string; size?: string; thumbnailLink?: string; webViewLink?: string; modifiedTime?: string; parents?: string[]; imageMediaMetadata?: { width?: number; height?: number }; videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string } };
export type GoogleDriveConnection = { connected: boolean; email: string | null; connectedAt: string | null };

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
  list: async () => {
    const result = await apiRequest<{ characters: AiCharacter[] }>('/api/ai/characters');
    // Cache the avatar, name and bio of every character for an instant profile header.
    rememberCharacterDirectory(result.characters ?? []);
    return result;
  },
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
  postFolders: () => apiRequest<{ folders: AiPostFolder[] }>('/api/admin/ai-character-post-folders'),
  postFolderCharacters: (query: { letter: string } | { q: string }) =>
    apiRequest<{ characters: AiPostFolderCharacter[] }>(`/api/admin/ai-character-post-folders?${new URLSearchParams(query)}`),
  managedPosts: (character: string, filter: AiPostFilter, before?: string) =>
    apiRequest<AiManagedPostPage>(`${adminPosts}?${new URLSearchParams({ character, filter, ...(before ? { before } : {}) })}`),
  managedPost: (id: string, scheduled: boolean) =>
    apiRequest<{ post: AiManagedPostDetail }>(`${adminPosts}/${scheduled ? 'scheduled' : 'published'}/${encodeURIComponent(id)}`),
  editManagedPost: (id: string, body: string, scheduledAt?: string) =>
    write(`${adminPosts}/${scheduledAt ? 'scheduled' : 'published'}/${encodeURIComponent(id)}`, 'PATCH', { body, scheduledAt }),
  posts: (character?: string, before?: string) => apiRequest<{ posts: AiCharacterEntry[]; next: string | null }>(
    `${publicPosts}?character=${encodeURIComponent(character ?? '')}&before=${encodeURIComponent(before ?? '')}`
  ),
  replies: (post: string) => apiRequest<{ replies: AiCharacterEntry[] }>(`${publicPosts}/${encodeURIComponent(post)}/replies`),
  /** Send a direct message to one character and get its reply. */
  chat: (character: string, message: string, history: { role: 'user' | 'assistant'; content: string }[] = []) =>
    write<{ reply: string }>(`/api/ai/characters/${encodeURIComponent(character)}/chat`, 'POST', { message, history }, 60000),
  draft: (input: { kind: 'bio' | 'post' | 'reply' | 'caption'; brief: string; name?: string; characterId?: string; postId?: string }) =>
    write<{ draft: string }>(`${adminPath}/draft`, 'POST', input, 60000),
  create: async (input: { handle: string; name: string; bio: string }, photo?: PickedMedia | null) => {
    // Compress the avatar to WebP on the device before the small multipart call.
    let upload: PickedMedia | null = photo ?? null;
    if (photo) {
      try {
        upload = (await optimizeMedia(photo, DEFAULT_QUALITY)).media;
      } catch (error) {
        if (error instanceof Error && error.message === 'cancelled') throw error;
      }
    }
    return withPhoto<{ character: ManagedAiCharacter }>(adminPath, input, upload ? [upload] : []);
  },
  googleDriveConnect: () =>
    write<{ authorizationUrl: string; redirectUri: string }>(`${adminPath}/google-drive/connect`, 'POST', {}),
  googleDriveStatus: () =>
    apiRequest<GoogleDriveConnection>(`${adminPath}/google-drive/status`),
  googleDriveFolders: (parentId?: string, pageToken?: string) =>
    apiRequest<{ folders: GoogleDriveFolder[]; nextPageToken: string | null }>(
      `${adminPath}/google-drive/folders?${new URLSearchParams({ ...(parentId ? { parentId } : {}), ...(pageToken ? { pageToken } : {}) })}`
    ),
  googleDriveFiles: (parentId?: string) =>
    apiRequest<{ files: GoogleDriveFile[]; nextPageToken: string | null }>(
      `${adminPath}/google-drive/files?${new URLSearchParams({ ...(parentId ? { parentId } : {}) })}`
    ),
  googleDriveAttach: async (file: GoogleDriveFile, characterId: string) => {
    const isVideo = file.mimeType.startsWith('video/');
    const mimeType = file.mimeType.toLowerCase();
    const kind = isVideo ? 'video' as const : 'image' as const;
    const safeName = String(file.name || (isVideo ? 'video.mp4' : 'photo.jpg')).replace(/[\\\\/\\u0000-\\u001f]/g, '_').slice(0, 180);
    const authHeaders: Record<string, string> = {};
    const sessionToken = await loadSession();
    if (sessionToken) authHeaders.Authorization = `Bearer ${sessionToken}`;
    const deviceToken = getTwoFactorDeviceToken();
    if (deviceToken) authHeaders['x-2fa-device'] = deviceToken;
    const downloadUrl = `${API_BASE}${adminPath}/google-drive/download?fileId=${encodeURIComponent(file.id)}`;
    let localUri = '';
    let revokeUri = false;
    let fileSize = Number(file.size || 0);
    try {
      if (Platform.OS === 'web') {
        const response = await fetch(downloadUrl, { headers: authHeaders });
        if (!response.ok) throw new Error('Google Drive could not download this media file.');
        const blob = await response.blob();
        fileSize = blob.size;
        localUri = URL.createObjectURL(blob);
        revokeUri = true;
      } else {
        const FileSystem = await import('expo-file-system/legacy');
        if (!FileSystem.cacheDirectory) throw new Error('The device cache is unavailable.');
        const extension = /\.[a-z0-9]{1,8}$/i.exec(safeName)?.[0] || (isVideo ? '.mp4' : '.jpg');
        const target = `${FileSystem.cacheDirectory}esogram-drive-${Date.now()}-${Math.random().toString(36).slice(2)}${extension}`;
        const result = await FileSystem.downloadAsync(downloadUrl, target, { headers: authHeaders });
        if (result.status < 200 || result.status >= 300) throw new Error('Google Drive could not download this media file.');
        localUri = result.uri;
        const info = await FileSystem.getInfoAsync(localUri);
        if (info.exists && typeof info.size === 'number') fileSize = info.size;
      }
      const media: PickedMedia = {
        uri: localUri,
        kind,
        fileName: safeName,
        mimeType,
        width: Number(file.videoMediaMetadata?.width || file.imageMediaMetadata?.width || 0),
        height: Number(file.videoMediaMetadata?.height || file.imageMediaMetadata?.height || 0),
        fileSize: fileSize || null,
        durationMs: isVideo ? Number(file.videoMediaMetadata?.durationMillis || 0) || null : null,
      };
      if (!media.width || !media.height) throw new Error('Google Drive did not provide the media dimensions needed to optimize this file.');
      const optimized = await optimizeMedia(media, DEFAULT_QUALITY);
      if (optimized.report.warning || optimized.report.fallback) {
        throw new Error(optimized.report.warning || 'This file could not be compressed. The original was not uploaded.');
      }
      const limit = isVideo ? 60 * 1024 * 1024 : 8 * 1024 * 1024;
      if (optimized.media.fileSize !== null && optimized.media.fileSize > limit) {
        throw new Error(isVideo ? 'The compressed video is still larger than 60 MB.' : 'The compressed photo is still larger than 8 MB.');
      }
      const uploaded = await uploadAiMedia(optimized.media, 'ai-character');
      return write<{ attached: boolean; alreadyAttached: boolean; id: string; characterId?: string; fileName?: string; size?: number }>(
        `${adminPath}/google-drive/attach`, 'POST', {
          fileId: file.id,
          characterId,
          mediaKey: uploaded.key,
          fileName: optimized.media.fileName,
          mimeType: optimized.media.mimeType,
        }, 180000
      );
    } finally {
      if (localUri) {
        if (revokeUri) URL.revokeObjectURL(localUri);
        else {
          const FileSystem = await import('expo-file-system/legacy').catch(() => null);
          if (FileSystem) await FileSystem.deleteAsync(localUri, { idempotent: true }).catch(() => {});
        }
      }
    }
  },
  googleDriveDisconnect: () =>
    write<{ disconnected: boolean }>(`${adminPath}/google-drive/connection`, 'DELETE'),
  startInstagramImport: (profileUrl: string, ownershipConfirmed: boolean, resumeExisting = false) =>
    write<{ job: InstagramImportJob; character: ManagedAiCharacter; profile: InstagramImportProfile; resolver: { serpApi: boolean; apify: boolean; galleryDl: boolean; instaloader: boolean } }>(
      `${adminPath}/import-instagram`, 'POST', { profileUrl, ownershipConfirmed, ...(resumeExisting ? { resumeExisting } : {}) }, 300000
    ),
  instagramImportStatus: (jobId: string) =>
    apiRequest<{ job: InstagramImportJob }>(`${adminPath}/import-instagram/${encodeURIComponent(jobId)}`),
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
  rename: (character: string, name: string) => write(`${adminPath}/${encodeURIComponent(character)}`, 'PATCH', { name }),
  setAutoFollow: (character: string, autoFollow: boolean) => write(`${adminPath}/${encodeURIComponent(character)}`, 'PATCH', { autoFollow }),
  adminFollowCheck: () => apiRequest<AiAdminFollowCheck>(`${adminPath}/admin-follow`),
  fixAdminFollow: (character: string) => write<AiAdminFollowCheck>(`${adminPath}/${encodeURIComponent(character)}/admin-follow`, 'POST'),
  commentLog: (character: string) => apiRequest<{ comments: CharacterComment[] }>(`${adminPath}/${encodeURIComponent(character)}/comments`),
  setCommentSettings: (character: string, frequency: CommentFrequency, paused: boolean) =>
    write(`${adminPath}/${encodeURIComponent(character)}/comment-settings`, 'PATCH', { frequency, paused }),
  setActive: (character: string, active: boolean) => write(`${adminPath}/${encodeURIComponent(character)}`, 'PATCH', { active }),
  highlightFolders: () => apiRequest<{ characters: HighlightAdminCharacter[]; removed_pre_2026: number }>(`${adminPath}/highlights`),
  checkHighlights: (character: string) =>
    write<HighlightCheckResult>(`${adminPath}/${encodeURIComponent(character)}/highlights/check`, 'POST', {}, 240000),
  checkAllHighlights: () =>
    write<{ ok: boolean; checked: number; failed: number; newItems: number; results: HighlightCheckResult[] }>(
      `${adminPath}/highlights/check-all`, 'POST', {}, 300000
    ),
  setHighlightPaused: (highlight: string, paused: boolean) =>
    write<{ ok: boolean; id: string; paused: boolean }>(`${adminPath}/highlights/${encodeURIComponent(highlight)}`, 'PATCH', { paused }),
  removeHighlight: (highlight: string) =>
    write<{ ok: boolean; deleted: string }>(`${adminPath}/highlights/${encodeURIComponent(highlight)}`, 'DELETE'),
  removeHighlightItem: (highlight: string, storyId: string) =>
    write<{ ok: boolean; deleted: string }>(`${adminPath}/highlights/${encodeURIComponent(highlight)}/items/${encodeURIComponent(storyId)}`, 'DELETE'),
  remove: (character: string) => write<{ ok: boolean; deleted: string }>(`${adminPath}/${encodeURIComponent(character)}`, 'DELETE'),
  publish: (character: string, body: string, photos: PickedMedia[] = [], video?: PickedMedia | null, scheduledAt?: string, soundtrack?: { audioId: string; audioName: string; audioArtist: string }) =>
    withPhoto<{ id: string; scheduled_at?: string }>(`${adminPath}/${encodeURIComponent(character)}/posts`, { body, ...(scheduledAt ? { scheduledAt } : {}), ...soundtrack }, photos, video),
  /**
   * Publishes a post whose compressed files and variants are already in R2
   * (`POST /api/uploads` kind ai-character|ai-scheduled). The Worker checks
   * each key, saves the post row at once and mirrors it to the profile grid.
   */
  publishPrepared: (input: {
    characterId: string; body: string; scheduledAt?: string;
    mediaKeys?: string[]; videoKey?: string; posterKey?: string; thumbKey?: string;
    previewKey?: string; lowKey?: string; thumbKeys?: string[]; previewKeys?: string[];
    mediaMetadata?: object | null;
    soundtrack?: { audioId: string; audioName: string; audioArtist: string };
  }) => {
    const payload: Record<string, unknown> = { body: input.body ?? '', ...input.soundtrack };
    if (input.scheduledAt) payload.scheduledAt = input.scheduledAt;
    if (input.mediaKeys?.length) payload.media_keys = input.mediaKeys;
    if (input.videoKey) payload.video_key = input.videoKey;
    if (input.posterKey) payload.poster_key = input.posterKey;
    if (input.thumbKey) payload.thumb_key = input.thumbKey;
    if (input.previewKey) payload.preview_key = input.previewKey;
    if (input.lowKey) payload.low_key = input.lowKey;
    if (input.thumbKeys?.length) payload.thumb_keys = input.thumbKeys;
    if (input.previewKeys?.length) payload.preview_keys = input.previewKeys;
    if (input.mediaMetadata) payload.media_metadata = input.mediaMetadata;
    return write<{ id: string; scheduled_at?: string }>(
      `${adminPath}/${encodeURIComponent(input.characterId)}/posts`, 'POST', payload, 120000
    );
  },
  generateAndSchedule: (character: string, body: string, prompt: string, scheduledAt: string) =>
    write<{ id: string; scheduled_at: string; media_type: 'image' }>(`${adminPath}/${encodeURIComponent(character)}/generate-and-schedule`, 'POST', { body, prompt, scheduledAt }, 180000),
  scheduled: (after?: string) => apiRequest<{ posts: ScheduledAiPost[]; next: string | null }>(
    `/api/admin/ai-character-scheduled-posts${after ? `?after=${encodeURIComponent(after)}` : ''}`
  ),
  scheduledGrouped: () => apiRequest<{ folders: ScheduledAiFolder[]; total: number }>(
    '/api/admin/ai-character-scheduled-posts?grouped=1'
  ),
  cancelScheduled: (post: string) => write(`/api/admin/ai-character-scheduled-posts/${encodeURIComponent(post)}`, 'DELETE'),
  reply: (post: string, characterId: string, body: string) => write(`${adminPosts}/${encodeURIComponent(post)}/replies`, 'POST', { characterId, body }),
  removePost: (post: string) => write(`${adminPosts}/${encodeURIComponent(post)}`, 'DELETE'),
  removeReply: (reply: string) => write(`/api/admin/ai-character-replies/${encodeURIComponent(reply)}`, 'DELETE'),
};

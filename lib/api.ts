/**
 * Worker API client (Cloudflare D1 rows + R2 media).
 *
 * Screens never call `fetch` directly: they call the functions here, which
 * either hit the Worker (`EXPO_PUBLIC_API_URL`) or return the fixtures in
 * `lib/mocks.ts`. Every endpoint is documented in docs/api-contract.md.
 */
import type { FeedComment, FeedPost, FeedUser, MediaSource } from './feed';
import { loadSession, saveSession } from './session';
import { setMediaAuthToken } from './media-auth';
import {
  MOCK_COMMENTS,
  MOCK_EXPLORE,
  MOCK_ME,
  MOCK_PROFILE,
  MOCK_SUGGESTED_USERS,
  MOCK_TRENDING_TAGS,
  MOCK_USER_POSTS,
  mockSearch,
} from './mocks';

import { API_BASE_URL as API_BASE, isApiConfigured } from './config';
import { createOrResumeFirebaseUser, getFirebaseIdToken, isFirebaseConfigured, signInFirebase, signOutFirebase, sendFirebasePasswordReset, isFirebaseEmailVerified, sendFirebaseVerificationEmail, refreshFirebaseEmailVerified } from './firebase';

export { isApiConfigured };

export class ApiError extends Error {
  status: number;
  /** Worker error code (`email_taken`, `invalid_code`, ...) when the server sent one. */
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const token = (await getFirebaseIdToken()) ?? (await loadSession());
    setMediaAuthToken(token);
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : null),
        ...(token ? { Authorization: `Bearer ${token}` } : null),
        ...init?.headers,
      },
    });
    if (!response.ok) {
      let message = `${path} failed`;
      let code: string | undefined;
      try {
        const data = (await response.json()) as { error?: { message?: string; code?: string } };
        if (data?.error?.message) message = data.error.message;
        if (data?.error?.code) code = data.error.code;
      } catch {
        // Non-JSON error body: keep the generic message.
      }
      throw new ApiError(message, response.status, code);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

/** R2 object key -> absolute URL served by the Worker. */
export function mediaUrl(key: string | null | undefined): string {
  if (!key) return '';
  if (/^https?:\/\//.test(key)) return key;
  return `${API_BASE}/media/${key.replace(/^\/+/, '')}`;
}

/* -------------------------------------------------------------------------- */
/* Auth                                                                       */
/* -------------------------------------------------------------------------- */

type AuthResponse = { token: string; user: UserRow };

/** Signs in with Firebase, then resolves the matching D1 profile. */
export async function signIn(identifier: string, password: string): Promise<UserProfile> {
  if (!isApiConfigured) throw new ApiError('No API configured', 503);
  if (!isFirebaseConfigured) throw new ApiError('Firebase is not configured', 503, 'firebase_not_configured');

  let credential;
  try {
    credential = await signInFirebase(identifier.trim().toLowerCase(), password);
  } catch (error) {
    const code = String((error as { code?: string })?.code ?? '');
    if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(code)) {
      throw new ApiError('Wrong email or password', 401, 'invalid_credentials');
    }
    if (code === 'auth/too-many-requests') {
      throw new ApiError('Too many sign-in attempts. Try again later.', 429, 'too_many_requests');
    }
    throw new ApiError('Firebase sign-in failed', 400, code || 'firebase_auth_error');
  }

  const token = await credential.getIdToken();
  try {
    const data = await apiRequest<AuthResponse>('/api/auth/session', { method: 'POST' });
    await saveSession(token);
    return mapProfile(data.user);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'profile_missing') throw error;
    if (error instanceof ApiError && error.status === 401) {
      throw new ApiError('Firebase accepted the password, but the Worker rejected its ID token', 502, 'token_rejected');
    }
    // Preserve the Firebase session after transient API failures so the user can retry.
    throw error;
  }
}

/** Creates a Firebase account and its D1 profile. Failed profile creation is retryable. */
export async function signUp(
  username: string,
  password: string,
  displayName: string | undefined,
  email: string
): Promise<UserProfile> {
  if (!isApiConfigured) throw new ApiError('No API configured', 503);
  if (!isFirebaseConfigured) throw new ApiError('Firebase is not configured', 503, 'firebase_not_configured');
  let firebaseUser;
  try {
    firebaseUser = await createOrResumeFirebaseUser(email.trim().toLowerCase(), password);
  } catch (error) {
    const code = String((error as { code?: string })?.code ?? '');
    if (['auth/invalid-credential', 'auth/wrong-password'].includes(code)) {
      throw new ApiError('This email already has a Firebase account. Sign in with its password.', 409, 'email_taken');
    }
    throw new ApiError('Firebase account creation failed', 400, code || 'firebase_auth_error');
  }
  const token = await firebaseUser.getIdToken();
  await saveSession(token);
  const data = await apiRequest<AuthResponse>('/api/auth/firebase/register', {
    method: 'POST',
    body: JSON.stringify({
      username,
      email: email.trim().toLowerCase(),
      display_name: displayName ?? username,
    }),
  });
  return mapProfile(data.user);
}

export type PasswordResetRequest = {
  ok: boolean;
  delivery: 'none' | 'code' | 'email';
  firebase?: boolean;
  /** Only present when the deployment allows returning codes (preview). */
  code?: string;
};

/** Asks the Worker for a reset code. Answers the same for unknown usernames. */
export async function requestPasswordReset(identifier: string): Promise<PasswordResetRequest> {
  if (!isApiConfigured) throw new ApiError('No API configured', 503);
  if (isFirebaseConfigured) {
    const email = identifier.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new ApiError('Enter the email address used for your Firebase account', 400, 'invalid_email');
    }
    await sendFirebasePasswordReset(email);
    return { ok: true, delivery: 'email', firebase: true };
  }
  return apiRequest<PasswordResetRequest>('/api/auth/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  });
}

/** Redeems a reset code, sets the new password and keeps the user signed in. */
export async function completePasswordReset(
  identifier: string,
  code: string,
  password: string
): Promise<UserProfile> {
  if (!isApiConfigured) throw new ApiError('No API configured', 503);
  const data = await apiRequest<AuthResponse>('/api/auth/password-reset/complete', {
    method: 'POST',
    body: JSON.stringify({ identifier, code, password }),
  });
  await saveSession(data.token);
  return mapProfile(data.user);
}

/** Signs out of Firebase and clears the cached API token. */
export async function signOut(): Promise<void> {
  if (isApiConfigured) {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Local Firebase sign-out must still complete if the Worker is offline.
    }
  }
  await signOutFirebase();
  setMediaAuthToken(null);
  await saveSession(null);
}

/** Link a legacy D1 profile to the signed-in, email-verified Firebase identity. */
export async function linkAccount(username: string): Promise<UserProfile> {
  if (!isFirebaseConfigured) throw new ApiError('Firebase is not configured', 503, 'firebase_not_configured');
  await getFirebaseIdToken(true);
  const data = await apiRequest<{ user: UserRow }>('/api/auth/link', {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
  return mapProfile(data.user);
}

export function isEmailVerified(): boolean {
  return isFirebaseEmailVerified();
}

export async function sendVerificationEmail(): Promise<void> {
  await sendFirebaseVerificationEmail();
}

export async function refreshEmailVerified(): Promise<boolean> {
  return refreshFirebaseEmailVerified();
}

/** The signed-in profile, or null when nobody is signed in. */
export async function fetchSessionUser(): Promise<UserProfile | null> {
  if (!isApiConfigured) return MOCK_PROFILE;
  const token = (await getFirebaseIdToken()) ?? (await loadSession());
  if (!token) return null;
  try {
    const data = await apiRequest<{ user: UserRow }>('/api/me');
    return mapProfile(data.user);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      await saveSession(null);
      return null;
    }
    throw err;
  }
}

/* -------------------------------------------------------------------------- */
/* Models                                                                     */
/* -------------------------------------------------------------------------- */

export type UserProfile = FeedUser & {
  displayName: string;
  bio: string;
  website: string | null;
  posts: number;
  followers: number;
  following: number;
  isFollowing: boolean;
  isMe: boolean;
};

/** What the profile grid needs: a post id and one image. */
export type UserPostTile = {
  id: string;
  image: MediaSource;
};

type UserRow = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  website: string | null;
  avatar_key: string | null;
  post_count: number;
  follower_count: number;
  following_count: number;
  is_following: number;
  is_me: number;
};

type PostTileRow = {
  id: string;
  image_key: string;
};

type CommentRow = {
  id: string;
  user_id: string;
  username: string;
  body: string;
  created_at: string;
};

/* -------------------------------------------------------------------------- */
/* Profile                                                                    */
/* -------------------------------------------------------------------------- */

function mapProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    username: row.username,
    avatar: mediaUrl(row.avatar_key),
    displayName: row.display_name ?? row.username,
    bio: row.bio ?? '',
    website: row.website,
    posts: Number(row.post_count ?? 0),
    followers: Number(row.follower_count ?? 0),
    following: Number(row.following_count ?? 0),
    isFollowing: Boolean(row.is_following),
    isMe: Boolean(row.is_me),
  };
}

/** Profile for `username`, or the signed-in user when omitted. */
export async function fetchProfile(username?: string): Promise<UserProfile> {
  if (!isApiConfigured) return MOCK_PROFILE;
  const path = username ? `/api/users/${encodeURIComponent(username)}` : '/api/me';
  const data = await apiRequest<{ user: UserRow }>(path);
  return mapProfile(data.user);
}

/** Grid tiles for a profile. */
export async function fetchUserPosts(username?: string): Promise<UserPostTile[]> {
  if (!isApiConfigured) return MOCK_USER_POSTS;
  const base = username ? `/api/users/${encodeURIComponent(username)}` : '/api/me';
  const rows = await apiRequest<PostTileRow[]>(`${base}/posts?limit=60`);
  return (rows ?? []).map((row) => ({ id: row.id, image: mediaUrl(row.image_key) }));
}

/* -------------------------------------------------------------------------- */
/* Explore + search                                                           */
/* -------------------------------------------------------------------------- */

export type SearchUser = FeedUser & {
  displayName: string;
};

export type SearchResults = {
  users: SearchUser[];
  hashtags: string[];
  posts: UserPostTile[];
};

export type SearchSuggestions = {
  users: SearchUser[];
  hashtags: string[];
};

function toTiles(rows: PostTileRow[] | undefined | null): UserPostTile[] {
  return (rows ?? []).map((row) => ({ id: row.id, image: mediaUrl(row.image_key) }));
}

/** Posts for the explore grid: public posts the viewer does not follow. */
export async function fetchExplore(limit = 30): Promise<UserPostTile[]> {
  if (!isApiConfigured) {
    return MOCK_EXPLORE.map(({ id, image }) => ({ id, image }));
  }
  const rows = await apiRequest<PostTileRow[]>(`/api/explore?limit=${limit}`);
  return toTiles(rows);
}

/** People, hashtags and posts matching `query`. */
export async function searchAll(query: string): Promise<SearchResults> {
  const trimmed = query.trim();
  if (!trimmed) return { users: [], hashtags: [], posts: [] };

  if (!isApiConfigured) {
    const local = mockSearch(trimmed);
    return {
      users: local.users,
      hashtags: local.hashtags,
      posts: local.posts.map(({ id, image }) => ({ id, image })),
    };
  }

  const data = await apiRequest<{
    users?: UserRow[];
    hashtags?: string[];
    posts?: PostTileRow[];
  }>(`/api/search?q=${encodeURIComponent(trimmed)}`);

  return {
    users: (data.users ?? []).map(mapProfile),
    hashtags: data.hashtags ?? [],
    posts: toTiles(data.posts),
  };
}

/** Suggestions shown before the viewer types: people to follow, trending tags. */
export async function fetchSearchSuggestions(): Promise<SearchSuggestions> {
  if (!isApiConfigured) {
    return { users: MOCK_SUGGESTED_USERS, hashtags: MOCK_TRENDING_TAGS };
  }
  const data = await apiRequest<{ users?: UserRow[]; hashtags?: string[] }>(
    '/api/search/suggestions'
  );
  return {
    users: (data.users ?? []).map(mapProfile),
    hashtags: data.hashtags ?? [],
  };
}

/* -------------------------------------------------------------------------- */
/* Follow                                                                     */
/* -------------------------------------------------------------------------- */

/** Follows or unfollows `userId`. The profile screen updates optimistically. */
export async function setFollowing(userId: string, following: boolean): Promise<void> {
  if (!isApiConfigured) return;
  await apiRequest(`/api/users/${encodeURIComponent(userId)}/follow`, {
    method: 'POST',
    body: JSON.stringify({ following }),
  });
}

/* -------------------------------------------------------------------------- */
/* Posts                                                                      */
/* -------------------------------------------------------------------------- */

export type NewPostInput = {
  /** Key returned by `uploadMedia` (R2 key, or `local/...` offline). */
  imageKey: string;
  /** URL to render immediately; replaced by the R2 URL once reloaded. */
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  tags: string[];
};

/**
 * Creates a post from an uploaded media key.
 *
 * Returns the post for the offline feed to show; with a Worker configured the
 * row comes back from D1 on the next feed load instead, so `post` is null.
 */
export async function createPost(
  input: NewPostInput
): Promise<{ post: FeedPost | null; mocked: boolean }> {
  if (!isApiConfigured) {
    return {
      mocked: true,
      post: {
        id: `local-${Date.now()}`,
        author: MOCK_ME,
        image: input.mediaUrl,
        caption: input.caption,
        tags: input.tags,
        createdAt: new Date().toISOString(),
        likes: 0,
        likedByMe: false,
        savedByMe: false,
        comments: [],
      },
    };
  }

  await apiRequest('/api/posts', {
    method: 'POST',
    body: JSON.stringify({
      image_key: input.imageKey,
      media_type: input.mediaType,
      caption: input.caption,
      tags: input.tags,
    }),
  });
  return { post: null, mocked: false };
}

/* -------------------------------------------------------------------------- */
/* Comments                                                                   */
/* -------------------------------------------------------------------------- */

function mapComment(row: CommentRow): FeedComment {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    text: row.body,
    createdAt: row.created_at,
  };
}

export async function fetchComments(postId: string): Promise<FeedComment[]> {
  if (!isApiConfigured) return MOCK_COMMENTS;
  const rows = await apiRequest<CommentRow[]>(
    `/api/posts/${encodeURIComponent(postId)}/comments`
  );
  return (rows ?? []).map(mapComment);
}

export async function createComment(postId: string, text: string): Promise<FeedComment> {
  if (!isApiConfigured) {
    return {
      id: `local-${Date.now()}`,
      userId: 'me',
      username: 'you',
      text,
      createdAt: new Date().toISOString(),
    };
  }
  const row = await apiRequest<CommentRow>(
    `/api/posts/${encodeURIComponent(postId)}/comments`,
    { method: 'POST', body: JSON.stringify({ body: text }) }
  );
  return mapComment(row);
}

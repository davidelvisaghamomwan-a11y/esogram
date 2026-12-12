/**
 * Direct message calls. The Worker keeps the threads, the members and the
 * messages; the app maps them into the shapes the DM screens already use.
 *
 *   GET  /api/threads                       the inbox list
 *   GET  /api/threads/:id/messages          one conversation
 *   POST /api/threads/:id/messages          send a message
 *   POST /api/threads                       open a thread with one person
 *
 * A failed call returns null, so the device rows stay on screen.
 */
import { apiRequest } from '@/lib/api';

export type ThreadRow = {
  id: string;
  created_at: string;
  last_message: string | null;
  last_message_at: string | null;
  peer: { username?: string | null; avatar_url?: string | null } | null;
};

export type MessageRow = {
  id: string;
  sender_id: string;
  username: string;
  body: string | null;
  media_url: string | null;
  kind?: 'text' | 'photo' | 'video' | 'voice';
  duration_ms?: number;
  created_at: string;
  is_mine?: boolean;
};

export async function fetchThreads(): Promise<ThreadRow[] | null> {
  try {
    const data = await apiRequest<ThreadRow[]>('/api/threads');
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export async function fetchThreadMessages(threadId: string): Promise<MessageRow[] | null> {
  try {
    const data = await apiRequest<MessageRow[]>(
      `/api/threads/${encodeURIComponent(threadId)}/messages`
    );
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** Persist text or a previously uploaded R2 attachment in D1. */
export async function postThreadMessage(
  threadId: string,
  body: string,
  mediaKey?: string,
  kind: 'photo' | 'video' = 'photo',
  durationMs = 0
): Promise<boolean> {
  try {
    await apiRequest(`/api/threads/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body, media_key: mediaKey, kind, duration_ms: durationMs }),
    });
    return true;
  } catch {
    return false;
  }
}

/** Persist a voice recording after its bytes have been uploaded to R2. */
export async function postVoiceMessage(
  threadId: string,
  input: { mediaKey: string; durationMs: number }
): Promise<{ id: string; media_url: string } | null> {
  try {
    return await apiRequest<{ id: string; media_url: string }>(
      `/api/threads/${encodeURIComponent(threadId)}/voice`,
      {
        method: 'POST',
        body: JSON.stringify({ media_key: input.mediaKey, duration: input.durationMs }),
      }
    );
  } catch {
    return null;
  }
}

/** Opens a direct thread with one account. Returns the thread id. */
export async function openThread(userId: string): Promise<string | null> {
  try {
    const data = await apiRequest<{ id?: string }>('/api/threads', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
    return data?.id ?? null;
  } catch {
    return null;
  }
}

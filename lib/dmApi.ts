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
  kind?: string;
  story_id?: string | null;
  story_thumbnail?: string | null;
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

/** Text only for now; media needs the upload route first. */
export async function postThreadMessage(threadId: string, body: string): Promise<boolean> {
  try {
    await apiRequest(`/api/threads/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
    return true;
  } catch {
    return false;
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

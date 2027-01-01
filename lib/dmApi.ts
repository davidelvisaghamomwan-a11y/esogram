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

/** Only send new story attachments when the server enforces recipient blocks. */
export async function supportsMessageBlocks(): Promise<boolean> {
  try {
    const result = await apiRequest<{ photo_blocks_enforced?: boolean }>('/api/threads/privacy-capabilities');
    return result.photo_blocks_enforced === true;
  } catch { return false; }
}

export type ThreadRow = {
  id: string;
  created_at: string;
  last_message: string | null;
  last_kind?: string | null;
  last_story_id?: string | null;
  last_story_action?: string | null;
  last_story_highlight_id?: string | null;
  last_sender?: string | null;
  last_message_at: string | null;
  unread_count?: number;
  /** Latest message request state for this thread, when one exists. */
  request?: { id: string; status: string; from_id?: string | null; to_id?: string | null } | null;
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
  story_caption?: string | null;
  story_reply?: boolean;
  story_like?: boolean;
  story_action?: string | null;
  story_highlight_id?: string | null;
  story_owner?: string | null;
  story_media_type?: string | null;
  story_video?: boolean;
  story_unavailable?: boolean;
  created_at: string;
  is_mine?: boolean;
  seen?: boolean;
  duration_ms?: number;
};

export async function fetchThreads(limit?: number, signal?: AbortSignal): Promise<ThreadRow[] | null> {
  try {
    const data = await apiRequest<ThreadRow[]>(limit ? `/api/threads?limit=${Math.max(1, Math.round(limit))}` : '/api/threads', signal ? { signal } : undefined, signal ? 4000 : undefined);
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export async function markThreadRead(threadId: string, messageIds: string[]): Promise<boolean> {
  if (!messageIds.length) return false;
  try {
    await apiRequest(`/api/threads/${encodeURIComponent(threadId)}/read`, {
      method: 'POST', body: JSON.stringify({ messageIds }),
    });
    return true;
  } catch { return false; }
}

export async function fetchThreadMessages(threadId: string, limit?: number): Promise<MessageRow[] | null> {
  try {
    const data = await apiRequest<MessageRow[]>(
      `/api/threads/${encodeURIComponent(threadId)}/messages${limit ? `?limit=${Math.max(1, Math.round(limit))}` : ''}`
    );
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** GET /api/threads/:id/typing — who is writing an answer right now. */
export async function fetchThreadTyping(threadId: string): Promise<string[] | null> {
  try {
    const data = await apiRequest<{ typing?: unknown }>(`/api/threads/${encodeURIComponent(threadId)}/typing`);
    return Array.isArray(data?.typing)
      ? data.typing.filter((name): name is string => typeof name === 'string')
      : [];
  } catch {
    return null;
  }
}

/** Persists text-only messages in D1. */
export async function postThreadMessage(
  threadId: string,
  body: string,
  shared?: { id: string; kind: 'post' | 'reel'; messageId: string },
  clientMessageId?: string
): Promise<{ id?: string; body?: string | null; created_at?: string } | null> {
  try {
    const saved = await apiRequest<{ id?: string; body?: string | null; created_at?: string }>(`/api/threads/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        body,
        ...(shared
          ? { shared_post: { id: shared.id, kind: shared.kind }, client_message_id: shared.messageId }
          : clientMessageId
            ? { client_message_id: clientMessageId }
            : {}),
      }),
    });
    return saved ?? {};
  } catch {
    return null;
  }
}

/** DELETE /api/threads/:id/messages/:messageId — hide one message for you, or unsend it for everyone. */
export async function deleteThreadMessage(threadId: string, messageId: string, forEveryone = false): Promise<boolean> {
  try {
    await apiRequest(`/api/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}${forEveryone ? '?scope=everyone' : ''}`, {
      method: 'DELETE',
    });
    return true;
  } catch {
    return false;
  }
}

/** DELETE /api/threads/:id/messages — clear the conversation for you only. */
export async function clearThreadMessagesRemote(threadId: string): Promise<boolean> {
  try {
    await apiRequest(`/api/threads/${encodeURIComponent(threadId)}/messages`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

/** DELETE /api/threads/:id — remove a chat from your inbox; the other person keeps their copy. */
export async function deleteThreadRemote(threadId: string): Promise<boolean> {
  try {
    await apiRequest(`/api/threads/${encodeURIComponent(threadId)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

/** Persists an uploaded photo/video attachment in the conversation. */
export async function postThreadMedia(
  threadId: string,
  mediaKey: string,
  kind: 'photo' | 'video',
  durationMs?: number,
  caption?: string,
  clientMessageId?: string,
  signal?: AbortSignal
): Promise<{ id: string; body?: string | null; media_url: string | null; created_at: string } | null> {
  try {
    return await apiRequest(`/api/threads/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      signal,
      body: JSON.stringify({ media_key: mediaKey, kind, duration_ms: durationMs ?? 0, body: caption ?? '', client_message_id: clientMessageId }),
    });
  } catch {
    return null;
  }
}

/** Persists an uploaded voice recording in the voice-message and message tables. */
export async function postThreadVoice(
  threadId: string,
  mediaKey: string,
  durationMs: number,
  caption?: string
): Promise<{ id: string; body?: string | null; media_url: string; created_at: string } | null> {
  try {
    return await apiRequest(`/api/threads/${encodeURIComponent(threadId)}/voice`, {
      method: 'POST',
      body: JSON.stringify({ media_key: mediaKey, duration_ms: durationMs, body: caption ?? '' }),
    });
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

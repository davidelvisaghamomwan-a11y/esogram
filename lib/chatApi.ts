/**
 * Chat API calls: what organises a conversation, its look, its polls, its voice
 * notes and the requests that wait at the door.
 *
 *   GET   /api/threads/organized          ids of archived, pinned and muted chats
 *   GET   /api/threads/:id/prefs          this person's view of one chat
 *   PATCH /api/threads/:id/prefs          archive, pin, mute, theme, wallpaper, emoji
 *   POST  /api/threads/:id/polls          start a poll
 *   GET   /api/threads/:id/polls          polls in this chat
 *   POST  /api/polls/:id/vote             vote
 *   POST  /api/polls/:id/close            close a poll you started
 *   POST  /api/threads/:id/voice          send a voice note
 *   GET   /api/voice/history              every voice note I can see
 *   GET   /api/message-requests           requests to me
 *   POST  /api/message-requests/:id/accept | /decline
 *
 * Every call is best effort: a missing route or no network leaves the device
 * row in charge, so the DM screens keep working.
 */
import { ApiError, apiRequest } from '@/lib/api';
import { Platform } from 'react-native';

export type ChatPrefs = {
  threadId: string;
  archived: boolean;
  archivedAt: string | null;
  pinned: boolean;
  pinnedAt: string | null;
  muted: boolean;
  mutedUntil: string | null;
  themeId: string | null;
  wallpaperId: string | null;
  quickEmoji: string | null;
};

export type ChatPrefsPatch = Partial<{
  archived: boolean;
  pinned: boolean;
  muted: boolean;
  mutedUntil: string | null;
  themeId: string;
  wallpaperId: string;
  quickEmoji: string;
}>;

export type OrganizedThreads = {
  archived: string[];
  pinned: string[];
  muted: string[];
};

export type MessageRequest = {
  id: string;
  threadId: string;
  text: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  from: { id: string; username: string; name: string; avatarUrl: string; isVerified: boolean };
};

export type ChatPoll = {
  id: string;
  threadId: string;
  senderId: string;
  question: string;
  options: { id: string; text: string; voters: string[] }[];
  createdAt: string;
  expiresAt: string | null;
  isClosed: boolean;
  allowMultiple: boolean;
  votedBy: string[];
};

export type VoiceNote = {
  id: string;
  threadId: string;
  username: string;
  avatarUrl: string;
  mediaUrl: string;
  duration: number;
  createdAt: string;
  isMine: boolean;
};

async function get<T>(path: string): Promise<T | null> {
  try {
    return await apiRequest<T>(path);
  } catch (error) {
    if (error instanceof ApiError) return null;
    return null;
  }
}

async function send<T>(path: string, init: RequestInit): Promise<T | null> {
  try {
    return await apiRequest<T>(path, init);
  } catch (error) {
    if (error instanceof ApiError) return null;
    return null;
  }
}

/** This person's view of a chat, or null when the route is not there. */
export function fetchThreadPrefs(threadId: string) {
  return get<ChatPrefs>(`/api/threads/${encodeURIComponent(threadId)}/prefs`);
}

/** Saves only the fields you pass. Returns the stored row. */
export function saveThreadPrefs(threadId: string, patch: ChatPrefsPatch) {
  return send<ChatPrefs>(`/api/threads/${encodeURIComponent(threadId)}/prefs`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

/** The ids of the archived, pinned and muted chats. */
export function fetchOrganizedThreads() {
  return get<OrganizedThreads>('/api/threads/organized');
}

export function fetchMessageRequests() {
  return get<{ requests: MessageRequest[] }>('/api/message-requests');
}

export function acceptMessageRequest(id: string) {
  return send<{ status: string }>(`/api/message-requests/${encodeURIComponent(id)}/accept`, {
    method: 'POST',
  });
}

export function declineMessageRequest(id: string) {
  return send<{ status: string }>(`/api/message-requests/${encodeURIComponent(id)}/decline`, {
    method: 'POST',
  });
}

export function createChatPoll(
  threadId: string,
  input: { question: string; options: string[]; allowMultiple?: boolean; duration?: string }
) {
  return send<ChatPoll>(`/api/threads/${encodeURIComponent(threadId)}/polls`, {
    method: 'POST',
    body: JSON.stringify({
      question: input.question,
      options: input.options,
      allow_multiple: Boolean(input.allowMultiple),
      duration: input.duration,
    }),
  });
}

export function fetchChatPolls(threadId: string) {
  return get<ChatPoll[]>(`/api/threads/${encodeURIComponent(threadId)}/polls`);
}

export function voteChatPoll(pollId: string, optionId: string) {
  return send<ChatPoll>(`/api/polls/${encodeURIComponent(pollId)}/vote`, {
    method: 'POST',
    body: JSON.stringify({ option_id: optionId }),
  });
}

export function closeChatPoll(pollId: string) {
  return send<ChatPoll>(`/api/polls/${encodeURIComponent(pollId)}/close`, { method: 'POST' });
}

export async function sendVoiceNote(
  threadId: string,
  input: { uri: string; duration: number; requestId: string; caption?: string }
) {
  const form = new FormData();
  form.append('duration_ms', String(Math.round(input.duration)));
  form.append('request_id', input.requestId);
  if (input.caption) form.append('body', input.caption.slice(0, 4000));
  if (Platform.OS === 'web') {
    const response = await fetch(input.uri);
    if (!response.ok) throw new Error('Could not read the recording');
    form.append('file', await response.blob(), 'voice');
  } else {
    form.append('file', { uri: input.uri, name: 'voice.m4a', type: 'audio/mp4' } as unknown as Blob);
  }
  return apiRequest<{ id: string; body?: string | null; media_url: string; duration: number; created_at: string }>(
    `/api/threads/${encodeURIComponent(threadId)}/voice`,
    { method: 'POST', body: form },
    60_000
  );
}

export function fetchVoiceHistory() {
  return get<VoiceNote[]>('/api/voice/history');
}

export function deleteVoiceNote(id: string) {
  return send<{ deleted: boolean }>(`/api/voice/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * Notes API. These calls are best effort: a Worker route that is not live yet
 * never blocks the local note row.
 *
 *   GET    /notes
 *   POST   /notes
 *   DELETE /notes/:id
 *   POST   /notes/:id/reply
 *   GET    /notes/:username
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { Note } from '@/lib/mockAll';

export type NotesResult<T> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; message: string };

async function send<T>(path: string, init?: RequestInit): Promise<NotesResult<T>> {
  try {
    return { ok: true, data: await apiRequest<T>(path, init) };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, offline: error.status === 404 || error.status === 405, message: error.message };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

export function fetchNotes(): Promise<NotesResult<Note[]>> {
  return send<Note[]>('/api/notes');
}

export function createNote(note: Omit<Note, 'id'>): Promise<NotesResult<Note>> {
  return send<Note>('/api/notes', { method: 'POST', body: JSON.stringify(note) });
}

export function deleteNote(id: string): Promise<NotesResult<undefined>> {
  return send<undefined>(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function replyToNote(id: string, text: string): Promise<NotesResult<undefined>> {
  return send<undefined>(`/api/notes/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function fetchNote(username: string): Promise<NotesResult<Note>> {
  return send<Note>(`/api/notes/${encodeURIComponent(username)}`);
}

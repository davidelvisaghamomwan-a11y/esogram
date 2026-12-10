/**
 * AI Creator Studio API.
 *
 * The Worker owns every call. The provider key (OPENAI_API_KEY) stays on the
 * server; this module only sends text and media URLs and reads the answer.
 *
 *   POST /api/ai/caption | hashtags | reel-edit | subtitles | thumbnail | best-time
 *   GET  /api/ai/jobs/:id
 *   GET  /api/ai/drafts        POST /api/ai/drafts     DELETE /api/ai/drafts/:id
 *   GET  /api/ai/host          POST /api/ai/host/create  POST /api/ai/host/chat
 *
 * See docs/api-contract.md → "AI Creator Studio".
 */
import { ApiError, apiRequest } from '@/lib/api';

export type AiToolType =
  | 'CAPTION'
  | 'HASHTAGS'
  | 'REEL_EDIT'
  | 'SUBTITLES'
  | 'THUMBNAIL'
  | 'BEST_TIME';

export type AiDraft = {
  id: string;
  type: string;
  inputText: string;
  inputMediaUrl: string | null;
  outputs: string[];
  selectedOutput: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  createdAt: string;
};

export type AiHost = {
  id: string;
  name: string;
  avatarUrl: string | null;
  personality: string;
  knowledge: string;
  isActive: boolean;
  totalLives: number;
  totalChats: number;
};

export type AiJob = {
  id: string;
  type: AiToolType;
  status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
  progress: number;
  outputs: string[];
  resultUrl: string | null;
  error: string | null;
};

const ENDPOINT: Record<AiToolType, string> = {
  CAPTION: '/api/ai/caption',
  HASHTAGS: '/api/ai/hashtags',
  REEL_EDIT: '/api/ai/reel-edit',
  SUBTITLES: '/api/ai/subtitles',
  THUMBNAIL: '/api/ai/thumbnail',
  BEST_TIME: '/api/ai/best-time',
};

/** Runs one tool and returns its three options (one for images). */
export async function runAiTool(
  type: AiToolType,
  input: { inputText?: string; inputMediaUrl?: string | null }
): Promise<{ jobId: string; outputs: string[] }> {
  const data = await apiRequest<{ jobId: string; outputs?: string[] }>(ENDPOINT[type], {
    method: 'POST',
    body: JSON.stringify(input),
  }, 60000);
  return { jobId: data.jobId, outputs: Array.isArray(data.outputs) ? data.outputs : [] };
}

/** Polls a long job. The Worker answers DONE at once for text tools today. */
export async function fetchAiJob(id: string): Promise<AiJob> {
  return apiRequest<AiJob>(`/api/ai/jobs/${encodeURIComponent(id)}`);
}

export async function fetchAiDrafts(): Promise<AiDraft[]> {
  try {
    const data = await apiRequest<{ drafts: AiDraft[] }>('/api/ai/drafts');
    return Array.isArray(data.drafts) ? data.drafts : [];
  } catch {
    return [];
  }
}

export async function saveAiDraft(input: {
  type: string;
  inputText?: string;
  inputMediaUrl?: string | null;
  outputs: string[];
  selectedOutput?: string | null;
}): Promise<AiDraft | null> {
  try {
    const data = await apiRequest<{ draft: AiDraft }>('/api/ai/drafts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.draft ?? null;
  } catch {
    return null;
  }
}

export async function deleteAiDraft(id: string): Promise<boolean> {
  try {
    await apiRequest(`/api/ai/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return true;
  } catch {
    return false;
  }
}

export async function fetchAiHost(): Promise<AiHost | null> {
  try {
    const data = await apiRequest<{ host: AiHost | null }>('/api/ai/host');
    return data.host ?? null;
  } catch {
    return null;
  }
}

export async function createAiHost(input: {
  name: string;
  personality: string;
  knowledge?: string;
}): Promise<AiHost> {
  const data = await apiRequest<{ host: AiHost }>('/api/ai/host/create', {
    method: 'POST',
    body: JSON.stringify(input),
  }, 90000);
  return data.host;
}

export async function chatWithAiHost(message: string): Promise<string> {
  const data = await apiRequest<{ reply: string }>(
    '/api/ai/host/chat',
    { method: 'POST', body: JSON.stringify({ message }) },
    45000
  );
  return data.reply;
}

/** True when the server has no AI key, so the screen can say what to add. */
export function isAiUnconfigured(error: unknown): boolean {
  return error instanceof ApiError && error.message.toLowerCase().includes('openai_api_key');
}

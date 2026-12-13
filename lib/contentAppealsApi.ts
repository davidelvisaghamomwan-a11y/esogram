import { apiRequest } from '@/lib/api';

export type ContentAppealStatus = 'open' | 'accepted' | 'denied';

export type ContentAppealItem = {
  id: string;
  content_type: string;
  category: string;
  created_at: string;
  appeal_id: string | null;
  appeal_status: ContentAppealStatus | null;
  appeal_created_at: string | null;
};

export const contentAppealLabel: Record<ContentAppealStatus, string> = {
  open: 'Pending review',
  accepted: 'Approved',
  denied: 'Not approved',
};

export async function fetchContentAppeals(): Promise<ContentAppealItem[]> {
  const data = await apiRequest<{ items: ContentAppealItem[] }>(
    '/api/moderation/ai/my-appeals', undefined, 20000, false, true,
  );
  return data.items;
}

export async function submitContentAppeal(id: string, reason: string) {
  const { appeal } = await apiRequest<{
    appeal: { id: string; status: ContentAppealStatus; created_at: string };
  }>(`/api/moderation/ai/${encodeURIComponent(id)}/appeal`, {
    method: 'POST',
    body: JSON.stringify({ reason: reason.trim() }),
  }, 20000, false, true);
  return appeal;
}

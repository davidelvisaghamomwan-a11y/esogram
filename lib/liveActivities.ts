import { apiRequest } from '@/lib/api';

export type LiveActivitiesData = {
  questions: { id: string; username: string; prompt: string; answer: string | null }[];
  trivia: { id: string; prompt: string; options: string[]; choice: number | null;
    correct: number | null; tallies: { choice: number; count: number }[] } | null;
};
type Action =
  | { action: 'question'; text: string }
  | { action: 'answer'; id: string; text: string }
  | { action: 'trivia'; text: string; options: string[]; correct: number }
  | { action: 'vote'; id: string; choice: number };

export function fetchLiveActivities(id: string) {
  return apiRequest<LiveActivitiesData>(`/api/live/${encodeURIComponent(id)}/activities`);
}
export function updateLiveActivities(id: string, action: Action) {
  return apiRequest<LiveActivitiesData>(`/api/live/${encodeURIComponent(id)}/activities`, {
    method: 'POST', body: JSON.stringify(action),
  });
}

/**
 * Poll draft hand-off between the Create Poll screen and the Story editor.
 *
 * The editor is one long screen with many layers, so the poll comes back as a
 * value, not as a rebuilt screen: Create Poll writes the draft here, the
 * editor takes it when the screen is focused again and adds one sticker.
 */
import type { StoryPoll } from '@/utils/cloudflareApi';

let pending: { uri: string; poll: StoryPoll } | null = null;

/** Called by Create Poll right before it goes back. */
export function setPollDraft(uri: string, poll: StoryPoll): void {
  pending = { uri, poll };
}

/** Called by the editor; the draft is used once and then dropped. */
export function takePollDraft(uri?: string): StoryPoll | null {
  if (!pending) return null;
  if (uri && pending.uri && pending.uri !== uri) return null;
  const poll = pending.poll;
  pending = null;
  return poll;
}

/** "Poll ends in 23h", or "Poll ended 12m ago" after the 24 hours. */
export function pollEndsLabel(expiresAt?: string | null): string {
  if (!expiresAt) return 'Poll ends in 24h';
  const remaining = new Date(expiresAt).getTime() - Date.now();
  if (remaining <= 0) {
    const minutes = Math.max(1, Math.round(-remaining / 60_000));
    if (minutes < 60) return `Poll ended ${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    return `Poll ended ${hours}h ago`;
  }
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return hours > 0 ? `Poll ends in ${hours}h` : `Poll ends in ${minutes}m`;
}

/** A new poll, ready to store: 24 hours from now, no votes yet. */
export function newStoryPoll(question: string, option1: string, option2: string, id?: string): StoryPoll {
  const createdAt = new Date().toISOString();
  return {
    pollId: id ?? `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    question: question.trim(),
    option1: option1.trim() || 'Yes',
    option2: option2.trim() || 'No',
    option1Votes: 0,
    option2Votes: 0,
    createdAt,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

/**
 * Question draft hand-off between Create Question and the Story editor.
 *
 * The editor owns the photo and the other layers, so the question comes back
 * as a value: Create Question writes it here, the editor takes it once when the
 * screen is focused again and adds one sticker.
 */
import type { StoryQuestion } from '@/utils/cloudflareApi';

/** The four sticker colours from the brief. */
export const QUESTION_COLORS = [
  { id: 'gradient', label: 'Purple to pink' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
  { id: 'green', label: 'Green' },
] as const;

export type QuestionColor = (typeof QUESTION_COLORS)[number]['id'];

let pending: { uri: string; question: StoryQuestion } | null = null;

export function setQuestionDraft(uri: string, question: StoryQuestion): void {
  pending = { uri, question };
}

export function takeQuestionDraft(uri?: string): StoryQuestion | null {
  if (!pending) return null;
  if (uri && pending.uri && pending.uri !== uri) return null;
  const question = pending.question;
  pending = null;
  return question;
}

/** A new question sticker: 24 hours, no answers yet. */
export function newStoryQuestion(questionText: string, stickerColor: string, id?: string): StoryQuestion {
  const createdAt = new Date().toISOString();
  return {
    questionId: id ?? `question-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    questionText: questionText.trim() || 'Ask me anything',
    stickerColor,
    createdAt,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

/** "2h ago", "45m ago" for a response row. */
export function answerTimeAgo(iso?: string | null): string {
  if (!iso) return 'now';
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

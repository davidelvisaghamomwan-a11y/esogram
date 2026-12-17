/**
 * Shared draft between the Story Editor and the Your Story page (/story/your-story).
 *
 * The Editor writes the complete story here when the user taps Your Story or
 * Next; the Your Story page reads it and publishes it to everyone on Share.
 * X cancels back to the Editor without clearing it, so the draft is kept.
 * A successful share clears it.
 */
import type { NewStoryInput } from '@/store/storyStore';

export type StoryYourStoryDraftData = NewStoryInput & {
  audience: 'everyone';
  expiresIn: '24h';
};

let draft: StoryYourStoryDraftData | null = null;

export function setStoryYourStoryDraft(next: StoryYourStoryDraftData): void {
  draft = { ...next, audience: 'everyone', expiresIn: '24h' };
}

export function peekStoryYourStoryDraft(): StoryYourStoryDraftData | null {
  return draft;
}

export function clearStoryYourStoryDraft(): void {
  draft = null;
}

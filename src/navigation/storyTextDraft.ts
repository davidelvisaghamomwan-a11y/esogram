/**
 * Shared draft between the Story Editor and the Story Text tool.
 *
 * storyText = {
 *   text, font: 'classic' | 'modern' | 'neon' | 'typewriter' | 'strong',
 *   color: '#FFFFFF', bgColor: null, size: 32, align: 'center',
 *   animation: 'none' | 'typewriter' | 'pop' | 'bounce',
 *   x: 0.5, y: 0.5, rotation: 0
 * }
 */
export type StoryTextFont = 'classic' | 'modern' | 'neon' | 'typewriter' | 'strong';
export type StoryTextAlign = 'left' | 'center' | 'right';
export type StoryTextAnimation = 'none' | 'typewriter' | 'pop' | 'bounce';

export type StoryTextDraft = {
  /** Set when an existing text layer on the story is being edited. */
  editingId: string | null;
  text: string;
  font: StoryTextFont;
  color: string;
  bgColor: string | null;
  size: number;
  align: StoryTextAlign;
  animation: StoryTextAnimation;
  x: number;
  y: number;
  rotation: number;
};

export const DEFAULT_STORY_TEXT: StoryTextDraft = {
  editingId: null,
  text: '',
  font: 'classic',
  color: '#FFFFFF',
  bgColor: null,
  size: 32,
  align: 'center',
  animation: 'none',
  x: 0.5,
  y: 0.5,
  rotation: 0,
};

let draft: StoryTextDraft | null = null;

export function peekStoryTextDraft(): StoryTextDraft | null {
  return draft;
}

export function setStoryTextDraft(patch: Partial<StoryTextDraft>): void {
  draft = { ...(draft ?? DEFAULT_STORY_TEXT), ...patch };
}

export function clearStoryTextDraft(): void {
  draft = null;
}

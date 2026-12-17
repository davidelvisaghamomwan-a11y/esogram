/**
 * Shared draft between the Story Filters page and the Story Editor.
 *
 * filter = { name: 'juno', intensity: 70 } (intensity is 0 to 100).
 * The Filters page writes on Done; the Editor reads and clears it on focus.
 * X on the Filters page writes { name: 'normal', intensity: 0 }.
 */
export type StoryFilterKey = 'normal' | 'clarendon' | 'juno' | 'lark' | 'moon' | 'valencia';

export type StoryFilterDraft = {
  name: StoryFilterKey;
  intensity: number;
};

let draft: StoryFilterDraft | null = null;

export function setStoryFilterDraft(next: StoryFilterDraft): void {
  draft = { name: next.name, intensity: Math.max(0, Math.min(100, Math.round(next.intensity))) };
}

export function peekStoryFilterDraft(): StoryFilterDraft | null {
  return draft;
}

export function clearStoryFilterDraft(): void {
  draft = null;
}

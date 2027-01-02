/**
 * Pure rules for the story creator, so they can be tested without the app.
 */
export const TEXT_BACKGROUNDS = ['#F58529', '#DD2A7B', '#8134AF', '#515BD4', '#22C55E', '#111111'] as const;

export type ComposerDraft =
  | { mode: 'photo'; imageUri: string; text: string; audience: 'everyone' | 'close_friends' }
  | { mode: 'text'; text: string; background: string; audience: 'everyone' | 'close_friends' };

/** A draft can be shared only with something to show. */
export function canShare(draft: ComposerDraft | null): boolean {
  if (!draft) return false;
  if (draft.mode === 'photo') return draft.imageUri.length > 0;
  return draft.text.trim().length > 0;
}

/** Turns a draft into the store's NewStoryInput. Photos and text stories last 15 seconds. */
export function draftToStoryInput(draft: ComposerDraft) {
  const base = { audience: draft.audience, expiresIn: '24h' as const, durationMs: 15000 };
  if (draft.mode === 'photo') {
    const caption = draft.text.trim();
    return { ...base, kind: 'photo' as const, image: draft.imageUri, ...(caption ? { caption } : {}) };
  }
  return { ...base, kind: 'text' as const, text: draft.text.trim(), background: draft.background };
}

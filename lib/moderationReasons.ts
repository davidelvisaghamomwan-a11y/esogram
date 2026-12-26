/**
 * Preset reasons for a moderator removal. One list for every content type.
 * The optional note is required only when the moderator picks Other.
 */
export const MODERATION_REASONS = [
  'Nudity / sexual content',
  'Violence / graphic content',
  'Hate speech / harassment / bullying',
  'Spam / scam / misleading',
  'Copyright infringement',
  'Misinformation',
  'Self-harm content',
  'Illegal activity / dangerous acts',
  'Privacy violation / impersonation',
  'Other',
] as const;

export type ModerationReason = (typeof MODERATION_REASONS)[number];
export type ModeratedContentKind = 'post' | 'reel' | 'comment' | 'story';

export const OTHER_MODERATION_REASON: ModerationReason = 'Other';

export function reasonRequiresNote(reason: string | null | undefined): boolean {
  return reason === OTHER_MODERATION_REASON;
}

/** True when the dialog may submit: a reason is picked and Other has a note. */
export function canSubmitModerationReason(
  reason: string | null | undefined,
  note: string | null | undefined
): boolean {
  if (!reason) return false;
  if (reasonRequiresNote(reason)) return Boolean(note && note.trim().length > 0);
  return true;
}

/** The sentence the content owner reads in Activity and push. */
export function formatModerationNotice(
  kind: ModeratedContentKind,
  reason: string,
  note?: string | null
): string {
  const cleanReason = reason.trim().replace(/\.+$/, '');
  const base = `Your ${kind} was removed: ${cleanReason}.`;
  const cleanNote = note?.trim();
  return cleanNote ? `${base} ${cleanNote}` : base;
}

/**
 * The Worker stores the reason on the first line and the optional note after
 * a newline, so old rows with only a reason keep working.
 */
export function encodeModerationReason(reason: string, note?: string | null): string {
  const cleanReason = reason.trim();
  const cleanNote = note?.trim();
  return cleanNote ? `${cleanReason}\n${cleanNote}` : cleanReason;
}

export function parseModerationReason(stored: string | null | undefined): {
  reason: string;
  note: string;
} {
  const value = String(stored ?? '');
  const index = value.indexOf('\n');
  if (index < 0) return { reason: value.trim(), note: '' };
  return { reason: value.slice(0, index).trim(), note: value.slice(index + 1).trim() };
}

export function moderationAuditReason(prefix: string, reason: string, note?: string | null): string {
  const cleanNote = note?.trim();
  return `${prefix}: ${reason.trim()}${cleanNote ? `. ${cleanNote}` : ''}`;
}

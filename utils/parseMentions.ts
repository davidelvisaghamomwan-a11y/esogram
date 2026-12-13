/**
 * Reads @mentions out of comment and caption text.
 *
 * One regex does the work: `@` plus letters, digits, dots and underscores, the
 * same rule the Worker uses when it looks a handle up. The text is split once,
 * so a renderer can print plain words and blue handles from the same result.
 *
 * `findActiveMention` answers the other question: is the person typing a handle
 * right now, and where does it start? The suggestion sheet reads that.
 */
import type { CommentMention } from '@/types/CommentMention';

/** `@username`, `@user.name`, `@user_name2`. */
export const MENTION_REGEX = /@[a-zA-Z0-9._]+/g;

export type MentionPart = {
  kind: 'text' | 'mention';
  /** The words as they appear, with the @ on a mention. */
  text: string;
  /** The handle without the @, on a mention. */
  username?: string;
  /** Index of the first character in the source text. */
  start: number;
  /** Index just past the last character. */
  end: number;
};

export type ParsedMentions = {
  parts: MentionPart[];
  mentions: CommentMention[];
  /** Handles in the order they appear, each once. */
  mentionedUsernames: string[];
};

/**
 * Splits `input` into plain words and mentions.
 *
 * A trailing dot is not part of a handle: "hi @sarah." names sarah.
 */
export function parseMentions(input: string): ParsedMentions {
  const text = typeof input === 'string' ? input : '';
  const parts: MentionPart[] = [];
  const mentions: CommentMention[] = [];
  const seen = new Set<string>();
  let cursor = 0;

  for (const match of text.matchAll(MENTION_REGEX)) {
    const raw = match[0];
    const start = match.index ?? 0;
    // A dot or underscore at the very end belongs to the sentence, not the name.
    const handle = raw.slice(1).replace(/[._]+$/, '');
    if (!handle) continue;
    const end = start + 1 + handle.length;

    if (start > cursor) {
      parts.push({ kind: 'text', text: text.slice(cursor, start), start: cursor, end: start });
    }
    parts.push({ kind: 'mention', text: `@${handle}`, username: handle, start, end });
    mentions.push({ userId: '', username: handle, startIndex: start, endIndex: end });
    if (!seen.has(handle)) {
      seen.add(handle);
      // Keep the order of the text, not of the set.
      mentions[mentions.length - 1].username = handle;
    }
    cursor = end;
  }

  if (cursor < text.length) {
    parts.push({ kind: 'text', text: text.slice(cursor), start: cursor, end: text.length });
  }

  return {
    parts,
    mentions,
    mentionedUsernames: mentions.map((mention) => mention.username).filter((name, index, all) => all.indexOf(name) === index),
  };
}

/**
 * The handle being typed at `caret`, or null.
 *
 * A space, a newline or a second @ after the first one ends the handle, so the
 * sheet closes as soon as the person moves on.
 */
export function findActiveMention(
  text: string,
  caret: number
): { query: string; startIndex: number; endIndex: number } | null {
  const end = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, end);
  const at = before.lastIndexOf('@');
  if (at < 0) return null;
  // The @ must open a word: "@sarah" yes, "mail@sarah" no.
  if (at > 0 && !/[\s\n([{]/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  // Any space, or a second @, closes the sheet.
  if (!/^[a-zA-Z0-9._]*$/.test(query)) return null;
  return { query, startIndex: at, endIndex: end };
}

/** Puts `@username ` in place of the handle being typed. */
export function applyMention(
  text: string,
  startIndex: number,
  endIndex: number,
  username: string
): string {
  const head = text.slice(0, startIndex);
  const tail = text.slice(endIndex);
  return `${head}@${username} ${tail}`;
}

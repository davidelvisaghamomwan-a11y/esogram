import type { CommentMention } from '@/types/CommentMention';

/**
 * A comment as the app stores and reads it.
 *
 * The two mention lists are kept next to the text so a reader of a comment
 * knows who was named without searching the text again. `createdAt` is a server
 * timestamp when the Worker wrote the row, and an ISO string on the device.
 */
export type Comment = {
  id: string;
  postId: string;
  commenterId: string;
  /** The full comment text, mentions included. */
  commentText: string;
  /** Ids of the accounts named in the text. */
  mentionedUserIds: string[];
  /** Handles named in the text, without the @. */
  mentionedUsernames: string[];
  /** Position of each mention in `commentText`. */
  mentions?: CommentMention[];
  createdAt: any;
};

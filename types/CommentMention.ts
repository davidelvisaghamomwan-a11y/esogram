/**
 * One @mention found in a comment or a caption.
 *
 * `startIndex` and `endIndex` point at the `@` and the first letter after it in
 * the original text, so a screen can replace only that word when the handle is
 * confirmed.
 */
export type CommentMention = {
  /** Account the handle points to, or '' until the lookup finds it. */
  userId: string;
  /** The handle without the @. */
  username: string;
  /** Index of the @ in the text. */
  startIndex: number;
  /** Index just past the last letter of the handle. */
  endIndex: number;
};

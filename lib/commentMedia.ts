/**
 * A picture on a comment.
 *
 * The bytes go to Cloudflare R2 through the Worker (`POST /api/uploads`), and
 * the comment stores the public URL as `[image:URL]` inside its text. The text
 * is the same field the Worker already saves, so every device renders the same
 * photo: no local file path is ever stored.
 *
 * With no Worker configured (the browser demo) the upload is skipped and the
 * local URI is returned, so the picture still shows on that device.
 *
 * `POST /api/posts/:id/comments` saves the text as it is, so every device gets
 * the public address back and can load the picture from R2.
 */
import { uploadCommentMedia, type PickedMedia, type UploadResult } from '@/lib/uploads';

export type CommentPicture =
  | { ok: true; url: string; mocked: boolean }
  | { ok: false; message: string };

export async function uploadCommentPicture(media: PickedMedia): Promise<CommentPicture> {
  try {
    const uploaded: UploadResult = await uploadCommentMedia(media);
    return { ok: true, url: uploaded.url, mocked: uploaded.mocked };
  } catch {
    return { ok: false, message: 'Could not upload the picture. Check your connection and try again.' };
  }
}

/** The Worker keeps the first 2000 characters of a comment. */
export const COMMENT_TEXT_LIMIT = 2000;

/**
 * The comment text plus its picture token, in one string.
 *
 * The body is cut so the token stays inside the 2000 characters the Worker
 * stores; a token that falls off the end would hide the picture everywhere.
 */
export function withPictureToken(text: string, url: string | null): string {
  const body = text.trim();
  if (!url) return body;
  const token = `[image:${url}]`;
  const room = Math.max(0, COMMENT_TEXT_LIMIT - token.length - 1);
  const clipped = body.slice(0, room).trim();
  return clipped ? `${clipped} ${token}` : token;
}

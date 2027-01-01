/**
 * Shared video size numbers for the Worker.
 *
 * TARGET_VIDEO_BYTES is the compression goal, not a hard cap: the app and the
 * Cloudflare Stream import shrink large clips toward it. The two MAX values
 * are safety limits so a broken client cannot fill R2 with a huge raw file.
 */
export const TARGET_VIDEO_BYTES = 10 * 1024 * 1024;

/** Largest direct upload the upload endpoint accepts (old safety limit). */
export const MAX_VIDEO_UPLOAD_BYTES = 60 * 1024 * 1024;

/** Largest raw video an Instagram or Drive import may download. */
export const MAX_IMPORT_VIDEO_BYTES = 80 * 1024 * 1024;

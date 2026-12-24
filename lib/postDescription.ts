/** Older editor versions prefixed the stored title to the caption with a blank line. */
export function postDescription(caption: string | null | undefined, title: string | null | undefined): string {
  const text = caption ?? '';
  const legacyTitle = title?.trim();
  if (!legacyTitle) return text;
  if (text === legacyTitle) return '';
  const prefix = `${legacyTitle}\n\n`;
  return text.startsWith(prefix) ? text.slice(prefix.length) : text;
}

/** Keep share messages concise while retaining the full description on the post. */
export function postDescriptionFirstLine(caption: string): string {
  return caption.split(/\r?\n/, 1)[0].trim();
}

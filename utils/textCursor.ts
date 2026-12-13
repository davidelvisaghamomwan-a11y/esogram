/**
 * Puts the cursor at a position after the text has been replaced.
 *
 * On a phone the field is native, so `setNativeProps` moves the caret without
 * a re-render. The browser field that Expo dev serves has no such method, so it
 * falls back to the text range the browser does understand. Both paths fail
 * quietly: a wrong cursor is a small problem, a crash is not.
 */
export function placeCursorAt(
  input: { setNativeProps?: unknown; setSelectionRange?: unknown } | null,
  position: number
): void {
  if (!input) return;
  try {
    if (typeof input.setNativeProps === 'function') {
      (input.setNativeProps as (props: unknown) => void)({
        selection: { start: position, end: position },
      });
      return;
    }
    if (typeof input.setSelectionRange === 'function') {
      (input.setSelectionRange as (start: number, end: number) => void)(position, position);
    }
  } catch {
    // Leave the cursor where the platform puts it.
  }
}

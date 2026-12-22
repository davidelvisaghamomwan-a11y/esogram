/**
 * Scripts outside Latin, Greek and Cyrillic. These use the system sans font
 * because the bundled TikTok Sans faces do not cover them.
 */
export const UNSUPPORTED_SCRIPT =
  /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u0EFF\u0F00-\u0FFF\u1000-\u109F\u10A0-\u10FF\u1100-\u11FF\u1200-\u137F\u1780-\u17FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/;

export function needsSystemSans(text: string): boolean {
  return UNSUPPORTED_SCRIPT.test(text);
}

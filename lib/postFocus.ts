/**
 * Asks Home to open on one specific post after a picture or reel is published.
 * The publish screen sets the id, then routes to Home. Home reads it on focus.
 */
let pending: { id: string; nonce: number } | null = null;

export function requestHomePostFocus(id: string | null | undefined): void {
  const value = typeof id === 'string' ? id.trim() : '';
  if (!value) return;
  pending = { id: value, nonce: Date.now() };
}

export function peekHomePostFocus(): string | null {
  return pending?.id ?? null;
}

export function takeHomePostFocus(): string | null {
  const value = pending?.id ?? null;
  pending = null;
  return value;
}

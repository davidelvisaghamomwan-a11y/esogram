/** Shared Firebase bearer token for native image requests to protected media. */
let mediaAuthToken: string | null = null;

export function setMediaAuthToken(token: string | null): void {
  mediaAuthToken = token;
}

export function getMediaAuthHeaders(): Record<string, string> | undefined {
  return mediaAuthToken ? { Authorization: `Bearer ${mediaAuthToken}` } : undefined;
}

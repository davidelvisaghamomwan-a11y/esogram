export const MAX_INSTAGRAM_PROFILES = 5;

export type InstagramProfileInput = {
  /** The link or handle exactly as the admin typed it. */
  input: string;
  /** The profile username taken from the link or handle. */
  username: string;
};

/**
 * Split the admin import field into up to five different Instagram profiles.
 * Links and handles can be separated by a new line, comma, semicolon or space.
 */
export function parseInstagramProfileInputs(raw: string, limit = MAX_INSTAGRAM_PROFILES): InstagramProfileInput[] {
  const tokens = raw.split(/[\s,;]+/).map((token) => token.trim()).filter(Boolean);
  if (!tokens.length) throw new Error('Enter at least one Instagram profile link.');
  const seen = new Set<string>();
  const profiles: InstagramProfileInput[] = [];
  const reservedPaths = new Set(['p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 'direct']);
  for (const input of tokens) {
    const match = input.match(/(?:instagram\.com\/)([A-Za-z0-9._]{1,30})(?=\/|$|[?#])/i);
    const username = (match?.[1] ?? input.replace(/^@+/, '')).replace(/^@+/, '');
    if (!/^[A-Za-z0-9._]{1,30}$/.test(username) || (match && reservedPaths.has(username.toLowerCase()))) {
      throw new Error('Enter valid Instagram profile links, one per line or comma.');
    }
    const key = username.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Each profile link must be different. Remove duplicate @${username}.`);
    }
    seen.add(key);
    profiles.push({ input, username });
    if (profiles.length > limit) {
      throw new Error(`Enter up to ${limit} Instagram profile links at once.`);
    }
  }
  return profiles;
}

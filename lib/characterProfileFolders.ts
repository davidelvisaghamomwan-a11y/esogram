/**
 * Letter folders for AI character profiles.
 * A-Z folders hold profiles by the first letter of the display name. Names that
 * start with a number, symbol or emoji use the # folder, which always comes last.
 */
export type CharacterProfileFolder<T> = {
  letter: string;
  profiles: T[];
};

export function characterFolderLetter(name: unknown): string {
  const text = String(name ?? '').trim();
  if (!text) return '#';
  // Remove Latin accents so "Élodie" joins folder E. Other letters and emoji use #.
  const first = Array.from(text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))[0] ?? '';
  const upper = first.toUpperCase();
  return /^[A-Z]$/.test(upper) ? upper : '#';
}

function compareNames(a: { name: string }, b: { name: string }): number {
  return String(a.name ?? '').trim().localeCompare(String(b.name ?? '').trim(), undefined, {
    sensitivity: 'base',
    numeric: true,
  });
}

function matchesQuery(profile: { name: string; handle?: string }, needle: string): boolean {
  if (!needle) return true;
  return `${String(profile.name ?? '')} ${String(profile.handle ?? '')}`.toLowerCase().includes(needle);
}

/**
 * Group profiles into A-Z folders plus # last, sorted A-Z inside each folder.
 * Every profile appears in exactly one folder. When a search query is present,
 * only matching profiles and folders are returned.
 */
export function groupCharacterProfiles<T extends { name: string; handle?: string }>(
  profiles: readonly T[],
  query = ''
): CharacterProfileFolder<T>[] {
  const needle = String(query ?? '').trim().toLowerCase();
  const groups = new Map<string, T[]>();
  for (const profile of profiles) {
    if (!matchesQuery(profile, needle)) continue;
    const letter = characterFolderLetter(profile.name);
    const list = groups.get(letter) ?? [];
    list.push(profile);
    groups.set(letter, list);
  }
  const letters = [...groups.keys()].filter((letter) => letter !== '#').sort((a, b) => a.localeCompare(b));
  if (groups.has('#')) letters.push('#');
  return letters.map((letter) => ({
    letter,
    profiles: [...(groups.get(letter) ?? [])].sort(compareNames),
  }));
}

/** Tapping the open folder closes it; tapping another folder opens only that one. */
export function toggleOpenCharacterFolder(current: string | null, letter: string): string | null {
  return current === letter ? null : letter;
}

/** Search results auto-expand their matching folders until the user closes one. */
export function isCharacterFolderOpen(
  letter: string,
  openLetter: string | null,
  searchActive: boolean,
  closedSearchLetters: Record<string, boolean>
): boolean {
  return searchActive ? !closedSearchLetters[letter] : openLetter === letter;
}

/** Keep account order stable while removing duplicate names from the header. */
export function feedHeaderNames(author: string, collaborators: readonly string[] = [], tagged: readonly string[] = []): string[] {
  const seen = new Set<string>();
  return [author, ...collaborators, ...tagged].flatMap((raw) => {
    if (typeof raw !== 'string') return [];
    const name = raw.trim();
    const key = name.toLocaleLowerCase();
    if (!name || seen.has(key)) return [];
    seen.add(key);
    return [name];
  });
}

export function feedHeaderConnector(code: string): string {
  return ({ en: 'and', es: 'y', fr: 'et', de: 'und', pt: 'e', ar: 'و' } as Record<string, string>)[code] ?? 'and';
}

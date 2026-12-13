export type ActiveCaptionToken = { symbol: '@' | '#'; query: string; start: number; end: number };

export function activeCaptionToken(text: string, cursor: number): ActiveCaptionToken | null {
  const end = Math.max(0, Math.min(text.length, cursor));
  const match = /(?:^|\s)(@([A-Za-z0-9._]*)|#([\p{L}\p{N}_]*))$/u.exec(text.slice(0, end));
  if (!match) return null;
  return { symbol: match[2] !== undefined ? '@' : '#', query: match[2] ?? match[3], start: end - match[1].length, end };
}

export function insertCaptionToken(text: string, token: ActiveCaptionToken, value: string) {
  const prefix = `${text.slice(0, token.start)}${token.symbol}${value} `;
  return { text: prefix + text.slice(token.end), cursor: prefix.length };
}

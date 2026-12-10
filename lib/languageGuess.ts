/**
 * A small language guess, used to skip a translation request when the text is
 * already in the phone's language. It is not a detector: scripts give a strong
 * answer, and a short stop-word list covers the Latin languages this app
 * ships. Unknown text returns null, so it is still translated.
 */

const SCRIPTS: Array<[RegExp, string]> = [
  [/[\u3040-\u30FF]/, 'ja'],
  [/[\uAC00-\uD7AF]/, 'ko'],
  [/[\u4E00-\u9FFF]/, 'zh'],
  [/[\u0400-\u04FF]/, 'ru'],
  [/[\u0370-\u03FF]/, 'el'],
  [/[\u0600-\u06FF]/, 'ar'],
  [/[\u0590-\u05FF]/, 'he'],
  [/[\u0900-\u097F]/, 'hi'],
  [/[\u0E00-\u0E7F]/, 'th'],
];

const STOP_WORDS: Record<string, string[]> = {
  en: ['the', 'and', 'you', 'your', 'is', 'are', 'was', 'have', 'this', 'that', 'for', 'with', 'not', 'but', 'what', 'how', 'hello', 'hi', 'thanks', 'thank', 'love', 'good', 'nice', 'yes', 'no', 'my'],
  es: ['el', 'la', 'los', 'las', 'que', 'y', 'de', 'en', 'un', 'una', 'es', 'por', 'para', 'con', 'no', 'muy', 'gracias', 'hola', 'como', 'pero', 'mi', 'tu', 'esto', 'esta'],
  pt: ['que', 'e', 'de', 'em', 'um', 'uma', 'é', 'para', 'com', 'não', 'muito', 'obrigado', 'obrigada', 'olá', 'como', 'mas', 'meu', 'minha', 'isso', 'voce', 'você'],
  fr: ['le', 'la', 'les', 'que', 'et', 'de', 'en', 'un', 'une', 'est', 'pour', 'avec', 'pas', 'très', 'merci', 'bonjour', 'comment', 'mais', 'mon', 'ma', 'ceci', 'tu'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'eine', 'mit', 'für', 'sehr', 'danke', 'hallo', 'wie', 'aber', 'mein', 'meine', 'ich', 'du'],
  it: ['il', 'lo', 'la', 'che', 'e', 'di', 'in', 'un', 'una', 'è', 'per', 'con', 'non', 'molto', 'grazie', 'ciao', 'come', 'ma', 'mio', 'mia', 'questo'],
};

export function guessLanguage(text: string): string | null {
  const clean = String(text ?? '').trim();
  if (!clean) return null;

  for (const [pattern, code] of SCRIPTS) {
    if (pattern.test(clean)) return code;
  }

  const words = clean
    .toLowerCase()
    .replace(/[^\p{L}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return null;

  let best: { code: string; score: number } | null = null;
  for (const [code, list] of Object.entries(STOP_WORDS)) {
    const known = new Set(list);
    const score = words.reduce((count, word) => (known.has(word) ? count + 1 : count), 0);
    if (score > 0 && (!best || score > best.score)) best = { code, score };
  }
  return best?.code ?? null;
}

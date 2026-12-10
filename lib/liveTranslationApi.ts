/**
 * Live comment and caption translation.
 *
 * Endpoints (docs/api-contract.md → Settings and live translation):
 *   GET   /api/settings/translation
 *   PATCH /api/settings/translation
 *   POST  /api/live/:id/translations
 *   GET   /api/live/:id/translations
 *
 * The Worker translates with Google Translate, stores one row per text and
 * target language, and returns the stored row next time. Translation is a
 * comfort feature: when it is off or the provider is missing, the original
 * text is shown and nothing breaks.
 */
import * as Localization from 'expo-localization';
import { apiRequest } from '@/lib/api';

export type TranslationSettings = {
  translateComments: boolean;
  translateCaptions: boolean;
  targetLang: string;
  showOriginal: boolean;
};

export type LiveTranslation = {
  id: string;
  live_id: string;
  original_text: string;
  translated_text: string;
  source_lang: string;
  target_lang: string;
  type: 'COMMENT' | 'CAPTION';
  comment_id: string | null;
  created_at: string;
};

const DEFAULTS: TranslationSettings = {
  translateComments: true,
  translateCaptions: true,
  targetLang: 'en',
  showOriginal: true,
};

let settingsCache: TranslationSettings | null = null;
const translationCache = new Map<string, string>();

/** The phone language, as a two-letter code. The server default is `en`. */
export function deviceLanguage(): string {
  try {
    const tag = Localization.getLocales?.()[0]?.languageTag ?? '';
    const code = String(tag).split('-')[0].toLowerCase();
    return /^[a-z]{2,3}$/.test(code) ? code : 'en';
  } catch {
    return 'en';
  }
}

export async function fetchTranslationSettings(force = false): Promise<TranslationSettings> {
  if (settingsCache && !force) return settingsCache;
  try {
    const data = await apiRequest<TranslationSettings>('/api/settings/translation');
    settingsCache = { ...DEFAULTS, ...data };
    return settingsCache;
  } catch {
    return DEFAULTS;
  }
}

export async function saveTranslationSettings(
  patch: Partial<TranslationSettings>
): Promise<TranslationSettings> {
  const data = await apiRequest<TranslationSettings>('/api/settings/translation', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  settingsCache = { ...DEFAULTS, ...data };
  return settingsCache;
}

/** One comment or caption. Returns null when translation is not possible. */
export async function translateLiveText(input: {
  liveId: string;
  text: string;
  type?: 'COMMENT' | 'CAPTION';
  commentId?: string | null;
  targetLang?: string;
}): Promise<LiveTranslation | null> {
  const text = input.text.trim();
  if (!text) return null;
  const type = input.type ?? 'COMMENT';
  const targetLang = input.targetLang ?? deviceLanguage();
  const key = `${input.liveId}|${type}|${input.commentId ?? text}|${targetLang}`;
  const cached = translationCache.get(key);
  if (cached) return null;
  try {
    const data = await apiRequest<{ translation: LiveTranslation | null }>(
      `/api/live/${encodeURIComponent(input.liveId)}/translations`,
      {
        method: 'POST',
        body: JSON.stringify({
          text,
          type,
          comment_id: input.commentId ?? null,
          targetLang,
        }),
      }
    );
    if (data.translation?.translated_text) {
      translationCache.set(key, data.translation.translated_text);
    }
    return data.translation ?? null;
  } catch {
    // Offline, signed out or no provider key: keep the original text.
    return null;
  }
}

export async function fetchLiveTranslations(
  liveId: string,
  targetLang = deviceLanguage()
): Promise<LiveTranslation[]> {
  try {
    const data = await apiRequest<{ translations: LiveTranslation[] }>(
      `/api/live/${encodeURIComponent(liveId)}/translations?target=${encodeURIComponent(targetLang)}`
    );
    return data.translations ?? [];
  } catch {
    return [];
  }
}

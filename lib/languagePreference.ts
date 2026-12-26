/**
 * The app language preference, kept free of React and native modules so the
 * precedence rules can be tested on Node.
 *
 *   Manual app language  >  Phone default  >  English
 *
 * A manual choice is stored on this device only. Logout never clears it, so it
 * survives sign-out, sign-in and app restarts. "Phone default" stores nothing:
 * the app then follows whatever language the phone reports.
 */

export type LanguagePreference = { mode: 'system' } | { mode: 'manual'; code: string };

export const LANGUAGE_PREFERENCE_KEY = 'esogram.language.preference.v2';
/** The key the first language setting used. It stored the display name, not a code. */
export const LEGACY_LANGUAGE_KEY = 'esogram.language';
export const FALLBACK_LANGUAGE_CODE = 'en';

export type KeyValueStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export type LanguageSource = 'manual' | 'phone' | 'fallback';

/** A phone language code such as "it" from "it-IT" or "it", or null when it is not usable. */
export function phoneLanguageCode(languageTag: string | null | undefined): string | null {
  const code = String(languageTag ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return /^[a-z]{2,3}$/.test(code) ? code : null;
}

/**
 * Chooses the language the app shows.
 * A manual choice wins while it is still supported. Otherwise the phone's
 * language applies when it is supported. Anything else falls back to English.
 */
export function resolveLanguage(
  preference: LanguagePreference,
  phoneCode: string | null,
  supported: readonly string[]
): { code: string; source: LanguageSource } {
  if (preference.mode === 'manual' && supported.includes(preference.code)) {
    return { code: preference.code, source: 'manual' };
  }
  if (phoneCode && supported.includes(phoneCode)) {
    return { code: phoneCode, source: 'phone' };
  }
  return { code: FALLBACK_LANGUAGE_CODE, source: 'fallback' };
}

function parsePreference(raw: string | null): LanguagePreference | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LanguagePreference> & { code?: unknown };
    if (value.mode === 'system') return { mode: 'system' };
    if (value.mode === 'manual' && typeof value.code === 'string' && value.code) {
      return { mode: 'manual', code: value.code };
    }
  } catch {
    // A corrupt value is treated as no choice.
  }
  return null;
}

/**
 * Reads the saved preference. A device that saved the first version of the
 * setting keeps its choice: its display name is mapped to a code.
 */
export async function loadLanguagePreference(
  storage: KeyValueStorage,
  legacyNameToCode: (name: string) => string | null
): Promise<LanguagePreference> {
  const current = parsePreference(await storage.getItem(LANGUAGE_PREFERENCE_KEY).catch(() => null));
  if (current) return current;

  const legacyName = await storage.getItem(LEGACY_LANGUAGE_KEY).catch(() => null);
  const legacyCode = legacyName ? legacyNameToCode(legacyName) : null;
  if (legacyCode) return { mode: 'manual', code: legacyCode };

  return { mode: 'system' };
}

export async function saveLanguagePreference(storage: KeyValueStorage, preference: LanguagePreference): Promise<void> {
  await storage.setItem(LANGUAGE_PREFERENCE_KEY, JSON.stringify(preference)).catch(() => {});
}

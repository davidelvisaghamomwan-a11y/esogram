import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANGUAGE_PREFERENCE_KEY,
  LEGACY_LANGUAGE_KEY,
  loadLanguagePreference,
  phoneLanguageCode,
  resolveLanguage,
  saveLanguagePreference,
  type KeyValueStorage,
  type LanguagePreference,
} from '../lib/languagePreference.ts';

const SUPPORTED = ['en', 'es', 'fr', 'de', 'it'];
const legacyNameToCode = (name: string) =>
  ({ 'English(US)': 'en', Español: 'es', Italiano: 'it' } as Record<string, string>)[name] ?? null;

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
  };
}

// Simulates logout: account state is dropped, device storage is untouched.
async function logOutAndIn(storage: KeyValueStorage): Promise<LanguagePreference> {
  return loadLanguagePreference(storage, legacyNameToCode);
}

test('phone Italian on Phone default shows Italian', async () => {
  const pref = await loadLanguagePreference(memoryStorage(), legacyNameToCode);
  assert.deepEqual(pref, { mode: 'system' });
  const phone = phoneLanguageCode('it-IT');
  assert.deepEqual(resolveLanguage(pref, phone, SUPPORTED), { code: 'it', source: 'phone' });
});

test('changing the phone language while on Phone default is followed on the next read', async () => {
  const storage = memoryStorage();
  const pref = await loadLanguagePreference(storage, legacyNameToCode);
  assert.equal(resolveLanguage(pref, phoneLanguageCode('it-IT'), SUPPORTED).code, 'it');
  // Foreground event: the phone now reports Spanish.
  assert.equal(resolveLanguage(pref, phoneLanguageCode('es-ES'), SUPPORTED).code, 'es');
});

test('manual Spanish with phone Italian stays Spanish across logout and login', async () => {
  const storage = memoryStorage();
  await saveLanguagePreference(storage, { mode: 'manual', code: 'es' });

  const afterLogin = await logOutAndIn(storage);
  assert.deepEqual(afterLogin, { mode: 'manual', code: 'es' });
  assert.deepEqual(resolveLanguage(afterLogin, phoneLanguageCode('it-IT'), SUPPORTED), {
    code: 'es',
    source: 'manual',
  });
});

test('unsupported phone language falls back to English', async () => {
  const pref = await loadLanguagePreference(memoryStorage(), legacyNameToCode);
  const phone = phoneLanguageCode('th-TH');
  assert.deepEqual(resolveLanguage(pref, phone, SUPPORTED), { code: 'en', source: 'fallback' });
  assert.deepEqual(resolveLanguage(pref, null, SUPPORTED), { code: 'en', source: 'fallback' });
});

test('re-selecting Phone default clears the manual override', async () => {
  const storage = memoryStorage();
  await saveLanguagePreference(storage, { mode: 'manual', code: 'es' });
  await saveLanguagePreference(storage, { mode: 'system' });
  const pref = await logOutAndIn(storage);
  assert.deepEqual(pref, { mode: 'system' });
  assert.equal(resolveLanguage(pref, phoneLanguageCode('it-IT'), SUPPORTED).code, 'it');
});

test('a manual choice that is no longer supported falls back to the phone language', () => {
  const pref: LanguagePreference = { mode: 'manual', code: 'xx' };
  assert.deepEqual(resolveLanguage(pref, 'fr', SUPPORTED), { code: 'fr', source: 'phone' });
});

test('legacy display-name choice is migrated to a code', async () => {
  const storage = memoryStorage({ [LEGACY_LANGUAGE_KEY]: 'Italiano' });
  const pref = await loadLanguagePreference(storage, legacyNameToCode);
  assert.deepEqual(pref, { mode: 'manual', code: 'it' });
});

test('corrupt stored preference is treated as no choice', async () => {
  const storage = memoryStorage({ [LANGUAGE_PREFERENCE_KEY]: '{not json' });
  assert.deepEqual(await loadLanguagePreference(storage, legacyNameToCode), { mode: 'system' });
});

test('phoneLanguageCode rejects empty or malformed values', () => {
  assert.equal(phoneLanguageCode(null), null);
  assert.equal(phoneLanguageCode(''), null);
  assert.equal(phoneLanguageCode('it-IT'), 'it');
  assert.equal(phoneLanguageCode('IT'), 'it');
  assert.equal(phoneLanguageCode('12'), null);
});

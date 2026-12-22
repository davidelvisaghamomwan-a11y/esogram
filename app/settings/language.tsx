/**
 * Language — /settings/language
 *
 * Deep link: esogram://settings/language
 *
 * 20 languages. Four use bundled strings; the rest are translated on demand
 * through the Worker and cached on-device. The choice is stored by the
 * LanguageProvider and mirrored in the settings store.
 */
import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { LANGUAGES, useLanguage } from '@/lib/i18n';
import { SETTINGS_LANGUAGES } from '@/lib/settingsData';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsChoiceRow,
  SettingsEmpty,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsSearchField,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { updateRankingLocale } from '@/lib/rankingApi';

export default function LanguageScreen() {
  const { language, setLanguage } = useLanguage();
  const stored = useSettingsStore((state) => state.language);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return SETTINGS_LANGUAGES;
    return SETTINGS_LANGUAGES.filter(
      (item) =>
        item.label.toLowerCase().includes(needle) ||
        item.english.toLowerCase().includes(needle) ||
        item.code.includes(needle)
    );
  }, [query]);

  const choose = (code: string) => {
    const item = SETTINGS_LANGUAGES.find((candidate) => candidate.code === code);
    if (!item) return;
    const match = LANGUAGES.find((candidate) => candidate.code === item.code);
    if (match) setLanguage(match);
    updateSetting('language', item.code);
    void updateRankingLocale({ language: item.code });
    show(`App language: ${item.label}. Translation loads in the background when available.`);
  };

  return (
    <SettingsScreen title="Language" scroll={false}>
      <SettingsSearchField value={query} onChangeText={setQuery} placeholder="Search languages" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        <SectionHeader title={`${SETTINGS_LANGUAGES.length} languages`} />
        <SettingsGroup footer="Translations load in the background when the provider is configured. English remains available if a translation cannot be loaded.">
          {rows.length === 0 ? (
            <SettingsEmpty text="No language matches that search." icon="language-outline" />
          ) : (
            rows.map((item) => (
              <SettingsChoiceRow
                key={item.code}
                title={item.label}
                subtitle={
                  item.code === stored
                    ? `Current · ${item.english}`
                    : item.english
                }
                selected={item.code === stored}
                onPress={() => choose(item.code)}
              />
            ))
          )}
        </SettingsGroup>
        <SettingsNote
          text={`The app language is ${language.label}. Device language changes do not override this choice.`}
          icon="globe-outline"
        />
      </ScrollView>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

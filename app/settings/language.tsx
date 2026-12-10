/**
 * Language — /settings/language
 *
 * Deep link: instaclone://settings/language
 *
 * 20 languages. Four have real strings in lib/i18n.tsx; the rest are selectable
 * and read in English until their table lands. The choice is stored in
 * AsyncStorage by the LanguageProvider and mirrored in the settings store.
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
    show(
      item.translated
        ? `App language: ${item.label}`
        : `${item.label} selected. Text stays in English until the translation is ready.`
    );
  };

  return (
    <SettingsScreen title="Language" scroll={false}>
      <SettingsSearchField value={query} onChangeText={setQuery} placeholder="Search languages" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        <SectionHeader title={`${SETTINGS_LANGUAGES.length} languages`} />
        <SettingsGroup footer="The app restarts the text on this screen as soon as you choose.">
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
                    : item.translated
                      ? item.english
                      : `${item.english} · English text for now`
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

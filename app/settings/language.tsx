/**
 * Language — /settings/language
 *
 * Deep link: esogram://settings/language
 *
 * Precedence: manual choice > Phone default > English. The checkmark and the
 * active language come from LanguageProvider, the single source of truth. The
 * account settings store only mirrors the effective code for ranking.
 */
import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { getLocales } from 'expo-localization';
import { LANGUAGES, STRINGS, useLanguage } from '@/lib/i18n';
import { phoneLanguageCode, resolveLanguage } from '@/lib/languagePreference';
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

const SUPPORTED_CODES = LANGUAGES.map((item) => item.code);

export default function LanguageScreen() {
  const { language, followsPhone, setLanguage, setPhoneDefault, t } = useLanguage();
  // Languages whose table predates these keys show the English text until they are translated.
  const strings = (t.languageSettings ?? STRINGS['English(US)']!.languageSettings)!;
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

  // Mirrors the effective code into the account settings and ranking locale.
  const mirror = (code: string) => {
    updateSetting('language', code);
    void updateRankingLocale({ language: code });
  };

  const choose = (code: string) => {
    const match = LANGUAGES.find((candidate) => candidate.code === code);
    if (!match) return;
    setLanguage(match);
    mirror(code);
    show(strings.changed);
  };

  const choosePhoneDefault = () => {
    setPhoneDefault();
    const phone = phoneLanguageCode(getLocales()[0]?.languageCode);
    mirror(resolveLanguage({ mode: 'system' }, phone, SUPPORTED_CODES).code);
    show(strings.changed);
  };

  return (
    <SettingsScreen title={strings.title} scroll={false}>
      <SettingsSearchField value={query} onChangeText={setQuery} placeholder={strings.search} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        <SettingsGroup>
          <SettingsChoiceRow
            title={strings.phoneDefault}
            subtitle={strings.phoneDefaultSubtitle}
            selected={followsPhone}
            onPress={choosePhoneDefault}
          />
        </SettingsGroup>
        <SectionHeader title={strings.sectionTitle} />
        <SettingsGroup footer={strings.footer}>
          {rows.length === 0 ? (
            <SettingsEmpty text={strings.noMatch} icon="language-outline" />
          ) : (
            rows.map((item) => {
              const selected = !followsPhone && item.code === language.code;
              return (
                <SettingsChoiceRow
                  key={item.code}
                  title={item.label}
                  subtitle={selected ? `${strings.current} · ${item.english}` : item.english}
                  selected={selected}
                  onPress={() => choose(item.code)}
                />
              );
            })
          )}
        </SettingsGroup>
        <SettingsNote
          text={followsPhone ? strings.noteFollowingPhone : strings.noteManual}
          icon="globe-outline"
        />
      </ScrollView>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

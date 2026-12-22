/**
 * Help — /settings/help
 *
 * Deep link: esogram://settings/help
 *
 * Every row opens an in-app screen. No external browser page is needed.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { HELP_ARTICLES, HELP_LINKS } from '@/lib/mockSafety';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsSearchField,
} from '@/components/settings/ui';
import { go } from '@/utils/navigation';
import { useSettingsPalette } from '@/lib/settingsTheme';

export default function HelpScreen() {
  const palette = useSettingsPalette();
  const [query, setQuery] = useState('');

  const needle = query.trim().toLowerCase();
  const matches = (title: string, keywords: string) =>
    !needle || `${title} ${keywords}`.toLowerCase().includes(needle);

  const links = HELP_LINKS.filter((item) => matches(item.title, item.keywords));
  const articles = HELP_ARTICLES.filter((item) =>
    matches(item.title, `${item.keywords} ${item.topic}`)
  );

  return (
    <SettingsScreen title="Help">
      <SettingsSearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search help articles"
      />

      {needle ? (
        <Text style={[styles.resultCount, { color: palette.secondary }]}>
          {links.length + articles.length} {links.length + articles.length === 1 ? 'result' : 'results'} for
          “{query.trim()}”
        </Text>
      ) : null}

      <SectionHeader title="Help" />
      <SettingsGroup footer="Everything opens inside the app.">
        {links.length === 0 ? (
          <SettingsEmpty text="No help link matches that search." icon="search-outline" />
        ) : (
          links.map((item) => (
            <SettingsRow
              key={item.key}
              title={item.title}
              subtitle={item.subtitle}
              icon={item.icon}
              onPress={() => item.path && go(item.path)}
            />
          ))
        )}
      </SettingsGroup>

      <SectionHeader title="Popular articles" />
      <SettingsGroup>
        {articles.length === 0 ? (
          <SettingsEmpty text="No article matches that search." icon="document-text-outline" />
        ) : (
          articles.map((item) => (
            <SettingsRow
              key={item.id}
              title={item.title}
              subtitle={item.topic}
              icon="reader-outline"
              onPress={() => go(`/help/article/${item.id}`)}
            />
          ))
        )}
      </SettingsGroup>

      <SectionHeader title="Still need help?" />
      <SettingsGroup>
        <SettingsRow
          title="Report a problem"
          subtitle="A form for bugs, abuse and ideas"
          icon="bug-outline"
          onPress={() => go('/help/report-problem')}
        />
        <SettingsRow
          title="Send diagnostics"
          subtitle="Freeze and crash log, Report ID, copy or share"
          icon="pulse-outline"
          onPress={() => go('/help/diagnostics')}
        />
      </SettingsGroup>
      <SettingsNote
        text="Reports are anonymous. The person you report is not told who reported them."
        icon="eye-off-outline"
      />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  resultCount: { fontSize: 12, paddingHorizontal: 16, paddingTop: 10 },
});

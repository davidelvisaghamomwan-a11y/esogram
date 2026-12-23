/**
 * Help Center — /help
 *
 * All help articles in one in-app screen, with search and direct links to the
 * legal pages, Safety Center and the report form.
 */
import { useState } from 'react';
import { Text, View } from 'react-native';
import { HELP_ARTICLES } from '@/lib/mockSafety';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsSearchField,
} from '@/components/settings/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { go } from '@/utils/navigation';

export default function HelpCenterScreen() {
  const palette = useSettingsPalette();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const articles = HELP_ARTICLES.filter((item) =>
    !needle || `${item.title} ${item.keywords} ${item.topic} ${item.body}`.toLowerCase().includes(needle)
  );

  return (
    <SettingsScreen title="Help Center">
      <SettingsSearchField value={query} onChangeText={setQuery} placeholder="Search help articles" />
      {needle ? (
        <Text style={{ color: palette.secondary, fontSize: 12, paddingHorizontal: 16, paddingTop: 10 }}>
          {articles.length} {articles.length === 1 ? 'result' : 'results'} for “{query.trim()}”
        </Text>
      ) : null}

      <SectionHeader title="Articles" />
      <SettingsGroup>
        {articles.length === 0 ? (
          <SettingsEmpty text="No article matches that search." icon="search-outline" />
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

      <SectionHeader title="More help" />
      <SettingsGroup>
        <SettingsRow
          title="Delete your account"
          subtitle="Permanent deletion steps, 30-day window, email request"
          icon="trash-outline"
          onPress={() => go('/help/delete-account')}
        />
        <SettingsRow
          title="Safety Center"
          subtitle="Blocked, hidden words, who can reach you"
          icon="shield-checkmark-outline"
          onPress={() => go('/settings/safety')}
        />
        <SettingsRow
          title="Account Status"
          subtitle="Violations and appeals"
          icon="alert-circle-outline"
          onPress={() => go('/settings/account-status')}
        />
        <SettingsRow
          title="Report a Problem"
          subtitle="Tell us what went wrong"
          icon="bug-outline"
          onPress={() => go('/help/report-problem')}
        />
        <SettingsRow
          title="Privacy Policy"
          icon="document-text-outline"
          onPress={() => go('/privacy-policy')}
        />
        <SettingsRow
          title="Terms of Use"
          icon="document-outline"
          onPress={() => go('/help/terms')}
        />
        <SettingsRow
          title="Community Guidelines"
          icon="people-outline"
          onPress={() => go('/help/guidelines')}
        />
      </SettingsGroup>
      <View style={{ height: 8 }} />
      <SettingsNote text="All help pages work in the app and on esogram.com." icon="globe-outline" />
    </SettingsScreen>
  );
}

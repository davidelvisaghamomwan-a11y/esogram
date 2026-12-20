/**
 * Help — /settings/help
 *
 * Deep link: esogram://settings/help
 *            https://esogram.app/settings/help
 *
 * A search field, seven quick links and a short answer for each article.
 * External pages open with Linking; in-app pages use their own route, so every
 * row here is also a deep link target.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { useSettingsPalette } from '@/lib/settingsTheme';

export default function HelpScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');
  const [article, setArticle] = useState<string | null>(null);

  const needle = query.trim().toLowerCase();
  const matches = (title: string, keywords: string) =>
    !needle || `${title} ${keywords}`.toLowerCase().includes(needle);

  const links = HELP_LINKS.filter((item) => matches(item.title, item.keywords));
  const articles = HELP_ARTICLES.filter((item) =>
    matches(item.title, `${item.keywords} ${item.topic}`)
  );
  const current = HELP_ARTICLES.find((item) => item.id === article);

  const openLink = (item: (typeof HELP_LINKS)[number]) => {
    if (item.path) {
      go(item.path);
      return;
    }
    if (item.url) {
      void Linking.openURL(item.url).catch(() => show('Could not open that page.'));
    }
  };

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
      <SettingsGroup footer="The Help Center opens in the browser. Everything else stays in the app.">
        {links.length === 0 ? (
          <SettingsEmpty text="No help link matches that search." icon="search-outline" />
        ) : (
          links.map((item) => (
            <SettingsRow
              key={item.key}
              title={item.title}
              subtitle={item.subtitle}
              icon={item.icon}
              onPress={() => openLink(item)}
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
              onPress={() => setArticle(item.id)}
            />
          ))
        )}
      </SettingsGroup>

      <SectionHeader title="Still need help?" />
      <SettingsGroup>
        <SettingsRow
          title="Contact Us"
          subtitle="Send a message directly to the Esogram support team"
          icon="mail-outline"
          onPress={() => go('/settings/contact')}
        />
        <SettingsRow
          title="Report a problem"
          subtitle="A form for bugs, abuse and ideas"
          icon="bug-outline"
          onPress={() => go('/help/report-problem')}
        />
      </SettingsGroup>
      <SettingsNote
        text="Reports are anonymous. The person you report is not told who reported them."
        icon="eye-off-outline"
      />

      <Sheet visible={article !== null} onClose={() => setArticle(null)} title={current?.title}>
        <View style={styles.articleHead}>
          <Ionicons name="reader-outline" size={16} color={palette.secondary} />
          <Text style={[styles.articleTopic, { color: palette.secondary }]}>{current?.topic}</Text>
        </View>
        <Text style={[styles.article, { color: palette.text }]}>{current?.body}</Text>
        <Pressable
          onPress={() => {
            setArticle(null);
            void Linking.openURL('https://esogram.app/help').catch(() => show('Could not open that page.'));
          }}
          accessibilityRole="link"
          style={styles.articleLink}>
          <Text style={[styles.articleLinkText, { color: palette.accent }]}>Read more in the Help Center</Text>
        </Pressable>
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  resultCount: { fontSize: 12, paddingHorizontal: 16, paddingTop: 10 },
  article: { fontSize: 15, lineHeight: 23, paddingVertical: 8 },
  articleHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 },
  articleTopic: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.3 },
  articleLink: { paddingVertical: 14 },
  articleLinkText: { fontSize: 14, fontWeight: '700' },
});

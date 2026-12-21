/**
 * Help article — /help/article/:id
 *
 * Shows one help article inside the app, with a link back to the Help Center.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { HELP_ARTICLES } from '@/lib/mockSafety';
import {
  SectionHeader,
  SettingsButton,
  SettingsEmpty,
  SettingsGroup,
  SettingsScreen,
} from '@/components/settings/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { go } from '@/utils/navigation';

export default function HelpArticleScreen() {
  const palette = useSettingsPalette();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const article = HELP_ARTICLES.find((item) => item.id === id);

  return (
    <SettingsScreen title={article?.title ?? 'Help article'}>
      {article ? (
        <>
          <SectionHeader title={article.topic} />
          <SettingsGroup>
            <View style={styles.body}>
              <Text style={[styles.title, { color: palette.text }]}>{article.title}</Text>
              <Text style={[styles.text, { color: palette.text }]}>{article.body}</Text>
            </View>
          </SettingsGroup>
          <SectionHeader title="More help" />
          <SettingsGroup>
            <View style={styles.action}>
              <SettingsButton label="Open Help Center" onPress={() => go('/help')} />
            </View>
            <View style={styles.action}>
              <SettingsButton
                label="Report a problem"
                variant="secondary"
                onPress={() => go('/help/report-problem')}
              />
            </View>
          </SettingsGroup>
        </>
      ) : (
        <SettingsEmpty text="This article is not available." icon="document-text-outline" />
      )}
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingVertical: 16, gap: 10 },
  title: { fontSize: 17, fontWeight: '700' },
  text: { fontSize: 15, lineHeight: 23 },
  action: { paddingHorizontal: 16, paddingVertical: 8 },
});

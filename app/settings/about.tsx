/**
 * About — /settings/about
 *
 * Deep link: esogram://settings/about
 *
 * Version, developer and the legal pages. Every legal link opens inside the
 * app and also works at the same path on esogram.com.
 */
import Constants from 'expo-constants';
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { ABOUT_LINKS } from '@/lib/settingsData';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { go } from '@/utils/navigation';

export default function AboutScreen() {
  const palette = useSettingsPalette();
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const build = Constants.expoConfig?.android?.versionCode ?? 1;

  return (
    <SettingsScreen title="About">
      <View style={styles.hero}>
        <Text style={[styles.wordmark, { color: palette.text }]}>Esogram</Text>
        <Text style={[styles.version, { color: palette.secondary }]}>
          Version {version} · Build {String(build)}
        </Text>
      </View>

      <SectionHeader title="App" />
      <SettingsGroup>
        <SettingsRow
          title="Developer"
          subtitle="Esogram team · Cloudflare Worker and Expo"
          icon="code-slash-outline"
          showChevron={false}
        />
      </SettingsGroup>

      <SectionHeader title="Legal" />
      <SettingsGroup>
        {ABOUT_LINKS.map((link) => (
          <SettingsRow
            key={link.key}
            title={link.title}
            icon="document-text-outline"
            onPress={() => go(link.path)}
          />
        ))}
      </SettingsGroup>

      <SettingsNote
        text="Esogram is an independent social app, unaffiliated with Instagram or Facebook."
        icon="information-circle-outline"
      />
      <SettingsNote
        text="Deep links: esogram://settings and https://esogram.com/settings open this menu from another app or the web."
        icon="link-outline"
      />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: 28, gap: 6 },
  wordmark: { fontSize: 34, fontWeight: '700', letterSpacing: -1 },
  version: { fontSize: 12 },
});

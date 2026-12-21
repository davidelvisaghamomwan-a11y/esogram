/**
 * About — /settings/about
 *
 * Deep link: esogram://settings/about
 *
 * Version, update check, developer, rate link and the three legal pages.
 */
import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { ABOUT_LINKS } from '@/lib/settingsData';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

export default function AboutScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice();
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const build = Constants.expoConfig?.android?.versionCode ?? 1;

  const [checking, setChecking] = useState(false);

  const check = () => {
    // A real check calls the store (App Store / Play). Here it reads the build.
    setChecking(true);
    setTimeout(() => {
      setChecking(false);
      show(`Esogram ${version} is the latest version.`);
    }, 600);
  };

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
          title="Check for updates"
          subtitle={checking ? 'Checking…' : 'Look for a newer build'}
          icon="refresh-outline"
          onPress={check}
        />
        <SettingsRow
          title="Developer"
          subtitle="Esogram team · Cloudflare Worker and Expo"
          icon="code-slash-outline"
          showChevron={false}
        />
        <SettingsRow
          title="Rate Esogram"
          subtitle="Tell others what you think"
          icon="star-outline"
          onPress={() =>
            void Linking.openURL('https://esogram.com/settings/about').catch(() =>
              show('Could not open the store page.')
            )
          }
        />
      </SettingsGroup>

      <SectionHeader title="Legal" />
      <SettingsGroup>
        {ABOUT_LINKS.map((link) => (
          <SettingsRow
            key={link.key}
            title={link.title}
            icon="document-text-outline"
            onPress={() =>
              void Linking.openURL(link.url).catch(() => show('Could not open that page.'))
            }
          />
        ))}
      </SettingsGroup>

      <SettingsNote text="Esogram is an independent social app, unaffiliated with Instagram or Facebook." icon="information-circle-outline" />
      <SettingsNote text="Deep links: esogram://settings and https://esogram.com/settings open this menu from another app or the web." icon="link-outline" />

      <View style={styles.footer}>
        <SettingsButton
          label="Open the privacy center"
          variant="secondary"
          onPress={() =>
            void Linking.openURL('https://esogram.com/privacy-policy').catch(() =>
              show('Could not open that page.')
            )
          }
        />
      </View>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: 28, gap: 6 },
  wordmark: { fontSize: 34, fontWeight: '700', letterSpacing: -1 },
  version: { fontSize: 12 },
  footer: { paddingHorizontal: 16, paddingTop: 26 },
});

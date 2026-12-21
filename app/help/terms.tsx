/**
 * Terms of Use — /help/terms
 * In-app legal page. No browser needed.
 */
import { StyleSheet, Text, View } from 'react-native';
import { SettingsScreen } from '@/components/settings/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';

const SECTIONS = [
  {
    title: '1. About Esogram',
    body: 'Esogram is a social app for sharing photos, videos, stories and reels, and for talking with other people. By making an account or using Esogram, you agree to these Terms of Use and to our Community Guidelines and Privacy Policy.',
  },
  {
    title: '2. Your account',
    body: 'You must be 13 or older to use Esogram. Give true information when you create an account, including a real email address and date of birth. Keep your password private. You are responsible for what happens on your account. Tell us if someone else can sign in to it.',
  },
  {
    title: '3. What you can post',
    body: 'You keep the rights to the content you create and share. By posting, you give Esogram permission to host, show and deliver that content inside the app to the audience you choose. Only post content you have the right to share. Do not post content that is illegal, hateful, harassing, sexual with minors, violent or misleading.',
  },
  {
    title: '4. Respect other people',
    body: 'Do not bully, threaten or impersonate anyone. Do not send spam, run scams or collect other people\'s private information. Do not use Esogram to break the law or to harm people or animals.',
  },
  {
    title: '5. Moderation and enforcement',
    body: 'We may review reports and remove content that breaks these terms or the Community Guidelines. We may limit features, restrict an account or suspend an account when needed. Where the rules allow, you can appeal a decision in Account Status.',
  },
  {
    title: '6. Your data and privacy',
    body: 'Our Privacy Policy explains what information we collect, how we use it, who processes it and how you can ask for a copy or deletion of your data. Some details, such as your email, phone number and date of birth, stay private and are used for account and security purposes.',
  },
  {
    title: '7. Ending your use',
    body: 'You can stop using Esogram at any time and delete your account in Settings. We may stop providing the service or remove features in the future. When an account is deleted, old content may still exist in backups, legal records or copies other people made.',
  },
  {
    title: '8. Changes to these terms',
    body: 'We may update these terms when Esogram changes or when the law requires it. The latest version is always published on this page with its updated date. If you keep using Esogram after a change, you accept the updated terms.',
  },
  {
    title: '9. Contact',
    body: 'Questions about these terms? Use Report a Problem in Help or email esogramsupportapp@gmail.com.',
  },
];

export default function TermsScreen() {
  const palette = useSettingsPalette();
  return (
    <SettingsScreen title="Terms of Use">
      <View style={styles.page}>
        <Text style={[styles.updated, { color: palette.secondary }]}>Last updated: 21 December 2026</Text>
        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={[styles.heading, { color: palette.text }]}>{section.title}</Text>
            <Text style={[styles.body, { color: palette.text }]}>{section.body}</Text>
          </View>
        ))}
      </View>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24 },
  updated: { fontSize: 12, marginBottom: 14 },
  section: { marginBottom: 16, gap: 6 },
  heading: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 21 },
});

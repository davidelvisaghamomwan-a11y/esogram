/**
 * Community Guidelines — /help/guidelines
 * In-app page. No browser needed.
 */
import { StyleSheet, Text, View } from 'react-native';
import { SettingsScreen } from '@/components/settings/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';

const SECTIONS = [
  {
    title: 'Be real',
    body: 'Use your own identity and do not impersonate other people, brands or organisations. Do not make fake accounts. Do not post misleading links, scams or content that could trick people into giving away money, passwords or personal details.',
  },
  {
    title: 'Keep people safe',
    body: 'Do not threaten, bully, harass or encourage violence. Do not post content that promotes self-harm, eating disorders or dangerous acts. Do not share anyone\'s private information without their permission.',
  },
  {
    title: 'Respect every person',
    body: 'Do not attack people based on their race, ethnicity, religion, disability, gender, sexual orientation or other identity. Hate speech, slurs and harmful stereotypes are not allowed.',
  },
  {
    title: 'Protect minors',
    body: 'Esogram is for people 13 and older. Never post sexual content involving minors or ask a minor to share private photos or details. Report any content that puts a young person at risk.',
  },
  {
    title: 'Share content you have the right to share',
    body: 'Post photos, videos and music that you made or that you have permission to use. Do not upload stolen content or content that breaks copyright, trademark or other rights.',
  },
  {
    title: 'No spam or manipulation',
    body: 'Do not flood people with unwanted messages, fake likes, fake followers or repetitive comments. Do not use automation or tricks to get around limits or to boost reach dishonestly.',
  },
  {
    title: 'What happens if you break the rules',
    body: 'Reports are reviewed by our safety team. Depending on the problem and your history, content may be removed and features may be limited. Severe or repeated problems can lead to account suspension. You can check your standing in Account Status and appeal where available.',
  },
  {
    title: 'Report a problem',
    body: 'Tap the three dots on a post, comment or profile to report it. For anything else, use Report a Problem in Help. Reports are anonymous, and the person you report is not told who reported them.',
  },
];

export default function GuidelinesScreen() {
  const palette = useSettingsPalette();
  return (
    <SettingsScreen title="Community Guidelines">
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

import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';

const sections = [
  { title: '1. About Esogram and acceptance', body: 'Esogram is a social networking service for creating profiles, sharing photos and videos, publishing Stories and Reels, communicating with other users, and discovering content. By creating an account, accessing, or using Esogram, you agree to these Terms of Service. If you do not agree, do not use the service.' },
  { title: '2. Eligibility and your account', body: 'You must be at least 13 years old to use Esogram, or the higher minimum age required in your country. You must provide accurate registration information, keep it up to date, protect your sign-in credentials, and promptly tell us if you suspect unauthorized access. You are responsible for activity carried out through your account, except where applicable law provides otherwise. Do not impersonate another person or create an account for someone without authority.' },
  { title: '3. Your content and permissions', body: 'You retain ownership of content you create and post. When you upload or share content, you grant Esogram a non-exclusive, worldwide, royalty-free, sublicensable license to host, store, reproduce, adapt for technical formatting, display, distribute, and make that content available solely as needed to operate, secure, promote, and improve Esogram and the features you choose to use. This license ends when the content is deleted from our systems, subject to reasonable backup, legal, and safety retention. You confirm that you have the rights and permissions needed to share your content.' },
  { title: '4. Acceptable use and safety', body: 'You must follow applicable laws and our Community Guidelines. Do not use Esogram to threaten, harass, exploit, defraud, stalk, or harm others; share child sexual abuse material; promote violence or dangerous wrongdoing; infringe intellectual property or privacy rights; distribute malware; manipulate engagement; scrape or harvest data without permission; send spam; or interfere with the service. Do not attempt to access accounts, systems, or data without authorization.' },
  { title: '5. Music, media and third-party material', body: 'Some music, effects, media, links, or services may be provided by third parties and may be subject to separate terms or geographic restrictions. You are responsible for ensuring that your use and sharing of third-party material is authorized. Features and availability may vary by device, location, and rights-holder restrictions.' },
  { title: '6. Moderation and enforcement', body: 'We may review content and account activity in response to reports, safety signals, legal obligations, or suspected violations. We may remove or limit content, restrict features, suspend accounts, or disable access where reasonably necessary to protect users, comply with law, or enforce these terms and our Community Guidelines. Where available, you may appeal through the in-app account status or support process. We do not promise to monitor every item of content.' },
  { title: '7. Privacy and data', body: 'Our Privacy Policy explains what information we collect, how we use and share it, and the choices and rights available to you. You can manage certain account settings in the app and request account deletion using the instructions at esogram.com/delete-account. Deleting content may not remove copies that other users have independently saved or shared.' },
  { title: '8. Advertising and monetization', body: 'Esogram may display advertising and may offer optional rewards or creator monetization features. Ad availability, eligibility, rewards, and payment features may vary by region and provider. Do not engage in fraudulent activity, artificial traffic, or manipulation of advertising or reward systems. Any separate program rules shown to you also apply.' },
  { title: '9. Availability, changes and termination', body: 'We work to keep Esogram available and secure, but we do not guarantee uninterrupted or error-free operation. We may add, change, suspend, or discontinue features for operational, safety, legal, or business reasons. You may stop using Esogram and request account deletion at any time. We may suspend or terminate access in accordance with these terms and applicable law.' },
  { title: '10. Disclaimers and liability', body: 'To the extent permitted by law, Esogram is provided on an “as available” basis and we disclaim warranties that cannot lawfully be excluded. Nothing in these terms excludes or limits liability that cannot be excluded under applicable law, including mandatory consumer rights, liability for intentional misconduct, or other non-excludable liability. Where liability may lawfully be limited, Esogram is not responsible for indirect or consequential loss.' },
  { title: '11. Changes to these terms', body: 'We may update these terms to reflect changes to Esogram, our practices, or applicable law. We will publish the updated version on this page and revise the “Last updated” date. Where required, we will provide additional notice or seek your consent. Continued use after an update takes effect means you accept the revised terms, to the extent permitted by law.' },
  { title: '12. Governing law and contact', body: 'These terms are subject to mandatory consumer protection rights and other rules that apply in your country. Nothing in this section takes away rights you cannot waive under applicable law. For questions or complaints, contact esogramsupportapp@gmail.com.' },
];

export default function TermsOfServicePage() {
  return (
    <>
      <Stack.Screen options={{ title: 'Terms of Service', headerShown: false }} />
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.container}>
          <Text style={styles.brand}>ESOGRAM</Text>
          <Text style={styles.eyebrow}>LEGAL</Text>
          <Text accessibilityRole="header" style={styles.title}>Terms of Service</Text>
          <Text style={styles.lead}>These terms explain the rules for using Esogram, your responsibilities, and how the service works.</Text>
          <Text style={styles.updated}>Last updated: 23 December 2026</Text>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Please read these terms</Text>
            <Text style={styles.body}>By creating an account or using Esogram, you agree to these Terms of Service and our Community Guidelines and Privacy Policy.</Text>
          </View>
          {sections.map((section) => (
            <View key={section.title} style={styles.section}>
              <Text style={styles.heading}>{section.title}</Text>
              <Text style={styles.body}>{section.body}</Text>
            </View>
          ))}
          <View style={styles.footer}>
            <Text style={styles.footerTitle}>Questions about these terms?</Text>
            <Text style={styles.body}>Contact Esogram Support at esogramsupportapp@gmail.com.</Text>
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL('mailto:esogramsupportapp@gmail.com?subject=Esogram%20Terms%20of%20Service')}>
              <Text style={styles.link}>Email Esogram Support</Text>
            </Pressable>
            <Text style={styles.copyright}>© 2026 Esogram. All rights reserved.</Text>
          </View>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F6FA' },
  content: { paddingHorizontal: 18, paddingTop: 42, paddingBottom: 64, alignItems: 'center' },
  container: { width: '100%', maxWidth: 820 },
  brand: { color: '#6657D9', fontSize: 13, fontWeight: '900', letterSpacing: 2.2, marginBottom: 28 },
  eyebrow: { color: '#6657D9', fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10 },
  title: { color: '#171923', fontSize: 36, lineHeight: 43, fontWeight: '800', letterSpacing: -1 },
  lead: { color: '#626879', fontSize: 16, lineHeight: 25, marginTop: 14, maxWidth: 720 },
  updated: { color: '#858A98', fontSize: 12, marginTop: 12, marginBottom: 20 },
  notice: { backgroundColor: '#EFEDFF', borderRadius: 16, padding: 20, marginBottom: 12 },
  noticeTitle: { color: '#332879', fontSize: 16, fontWeight: '800', marginBottom: 7 },
  section: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E7E8EF', padding: 21, marginTop: 12 },
  heading: { color: '#171923', fontSize: 17, fontWeight: '800', marginBottom: 9 },
  body: { color: '#626879', fontSize: 14, lineHeight: 23 },
  footer: { paddingHorizontal: 4, paddingTop: 28, paddingBottom: 10 },
  footerTitle: { color: '#171923', fontSize: 16, fontWeight: '800', marginBottom: 7 },
  link: { color: '#6657D9', fontSize: 14, fontWeight: '800', marginTop: 12 },
  copyright: { color: '#858A98', fontSize: 11, marginTop: 26 },
});

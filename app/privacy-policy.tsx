import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';

const sections = [
  {
    title: '1. Who we are',
    paragraphs: [
      'Esogram is a social networking application that lets people create profiles, share photos and videos, publish stories and reels, communicate with other users, and discover content.',
      'For privacy questions or requests, contact us at esogramsupportapp@gmail.com.',
    ],
  },
  {
    title: '2. Information we collect',
    paragraphs: [
      'Account and profile information: information you provide when registering or editing your profile, such as your name, username, email address, profile photo, biography, and account settings.',
      'Content and communications: photos, videos, captions, comments, stories, reels, messages, reactions, and other material you choose to create, send, or share. The people who can see this information depend on the audience and privacy settings you select.',
      'Usage and technical information: app interactions, timestamps, device and app details, diagnostic information, and security events needed to operate, protect, and troubleshoot Esogram.',
      'Location information: approximate or precise location may be processed when you choose to use a location-based feature and grant the relevant device permission. You can manage location permission in your device settings.',
      'Notification information: device push tokens and notification preferences are used to deliver notifications you enable.',
    ],
  },
  {
    title: '3. How we use information',
    paragraphs: [
      'We use information to create and secure accounts, authenticate sign-ins, operate profiles and social features, deliver content and messages, store and display media, provide notifications, remember your settings, moderate harmful or abusive activity, prevent fraud, troubleshoot problems, and improve the reliability of Esogram.',
      'We use information for advertising, including requesting and displaying ads and measuring ad performance where permitted. Advertising choices and consent controls are presented where required by applicable law.',
      'We may also use information to respond to support requests, comply with legal obligations, and protect users, Esogram, and the public.',
    ],
  },
  {
    title: '4. Services that process information',
    paragraphs: [
      'Firebase Authentication, provided by Google, is used to authenticate accounts. Firebase Cloud Messaging may process device tokens and notification data to deliver push notifications.',
      'Cloudflare provides infrastructure used by Esogram to process application requests and store application data and media. This includes Cloudflare Workers, D1 database storage, and R2 object storage.',
      'Google Mobile Ads (AdMob) and InMobi are used to request and display advertisements. Google, InMobi, and their advertising partners may process device identifiers, IP address, ad interaction information, and other data described in their disclosures and the advertising consent choices you make.',
      'These providers process information to provide their services to Esogram, subject to their terms, privacy documentation, and applicable data protection requirements. We do not sell your personal information.',
    ],
  },
  {
    title: '5. Advertising and consent in Europe',
    paragraphs: [
      'For users in the European Economic Area, the United Kingdom, and Switzerland, Esogram uses Google’s User Messaging Platform (UMP) to present relevant consent choices before requesting ads when required. Where a valid IAB Transparency and Consent Framework signal is available, the InMobi SDK reads the applicable consent signal. Esogram does not request InMobi ads until its consent gate allows ad requests. Depending on your choices and applicable requirements, ads may be personalized or non-personalized, or ad requests may be limited.',
      'You can review or change available advertising consent choices through the consent message when it is presented. You can also use your device settings to limit advertising identifiers where your operating system provides that option.',
      'Google explains its data practices in the Google Privacy Policy at https://policies.google.com/privacy and its advertising controls at https://adssettings.google.com/.',
    ],
  },
  {
    title: '6. When information is shared',
    paragraphs: [
      'Your content is shared with the audience indicated by the feature and privacy settings you choose. For example, public posts may be visible to people who do not follow you, while private-account content is limited according to the app’s privacy controls.',
      'We share information with the service providers described above when they need it to operate Esogram. We may also disclose information when required by law, to respond to valid legal requests, or to protect the rights, safety, and security of users and others.',
      'We do not sell personal information to advertisers or data brokers.',
    ],
  },
  {
    title: '7. International processing',
    paragraphs: [
      'Our service providers may process information in countries other than the country where you live. Where applicable, appropriate safeguards are used for international transfers in accordance with data protection law.',
    ],
  },
  {
    title: '8. How long we keep information',
    paragraphs: [
      'We keep information for as long as needed to provide the service, maintain account security, meet legal obligations, resolve disputes, and enforce our agreements. When you delete content or request account deletion, we take steps to remove it from active systems. Copies may remain for a limited period in backups, security records, or where retention is legally required.',
    ],
  },
  {
    title: '9. Your privacy rights and choices',
    paragraphs: [
      'Depending on where you live, you may have rights to access, correct, delete, restrict, or object to certain processing of your personal information, and to receive a copy of information you provided. Where processing is based on consent, you may withdraw that consent without affecting processing that took place before withdrawal.',
      'You can manage profile visibility, content audiences, notifications, and device permissions through Esogram and your device settings. You can request access, correction, or deletion by contacting esogramsupportapp@gmail.com. You may also have the right to complain to your local data protection authority.',
    ],
  },
  {
    title: '10. Account and content deletion',
    paragraphs: [
      'You can request deletion of your Esogram account and associated personal data at https://esogram.com/delete-account, including if you cannot sign in to the app. You may also delete your account in the app under Settings → Account → Delete account. We verify account ownership before processing an external request. The in-app flow includes a 30-day period in which a pending deletion can be cancelled by signing back in.',
      'After a verified request is processed, account information and associated personal data are removed or de-identified from active systems, subject to the retention exceptions described above. Some information may remain in protected backups for a limited period or be retained where required for legal compliance, security, fraud prevention, or dispute resolution. Content already copied, shared, or captured by other users may not be removable from their devices or accounts.',
    ],
  },
  {
    title: '11. Security',
    paragraphs: [
      'We use technical and organizational measures designed to protect information, including authenticated access and service-provider security controls. No internet transmission or storage system can be guaranteed to be completely secure.',
    ],
  },
  {
    title: '12. Children',
    paragraphs: [
      'Esogram is not intended for children who are below the minimum age permitted to use the service under the laws that apply to them. If you believe a child has provided personal information inappropriately, contact us at esogramsupportapp@gmail.com so we can review the request.',
    ],
  },
  {
    title: '13. Changes to this policy',
    paragraphs: [
      'We may update this Privacy Policy as Esogram’s features, providers, or legal requirements change. The latest version will be published on this page with its updated date.',
    ],
  },
  {
    title: '14. Contact',
    paragraphs: [
      'For privacy questions, data requests, or complaints, email esogramsupportapp@gmail.com.',
      'Privacy Policy URL: https://esogram.com/privacy-policy',
    ],
  },
];

export default function PrivacyPolicyScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Privacy Policy', headerShown: false }} />
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.brand}>ESOGRAM</Text>
          <Text style={styles.title}>Privacy Policy</Text>
          <Text style={styles.updated}>Last updated: 19 December 2026</Text>
          <Text style={styles.intro}>
            This Privacy Policy explains how Esogram collects, uses, stores, and shares information when you use our mobile application and related services. Please read it carefully.
          </Text>
        </View>
        <View style={styles.document}>
          {sections.map((section) => (
            <View key={section.title} style={styles.section}>
              <Text style={styles.heading}>{section.title}</Text>
              {section.paragraphs.map((paragraph, index) => (
                <Text key={index} style={styles.paragraph}>{paragraph}</Text>
              ))}
            </View>
          ))}
          <View style={styles.footer}>
            <Text style={styles.footerText}>© 2026 Esogram. All rights reserved.</Text>
            <Text style={styles.footerLink}>esogramsupportapp@gmail.com</Text>
          </View>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f4f5f8' },
  content: { paddingHorizontal: 18, paddingTop: 42, paddingBottom: 64, alignItems: 'center' },
  header: { width: '100%', maxWidth: 880, paddingHorizontal: 4, paddingBottom: 24 },
  brand: { color: '#6558d3', fontSize: 13, fontWeight: '800', letterSpacing: 2.4, marginBottom: 12 },
  title: { color: '#171923', fontSize: 34, lineHeight: 42, fontWeight: '800', letterSpacing: -0.8 },
  updated: { color: '#687083', fontSize: 13, marginTop: 9, marginBottom: 18 },
  intro: { color: '#454b5a', fontSize: 16, lineHeight: 26 },
  document: { width: '100%', maxWidth: 880, backgroundColor: '#ffffff', borderRadius: 18, paddingHorizontal: 22, paddingVertical: 26, borderWidth: 1, borderColor: '#e8eaf0' },
  section: { marginBottom: 24 },
  heading: { color: '#202333', fontSize: 18, lineHeight: 25, fontWeight: '700', marginBottom: 9 },
  paragraph: { color: '#4b5262', fontSize: 14, lineHeight: 23, marginBottom: 10 },
  footer: { borderTopWidth: 1, borderTopColor: '#eceef3', paddingTop: 18, marginTop: 2 },
  footerText: { color: '#7b8291', fontSize: 12, marginBottom: 6 },
  footerLink: { color: '#6558d3', fontSize: 13, fontWeight: '600' },
});

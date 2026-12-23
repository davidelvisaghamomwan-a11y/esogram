import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactNode } from 'react';
import { Stack, useRouter } from 'expo-router';

const INK = '#171923';
const MUTED = '#626879';
const PURPLE = '#6657D9';
const LINE = '#E7E8EF';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Paragraph({ children }: { children: React.ReactNode }) {
  return <Text style={styles.paragraph}>{children}</Text>;
}

function Step({ number, title, body }: { number: string; title: string; body: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.number}><Text style={styles.numberText}>{number}</Text></View>
      <View style={styles.stepCopy}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.paragraph}>{body}</Text>
      </View>
    </View>
  );
}

export default function DeleteAccountInstructionsScreen() {
  const router = useRouter();

  const emailSupport = () => {
    void Linking.openURL(
      'mailto:esogramsupportapp@gmail.com?subject=Esogram%20account%20deletion%20request&body=I%20would%20like%20to%20request%20deletion%20of%20my%20Esogram%20account.%0A%0AUsername%3A%20%0AEmail%20associated%20with%20my%20account%3A%20'
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Delete your Esogram account', headerShown: false }} />
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.container}>
          <Text style={styles.brand}>ESOGRAM</Text>
          <Text style={styles.eyebrow}>ACCOUNT &amp; PRIVACY</Text>
          <Text accessibilityRole="header" style={styles.title}>Delete your Esogram account</Text>
          <Text style={styles.lead}>
            You can request deletion from inside the Esogram app. If you cannot access your account,
            you can contact our support team using the email address below.
          </Text>

          <View style={styles.primaryCard}>
            <Text style={styles.cardTitle}>Delete from the app</Text>
            <Text style={styles.cardBody}>
              Sign in to the account you want to delete, then follow the account deletion steps.
              You will be asked to choose a reason and confirm your request.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/settings/account/delete')}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
              <Text style={styles.primaryButtonText}>Open account deletion settings</Text>
            </Pressable>
          </View>

          <Section title="How to request deletion">
            <Step number="1" title="Open Settings" body="In Esogram, open your profile, then open Settings and choose the account section." />
            <Step number="2" title="Choose Delete account" body="Open Login and account → Delete account. Deactivation is temporary and is different from deletion." />
            <Step number="3" title="Confirm your request" body="Choose a reason, complete the confirmation steps shown in the app, and confirm the deletion request." />
            <Step number="4" title="Understand the 30-day window" body="Your account enters pending deletion. You can cancel the request by signing back in within 30 days. After that window, the account is scheduled for permanent deletion." />
          </Section>

          <Section title="If you cannot sign in">
            <Paragraph>
              Send an email from the email address associated with your Esogram account to
              esogramsupportapp@gmail.com. Include your username and state clearly that you want
              your account and associated personal data deleted. Do not send your password or
              verification codes. We may ask for information reasonably needed to verify that you
              own the account before processing the request.
            </Paragraph>
            <Pressable
              accessibilityRole="button"
              onPress={emailSupport}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>Email account deletion support</Text>
            </Pressable>
            <Text style={styles.email}>esogramsupportapp@gmail.com</Text>
          </Section>

          <Section title="What data is deleted">
            <Paragraph>
              Once deletion is completed, Esogram deletes or de-identifies personal data associated
              with the account from active systems, including the profile and account details,
              uploaded photos and videos, posts, stories, reels, comments, likes, and follower
              relationships, subject to the exceptions described below.
            </Paragraph>
          </Section>

          <Section title="What may be retained">
            <Paragraph>
              Some information may be retained for a limited period in backups, security and fraud
              prevention records, dispute records, or where retention is required or permitted by
              law. Information other users have independently copied, shared, or captured may remain
              on their devices or accounts. These limited exceptions do not mean that your Esogram
              account remains active.
            </Paragraph>
          </Section>

          <Section title="How long does deletion take?">
            <Paragraph>
              The account deletion process includes a 30-day period during which you can cancel the
              request by signing in again. Permanent deletion is scheduled after that period. Any
              additional retention is limited to the purposes described above or legal requirements.
            </Paragraph>
          </Section>

          <View style={styles.footer}>
            <Text style={styles.footerTitle}>Need help?</Text>
            <Text style={styles.footerText}>
              For account deletion questions or privacy requests, contact
              esogramsupportapp@gmail.com.
            </Text>
            <Pressable onPress={() => router.push('/privacy-policy')} accessibilityRole="link">
              <Text style={styles.footerLink}>Read the Esogram Privacy Policy</Text>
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
  brand: { color: PURPLE, fontSize: 13, fontWeight: '900', letterSpacing: 2.2, marginBottom: 28 },
  eyebrow: { color: PURPLE, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10 },
  title: { color: INK, fontSize: 34, lineHeight: 41, fontWeight: '800', letterSpacing: -1, maxWidth: 680 },
  lead: { color: MUTED, fontSize: 16, lineHeight: 25, marginTop: 14, marginBottom: 24, maxWidth: 720 },
  primaryCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 22, marginBottom: 12 },
  cardTitle: { color: INK, fontSize: 19, fontWeight: '800', marginBottom: 8 },
  cardBody: { color: MUTED, fontSize: 14, lineHeight: 22, marginBottom: 18 },
  primaryButton: { backgroundColor: PURPLE, minHeight: 50, borderRadius: 12, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  pressed: { opacity: 0.78 },
  section: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 22, marginTop: 12 },
  sectionTitle: { color: INK, fontSize: 18, fontWeight: '800', marginBottom: 14 },
  paragraph: { color: MUTED, fontSize: 14, lineHeight: 23, marginBottom: 10 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 13, marginBottom: 17 },
  number: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#F0EEFF', alignItems: 'center', justifyContent: 'center' },
  numberText: { color: PURPLE, fontWeight: '800', fontSize: 13 },
  stepCopy: { flex: 1, minWidth: 0 },
  stepTitle: { color: INK, fontSize: 14, fontWeight: '800', marginBottom: 4 },
  secondaryButton: { borderWidth: 1, borderColor: PURPLE, borderRadius: 12, minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
  secondaryButtonText: { color: PURPLE, fontSize: 14, fontWeight: '800' },
  email: { color: MUTED, fontSize: 13, textAlign: 'center', marginTop: 10 },
  footer: { paddingHorizontal: 4, paddingTop: 28, paddingBottom: 10 },
  footerTitle: { color: INK, fontSize: 16, fontWeight: '800', marginBottom: 6 },
  footerText: { color: MUTED, fontSize: 13, lineHeight: 21 },
  footerLink: { color: PURPLE, fontSize: 13, fontWeight: '800', marginTop: 12 },
  copyright: { color: '#858A98', fontSize: 11, marginTop: 26 },
});

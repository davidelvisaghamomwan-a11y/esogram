import { useMemo, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';

const SUPPORT_EMAIL = 'esogramsupportapp@gmail.com';

export default function DeleteAccountRequestPage() {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [details, setDetails] = useState('');
  const mailto = useMemo(() => {
    const subject = encodeURIComponent('Esogram account and personal data deletion request');
    const body = encodeURIComponent([
      'Please help me delete my Esogram account and associated personal data.',
      '',
      `Full name: ${name.trim() || '[your full name]'}`,
      `Esogram username: ${username.trim().replace(/^@/, '') || '[your username]'}`,
      `Account email: ${email.trim() || '[email linked to the account]'}`,
      '',
      'Additional details:',
      details.trim() || 'None',
      '',
      'I understand Esogram may need to verify that I own this account before processing this request.',
    ].join('\n'));
    return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  }, [details, email, name, username]);

  const submit = async () => {
    if (!username.trim() || !email.trim()) {
      Alert.alert('Account details required', 'Enter your Esogram username and the email address linked to your account.');
      return;
    }
    try {
      await Linking.openURL(mailto);
    } catch {
      Alert.alert('Email app unavailable', `Send your request to ${SUPPORT_EMAIL} from the email address linked to your Esogram account.`);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Delete your Esogram account', description: 'Request deletion of your Esogram account and associated personal data.' } as never} />
      <View style={styles.brand}><Text style={styles.brandMark}>e</Text><Text style={styles.brandName}>Esogram</Text></View>
      <Text style={styles.eyebrow}>ACCOUNT & PRIVACY</Text>
      <Text accessibilityRole="header" style={styles.title}>Delete your account and data</Text>
      <Text style={styles.intro}>You can request deletion of your Esogram account and the personal information associated with it, even if you can no longer access the app.</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Request deletion by email</Text>
        <Text style={styles.copy}>Enter the account details below. Esogram will open an email addressed to our support team with your request pre-filled. Review it and press Send in your email app to submit it.</Text>
        <Text style={styles.label}>Full name (optional)</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Your full name" placeholderTextColor="#85858f" style={styles.input} autoCapitalize="words" />
        <Text style={styles.label}>Esogram username *</Text>
        <TextInput value={username} onChangeText={setUsername} placeholder="@username" placeholderTextColor="#85858f" style={styles.input} autoCapitalize="none" autoCorrect={false} />
        <Text style={styles.label}>Email linked to your account *</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor="#85858f" style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
        <Text style={styles.label}>Additional details (optional)</Text>
        <TextInput value={details} onChangeText={setDetails} placeholder="Anything that will help us identify the account" placeholderTextColor="#85858f" style={[styles.input, styles.multiline]} multiline textAlignVertical="top" />
        <Pressable accessibilityRole="button" onPress={submit} style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
          <Text style={styles.buttonText}>Continue to email request</Text>
        </Pressable>
        <Text style={styles.note}>Your request is not sent until you send the email. Do not include your password or verification codes.</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>You can also delete from the app</Text>
        <Text style={styles.copy}>If you can sign in, open Settings → Account → Delete account and follow the confirmation steps. The in-app flow gives you a 30-day period to cancel a pending deletion by signing back in.</Text>
      </View>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>What happens to your data?</Text>
        <Text style={styles.copy}>After we verify your request, we will process deletion of the account and associated personal data from active systems. Some information may be retained where required by law, for security and fraud prevention, to resolve disputes, or in protected backups for a limited period. Content other people have independently copied or shared may remain outside Esogram.</Text>
        <Text style={styles.copy}>We may contact you at the account email address to verify ownership before taking action. We will not ask you to send us your password.</Text>
      </View>
      <View style={styles.footer}>
        <Text style={styles.footerText}>Need help? </Text>
        <Text accessibilityRole="link" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} style={styles.email}>{SUPPORT_EMAIL}</Text>
        <Text style={styles.footerLinks}> · </Text>
        <Text accessibilityRole="link" onPress={() => Linking.openURL('https://esogram.com/privacy-policy')} style={styles.email}>Privacy Policy</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#09090f' },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 22, paddingTop: Platform.OS === 'web' ? 42 : 24, paddingBottom: 56, gap: 18 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 34, height: 34, borderRadius: 11, overflow: 'hidden', backgroundColor: '#FE2C55', color: '#fff', textAlign: 'center', textAlignVertical: 'center', fontSize: 24, fontWeight: '800' },
  brandName: { color: '#fff', fontSize: 19, fontWeight: '700' },
  eyebrow: { color: '#FE6684', fontSize: 11, fontWeight: '800', letterSpacing: 1.8, marginTop: 16 },
  title: { color: '#fff', fontSize: 32, lineHeight: 38, fontWeight: '800' },
  intro: { color: '#c4c4ce', fontSize: 16, lineHeight: 25 },
  card: { backgroundColor: '#171720', borderColor: '#30303b', borderWidth: 1, borderRadius: 18, padding: 18, gap: 11 },
  cardTitle: { color: '#fff', fontSize: 19, fontWeight: '700' },
  copy: { color: '#c4c4ce', fontSize: 14, lineHeight: 22 },
  label: { color: '#f4f4f6', fontSize: 13, fontWeight: '600', marginTop: 4 },
  input: { backgroundColor: '#0e0e15', borderWidth: 1, borderColor: '#393945', borderRadius: 10, paddingHorizontal: 13, paddingVertical: 12, color: '#fff', fontSize: 15 },
  multiline: { minHeight: 88 },
  button: { minHeight: 50, backgroundColor: '#FE2C55', borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 5, paddingHorizontal: 12 },
  buttonPressed: { opacity: 0.82 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  note: { color: '#9999a5', fontSize: 12, lineHeight: 18 },
  section: { gap: 8, paddingVertical: 5 },
  sectionTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingTop: 10 },
  footerText: { color: '#9999a5', fontSize: 13 },
  footerLinks: { color: '#9999a5' },
  email: { color: '#ff6683', fontSize: 13, textDecorationLine: 'underline' },
});

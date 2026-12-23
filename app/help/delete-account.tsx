/**
 * Delete your Esogram account — /help/delete-account
 *
 * Public help page (app + esogram.com) explaining permanent deletion.
 * Matches the design brief: two options, 30-day timeline, download data first.
 *
 * Deep links:
 *   esogram://help/delete-account
 *   https://esogram.com/help/delete-account
 */
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { go, goBack } from '@/utils/navigation';

const SUPPORT_EMAIL = 'esogramsupport@gmail.com';

const COLORS = {
  bg: '#000000',
  card: '#1C1C1E',
  cardBorder: '#2C2C2E',
  text: '#FFFFFF',
  secondary: '#8E8E93',
  blue: '#0A84FF',
  blueBtn: '#0A84FF',
  red: '#FF453A',
  timelineBlue: '#0A84FF',
  timelineRed: '#FF453A',
};

function openMailto() {
  const subject = encodeURIComponent('Account deletion request for Esogram');
  const body = encodeURIComponent(
    `Hello,\n\nPlease delete my Esogram account and the personal data linked to it.\n\nUsername: [your username]\nEmail address (linked to the account): [your email address]\n\nThank you,\n[your name]`
  );
  const url = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  Linking.openURL(url).catch(() => {});
}

export default function DeleteAccountHelpScreen() {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack('/help')}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={26} color={COLORS.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Esogram</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Delete your Esogram account</Text>
        <Text style={styles.lead}>
          This page explains how to permanently delete your Esogram account and the personal data
          linked to it. Start in the app, or by email if you cannot reach it.
        </Text>

        {/* Two options */}
        <View style={styles.optionsRow}>
          <View style={styles.optionCard}>
            <Text style={styles.optionTitle}>Option 1: Delete from the app</Text>
            <Text style={styles.step}>1. Open Esogram and go to Settings.</Text>
            <Text style={styles.step}>2. Choose Delete Account.</Text>
            <Text style={styles.step}>
              3. Give a reason, enter your password, and type DELETE.
            </Text>
            <Text style={styles.step}>
              4. Confirm twice. Your account is then scheduled for deletion.
            </Text>
            <Pressable
              style={styles.primaryBtn}
              onPress={() => go('/settings/account/delete')}
              accessibilityRole="button"
              accessibilityLabel="Delete Account"
            >
              <Text style={styles.primaryBtnText}>Delete Account</Text>
            </Pressable>
          </View>

          <View style={styles.optionCard}>
            <Text style={styles.optionTitle}>Option 2: Request by email</Text>
            <Text style={styles.step}>
              Email {SUPPORT_EMAIL} from the address linked to your account and ask for account
              deletion. Include your username. We may ask you to verify your identity first.
            </Text>
            <Text style={styles.step}>
              You can also use Report a Problem under Help in the app.
            </Text>

            <View style={styles.emailBox}>
              <Text style={styles.emailLabel}>SUBJECT: Account deletion request for Esogram</Text>
              <Text style={styles.emailBody}>
                Hello,{`\n\n`}Please delete my Esogram account and the personal data linked to it.
                {`\n\n`}Username: [your username]{`\n`}Email address (linked to the account): [your
                email address]{`\n\n`}Thank you,{`\n`}[your name]
              </Text>
            </View>

            <Pressable
              style={styles.secondaryBtn}
              onPress={openMailto}
              accessibilityRole="button"
              accessibilityLabel="Open email to request deletion"
            >
              <Ionicons name="mail-outline" size={18} color={COLORS.blue} />
              <Text style={styles.secondaryBtnText}>Email support</Text>
            </Pressable>
          </View>
        </View>

        {/* What happens next */}
        <Text style={styles.sectionTitle}>What happens next</Text>
        <View style={styles.timeline}>
          <TimelineItem
            color={COLORS.timelineBlue}
            label="DAY 0"
            title="Request"
            body="Start in the app or by email."
          />
          <TimelineItem
            color={COLORS.timelineBlue}
            label="DAYS 1–29"
            title="Change your mind"
            body="Your account is hidden from other people. Log in again to cancel."
          />
          <TimelineItem
            color={COLORS.timelineRed}
            label="DAY 30"
            title="Permanent deletion"
            body="Your profile, photos, videos, comments, likes and followers are permanently deleted."
          />
          <TimelineItem
            color={COLORS.secondary}
            label="AFTER"
            title="Copies that remain"
            body="Some copies can stay for a limited time in backups and security records, or where the law requires it."
            last
          />
        </View>

        {/* Download data */}
        <View style={styles.downloadCard}>
          <View style={styles.downloadText}>
            <Text style={styles.downloadTitle}>Download your data first</Text>
            <Text style={styles.downloadBody}>
              The archive includes your photos, videos, comments, messages and profile details.
              Request it before the 30 days end.
            </Text>
          </View>
          <Pressable
            style={styles.downloadBtn}
            onPress={() => go('/settings/data/download')}
            accessibilityRole="button"
            accessibilityLabel="Download Your Data First"
          >
            <Text style={styles.downloadBtnText}>Download Your Data First</Text>
          </Pressable>
        </View>

        {/* Deactivate note */}
        <View style={styles.note}>
          <Text style={styles.noteText}>
            If you only need a break, deactivate your account instead. Deactivation hides your
            profile but keeps your data. Deleting cannot be undone once the 30 days end.
          </Text>
          <Pressable onPress={() => go('/settings/account/deactivate')} style={styles.noteLink}>
            <Text style={styles.noteLinkText}>Deactivate instead →</Text>
          </Pressable>
        </View>

        <Text style={styles.footer}>
          Esogram · Contact {SUPPORT_EMAIL}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function TimelineItem({
  color,
  label,
  title,
  body,
  last,
}: {
  color: string;
  label: string;
  title: string;
  body: string;
  last?: boolean;
}) {
  return (
    <View style={styles.timelineItem}>
      <View style={styles.timelineLeft}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        {!last ? <View style={[styles.line, { backgroundColor: color }]} /> : null}
      </View>
      <View style={styles.timelineRight}>
        <Text style={[styles.timelineLabel, { color }]}>{label}</Text>
        <Text style={styles.timelineTitle}>{title}</Text>
        <Text style={styles.timelineBody}>{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.cardBorder,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '600',
  },
  headerSpacer: {
    width: 44,
  },
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 48,
  },
  title: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 10,
  },
  lead: {
    color: COLORS.secondary,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 24,
  },
  optionsRow: {
    gap: 14,
    marginBottom: 28,
  },
  optionCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 18,
    gap: 10,
  },
  optionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 4,
  },
  step: {
    color: COLORS.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: 12,
    backgroundColor: COLORS.blueBtn,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  emailBox: {
    backgroundColor: '#000000',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 14,
    marginTop: 6,
  },
  emailLabel: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  emailBody: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  secondaryBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.blue,
    paddingVertical: 12,
  },
  secondaryBtnText: {
    color: COLORS.blue,
    fontSize: 15,
    fontWeight: '600',
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 16,
  },
  timeline: {
    marginBottom: 28,
  },
  timelineItem: {
    flexDirection: 'row',
    minHeight: 72,
  },
  timelineLeft: {
    width: 24,
    alignItems: 'center',
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
  },
  line: {
    flex: 1,
    width: 2,
    marginTop: 4,
    marginBottom: 0,
    opacity: 0.5,
  },
  timelineRight: {
    flex: 1,
    paddingLeft: 12,
    paddingBottom: 18,
  },
  timelineLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  timelineTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  timelineBody: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
  downloadCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 18,
    marginBottom: 16,
    gap: 14,
  },
  downloadText: {
    gap: 6,
  },
  downloadTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
  },
  downloadBody: {
    color: COLORS.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  downloadBtn: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.text,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  downloadBtnText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  note: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    padding: 16,
    marginBottom: 28,
    gap: 10,
  },
  noteText: {
    color: COLORS.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  noteLink: {
    alignSelf: 'flex-start',
  },
  noteLinkText: {
    color: COLORS.blue,
    fontSize: 14,
    fontWeight: '600',
  },
  footer: {
    color: COLORS.secondary,
    fontSize: 12,
    textAlign: 'center',
  },
});

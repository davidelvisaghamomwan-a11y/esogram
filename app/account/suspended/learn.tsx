/**
 * Learn about suspensions — /account/suspended/learn
 * Deep link: instaclone://account/suspended/learn
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  COMMUNITY_GUIDELINES_URL,
  SUSPENDED_HELP_URL,
} from '@/data/mockSuspended';
import { useSuspendedStore } from '@/store/suspendedStore';
import {
  BodyText,
  SUSPENDED,
  SuspendedButton,
  SuspendedHeader,
  SuspendedPage,
  SuspendedTitle,
} from '@/components/suspended/ui';

const ARTICLES = [
  {
    icon: 'shield-outline' as const,
    title: 'Why accounts are suspended',
    body: 'An account is suspended when it appears to break the Community Guidelines. Severe action, or several earlier warnings, can suspend an account at once.',
  },
  {
    icon: 'eye-off-outline' as const,
    title: 'What changes during a suspension',
    body: 'The profile, posts, comments and messages are hidden from other people. You cannot post, comment, like, follow, send DMs or start a live video.',
  },
  {
    icon: 'document-text-outline' as const,
    title: 'How the review works',
    body: 'A reviewer reads your explanation and the documents you attach. Most reviews finish in 24 to 48 hours. The status page shows each step.',
  },
  {
    icon: 'download-outline' as const,
    title: 'Your data stays available',
    body: 'You can ask for a copy of your data while the account is blocked. The download link goes to the email on the account and expires after 4 days.',
  },
  {
    icon: 'refresh-outline' as const,
    title: 'What happens after approval',
    body: 'An approved appeal restores the account and its old posts. A temporary suspension also ends at the restore date even without an appeal.',
  },
];

export default function SuspendedLearnScreen() {
  const appeal = useSuspendedStore((state) => state.appeal);

  return (
    <SuspendedPage>
      <SuspendedHeader title="Learn More" onBack={() => router.back()} backFallback="/account/suspended" />
      <SuspendedTitle>Account suspensions</SuspendedTitle>
      <BodyText>
        A suspension stops all normal use while the safety team reviews the account.
      </BodyText>

      {ARTICLES.map((article) => (
        <View key={article.title} style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name={article.icon} size={21} color={SUSPENDED.red} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{article.title}</Text>
            <Text style={styles.cardBody}>{article.body}</Text>
          </View>
        </View>
      ))}

      <View style={styles.links}>
        <Pressable
          onPress={() => void Linking.openURL(COMMUNITY_GUIDELINES_URL).catch(() => {})}
          accessibilityRole="link"
          style={styles.linkRow}>
          <Ionicons name="document-text-outline" size={19} color={SUSPENDED.blue} />
          <Text style={styles.linkText}>Community Guidelines</Text>
          <Ionicons name="open-outline" size={16} color={SUSPENDED.muted} />
        </Pressable>
        <Pressable
          onPress={() => void Linking.openURL(SUSPENDED_HELP_URL).catch(() => {})}
          accessibilityRole="link"
          style={styles.linkRow}>
          <Ionicons name="help-circle-outline" size={19} color={SUSPENDED.blue} />
          <Text style={styles.linkText}>Help Center</Text>
          <Ionicons name="open-outline" size={16} color={SUSPENDED.muted} />
        </Pressable>
      </View>

      <SuspendedButton
        label={appeal?.status === 'pending' ? 'View Appeal Status' : 'Request a Review'}
        onPress={() =>
          appeal?.status === 'pending'
            ? router.push('/account/suspended/status' as never)
            : router.push('/account/suspended/appeal' as never)
        }
      />
    </SuspendedPage>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SUSPENDED.border,
    borderRadius: 10,
    padding: 14,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: SUSPENDED.redBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  cardTitle: { color: SUSPENDED.text, fontSize: 14, fontWeight: '700' },
  cardBody: { color: SUSPENDED.secondary, fontSize: 13, lineHeight: 19, marginTop: 5 },
  links: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SUSPENDED.border,
    borderRadius: 10,
    overflow: 'hidden',
  },
  linkRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: SUSPENDED.border,
  },
  linkText: { flex: 1, color: SUSPENDED.text, fontSize: 14, fontWeight: '500' },
});

/**
 * Learn about restrictions — /account/restricted/learn
 * Deep link: instaclone://account/restricted/learn
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, StyleSheet, Pressable, Text, View } from 'react-native';
import { COMMUNITY_GUIDELINES_URL, RESTRICTED_HELP_URL } from '@/data/mockSuspended';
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
    icon: 'warning-outline' as const,
    title: 'A restriction is not a suspension',
    body: 'Your account and old posts stay visible. You can browse the feed, open profiles and read messages. Only the actions listed on the restricted page are blocked.',
  },
  {
    icon: 'hand-left-outline' as const,
    title: 'Blocked actions',
    body: 'A restriction can stop posting, commenting, liking, following, sending DMs or starting a live video. Each tap shows a toast and sends nothing.',
  },
  {
    icon: 'time-outline' as const,
    title: 'When it ends',
    body: 'The end date is on the restricted page. The yellow banner and the blocked actions disappear automatically when the restriction ends.',
  },
  {
    icon: 'mail-outline' as const,
    title: 'Ask for a review',
    body: 'If the restriction is a mistake, request a review. You can add a full explanation, your ID and a screenshot. A reviewer usually answers in 24 to 48 hours.',
  },
  {
    icon: 'people-outline' as const,
    title: 'What other people see',
    body: 'Your profile and old posts stay visible. Your old comments and likes stay visible. New blocked actions cannot be sent.',
  },
];

export default function RestrictedLearnScreen() {
  const appeal = useSuspendedStore((state) => state.appeal);

  return (
    <SuspendedPage>
      <SuspendedHeader title="Learn More" onBack={() => router.back()} backFallback="/account/restricted" />
      <SuspendedTitle>Account restrictions</SuspendedTitle>
      <BodyText>
        A restriction limits some actions for a set time while the rest of the app stays open.
      </BodyText>

      {ARTICLES.map((article) => (
        <View key={article.title} style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name={article.icon} size={21} color={SUSPENDED.yellowText} />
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
          onPress={() => void Linking.openURL(RESTRICTED_HELP_URL).catch(() => {})}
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
            : router.push('/account/suspended/appeal?from=restricted' as never)
        }
      />
      <SuspendedButton
        label="Back to Restricted Account"
        variant="secondary"
        onPress={() => router.replace('/account/restricted' as never)}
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
    backgroundColor: SUSPENDED.yellowBg,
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

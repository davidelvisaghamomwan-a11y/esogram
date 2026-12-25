/**
 * Verified badge details — /profile/:username/verified
 *
 * Deep links:
 *   esogram://profile/alex_travels/verified
 *   https://esogram.app/profile/alex_travels/verified
 *
 * This is the full-page version of the badge sheet. The sheet is for a quick
 * tap inside the feed; this page is the shareable, readable answer.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { formatVerifiedDate, type VerifiedUser } from '@/data/mockVerified';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useVerifiedStore } from '@/store/verifiedStore';
import { BlueGradient } from '@/components/verified/BlueGradient';
import { VerifiedButton, VerifiedCard, VerifiedScreen } from '@/components/verified/ui';
import { go, goBack } from '@/utils/navigation';

export default function VerifiedProfileScreen() {
  const theme = useTheme();
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const storeVerified = useVerifiedStore((state) => state.isVerified);
  const storeStaff = useVerifiedStore((state) => state.isStaff);
  const storeType = useVerifiedStore((state) => state.verifiedType);
  const storeSince = useVerifiedStore((state) => state.verifiedAt);
  const storeEnd = useVerifiedStore((state) => state.subscriptionEnd);

  const username = typeof raw === 'string' && raw ? raw : me;
  const account = users[username];
  const isMe = username === me;
  const isVerified = isMe ? storeVerified : Boolean(account?.isVerified);
  const badge: VerifiedUser = {
    username,
    isVerified,
    verifiedType: isVerified ? (isMe ? storeType : 'legacy') : 'none',
    verifiedAt: isVerified ? (isMe ? storeSince : null) : null,
    subscriptionEnd: isVerified ? (isMe ? storeEnd : null) : null,
  };

  return (
    <VerifiedScreen
      title="Verified account"
      subtitle={`@${username}`}
      onBack={() => goBack(`/profile/${username}`)}>
      {badge.isVerified ? (
        <>
          <BlueGradient style={styles.hero}>
            <View style={styles.heroIcon}>
              <Ionicons name="checkmark-circle" size={46} color="#FFFFFF" />
            </View>
            <Text style={styles.heroKicker}>VERIFIED ACCOUNT</Text>
            <Text style={styles.heroTitle}>@{badge.username}</Text>
            <Text style={styles.heroBody}>
              {isMe && storeStaff ? 'Staff account · verified automatically' : badge.verifiedType === 'meta' ? 'Esogram Verified subscription' : 'Verified account'}
            </Text>
          </BlueGradient>

          <VerifiedCard style={styles.card}>
            <Row label="Account" value={account?.displayName ?? `@${username}`} />
            <Row
              label="Badge type"
              value={isMe && storeStaff ? 'Staff account' : badge.verifiedType === 'meta' ? 'Esogram Verified' : 'Legacy verified'}
            />
            {badge.verifiedAt ? (
              <Row label="Verified on" value={formatVerifiedDate(badge.verifiedAt)} />
            ) : null}
            {badge.subscriptionEnd ? (
              <Row label="Renews" value={formatVerifiedDate(badge.subscriptionEnd)} last />
            ) : null}
          </VerifiedCard>

          <View style={styles.actions}>
            <VerifiedButton
              label="View profile"
              onPress={() => go(`/profile/${username}`)}
            />
            {isMe ? (
              <VerifiedButton
                label={storeStaff ? 'View staff membership' : 'Manage subscription'}
                variant="secondary"
                onPress={() => go(storeStaff ? '/settings/subscription' : '/settings/verified/status')}
              />
            ) : (
              <VerifiedButton
                label="What is verification?"
                variant="secondary"
                onPress={() => go('/settings/verified')}
              />
            )}
          </View>
        </>
      ) : (
        <>
          <VerifiedCard style={styles.card}>
            <View style={styles.plainIcon}>
              <Ionicons name="close-circle-outline" size={34} color={theme.textMuted} />
            </View>
            <Text style={[styles.plainTitle, { color: theme.text }]}>Not verified</Text>
            <Text style={[styles.plainBody, { color: theme.textMuted }]}>
              @{username} does not have a blue tick. The tick is given only after an account is
              confirmed as authentic.
            </Text>
          </VerifiedCard>
          {isMe ? (
            <View style={styles.actions}>
              <VerifiedButton
                label="Get Esogram Verified"
                onPress={() => go('/settings/verified')}
              />
            </View>
          ) : null}
        </>
      )}

      <Text style={[styles.footnote, { color: theme.textMuted }]}>
        A blue tick means the account is authentic. It is not an endorsement of the account&apos;s
        posts.
      </Text>
    </VerifiedScreen>
  );
}

function Row({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.row,
        last
          ? null
          : { borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}>
      <Text style={[styles.rowLabel, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { margin: 16, padding: 20, minHeight: 210, alignItems: 'center' },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroKicker: {
    color: '#EAF4FF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginTop: 14,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 4 },
  heroBody: { color: '#EAF4FF', fontSize: 13, marginTop: 4 },
  card: { marginHorizontal: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12 },
  rowLabel: { fontSize: 13 },
  rowValue: { fontSize: 13, fontWeight: '600', maxWidth: '60%', textAlign: 'right' },
  actions: { paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  plainIcon: { alignItems: 'center', paddingTop: 4 },
  plainTitle: { fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 8 },
  plainBody: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 8 },
  footnote: { fontSize: 12, lineHeight: 17, paddingHorizontal: 20, paddingTop: 18, textAlign: 'center' },
});

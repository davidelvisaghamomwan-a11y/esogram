/**
 * Dark in-feed Profile Upgrade promo card.
 *
 * Matches the reference: dismiss cross at the top right, centered avatar and
 * username with a blue verified tick preview, muted subtitle, a wide primary
 * CTA and a secondary "Not now" link. It is gated by verifiedStore and the
 * seven-day dismissal cooldown in lib/upgradeCard.ts.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

const CARD_BG = '#000000';
const CARD_SURFACE = '#0A0A0A';
const WHITE = '#FFFFFF';
const MUTED = '#D4D4D4';
const VERIFIED_BLUE = '#0095F6';
const CTA_BLUE = '#4F5BD5';
const LINK_BLUE = '#5C7CFA';

type Props = {
  username: string;
  avatar?: string;
  subtitle: string;
  ctaLabel: string;
  notNowLabel: string;
  dismissLabel: string;
  onUpgrade: () => void;
  onDismiss: () => void;
};

export function ProfileUpgradeCard({
  username,
  avatar,
  subtitle,
  ctaLabel,
  notNowLabel,
  dismissLabel,
  onUpgrade,
  onDismiss,
}: Props) {
  const initial = (username || 'E').slice(0, 1).toUpperCase();
  return (
    <View style={styles.card}>
      <Pressable
        onPress={onDismiss}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={dismissLabel}
        style={styles.close}>
        <Ionicons name="close" size={28} color={WHITE} />
      </Pressable>
      <View style={styles.avatarWrap}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={styles.avatar} resizeMode="cover" />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarInitial}>{initial}</Text>
          </View>
        )}
      </View>
      <View style={styles.nameRow}>
        <Text style={styles.username} numberOfLines={1}>{username}</Text>
        <Ionicons name="checkmark-circle" size={19} color={VERIFIED_BLUE} accessibilityLabel="Verified preview" />
      </View>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <Pressable
        onPress={onUpgrade}
        accessibilityRole="button"
        accessibilityLabel={ctaLabel}
        style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}>
        <Text style={styles.ctaLabel}>{ctaLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onDismiss}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={notNowLabel}
        style={styles.notNow}>
        <Text style={styles.notNowLabel}>{notNowLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    backgroundColor: CARD_BG,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  close: {
    position: 'absolute',
    top: 10,
    right: 12,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  avatarWrap: {
    marginTop: 12,
    width: 100,
    height: 100,
    borderRadius: 50,
    overflow: 'hidden',
    backgroundColor: CARD_SURFACE,
  },
  avatar: { width: 100, height: 100, borderRadius: 50 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#262626' },
  avatarInitial: { color: WHITE, fontSize: 36, fontWeight: '700' },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 16,
  },
  username: { color: WHITE, fontSize: 18, fontWeight: '700', flexShrink: 1 },
  subtitle: {
    color: MUTED,
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
    marginTop: 8,
  },
  cta: {
    alignSelf: 'stretch',
    height: 46,
    borderRadius: 10,
    backgroundColor: CTA_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  ctaPressed: { opacity: 0.85 },
  ctaLabel: { color: WHITE, fontSize: 16, fontWeight: '700' },
  notNow: {
    minHeight: 44,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  notNowLabel: { color: LINK_BLUE, fontSize: 15, fontWeight: '600' },
});

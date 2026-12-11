/**
 * The two marks every ad must carry. Google requires them, and the user must
 * see that the card is paid content before reading it.
 */
import { StyleSheet, Text, View } from 'react-native';
import { AD_COLORS } from '@/config/ads';

export function AdBadge({ light = false }: { light?: boolean }) {
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: light ? 'rgba(0,0,0,0.55)' : AD_COLORS.badgeBg },
      ]}>
      <Text style={[styles.badgeText, { color: light ? '#FFFFFF' : AD_COLORS.badgeText }]}>
        Ad
      </Text>
    </View>
  );
}

export function SponsoredLabel({ light = false }: { light?: boolean }) {
  return (
    <Text style={[styles.sponsored, { color: light ? '#E6E6E6' : AD_COLORS.badgeText }]}>
      Sponsored
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  sponsored: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});

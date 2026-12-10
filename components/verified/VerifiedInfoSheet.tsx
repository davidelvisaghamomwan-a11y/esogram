/**
 * Bottom sheet for a tapped blue tick.
 *
 * It answers two questions without leaving the screen: what the tick means and
 * who the account is. Mounted once in `app/_layout.tsx`.
 */
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useVerifiedSheetStore } from '@/store/verifiedSheetStore';
import { go } from '@/utils/navigation';
import { VERIFIED_BLUE } from '@/components/verified/VerifiedBadge';

export function VerifiedInfoSheet() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const username = useVerifiedSheetStore((state) => state.username);
  const close = useVerifiedSheetStore((state) => state.close);
  const users = useProfileStore((state) => state.users);
  const account = username ? users[username] : undefined;

  const openVerification = () => {
    close();
    go('/settings/verified');
  };

  const openProfile = () => {
    if (!username) return;
    close();
    go(`/profile/${username}`);
  };

  return (
    <Modal
      visible={Boolean(username)}
      transparent
      animationType="slide"
      onRequestClose={close}
      statusBarTranslucent>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close verified account"
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16) + 10,
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <View style={styles.badgeWrap}>
            <Ionicons name="checkmark-circle" size={44} color={VERIFIED_BLUE} />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>Verified Account</Text>
          <Text style={[styles.handleText, { color: theme.textMuted }]}>
            @{username}
          </Text>
          <Text style={[styles.body, { color: theme.textMuted }]}>
            {account?.displayName ? `${account.displayName} is` : 'This account is'} confirmed as
            the authentic presence of @{username}. The blue tick means the account is real, but it
            does not mean the app endorses everything it posts.
          </Text>

          <View style={styles.actions}>
            <Pressable
              onPress={openVerification}
              style={({ pressed }) => [
                styles.secondary,
                { borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="What is verification?">
              <Text style={[styles.secondaryText, { color: theme.text }]}>
                What is Verification?
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>
            <Pressable
              onPress={openProfile}
              style={({ pressed }) => [
                styles.primary,
                { backgroundColor: VERIFIED_BLUE, opacity: pressed ? 0.82 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`View ${username} profile`}>
              <Text style={styles.primaryText}>View Profile</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  badgeWrap: { alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center', marginTop: 8 },
  handleText: { fontSize: 14, textAlign: 'center', marginTop: 2 },
  body: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 14 },
  actions: { gap: 10, marginTop: 22 },
  secondary: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  secondaryText: { fontSize: 15, fontWeight: '600' },
  primary: {
    minHeight: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});

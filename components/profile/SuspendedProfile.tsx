/**
 * What another person sees when they open a suspended profile.
 * The avatar and name stay, the content and Follow button do not.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SUSPENDED_HELP_URL } from '@/data/mockSuspended';
import type { ProfileUser } from '@/lib/profileData';
import { SUSPENDED } from '@/components/suspended/ui';
import { goBack } from '@/utils/navigation';

export function SuspendedProfile({ account }: { account: ProfileUser }) {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack('/home')}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={26} color={SUSPENDED.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          @{account.username}
        </Text>
        <View style={styles.back} />
      </View>

      <View style={styles.body}>
        <Image source={{ uri: account.avatar }} style={styles.avatar} />
        <Text style={styles.name}>{account.displayName}</Text>
        <Text style={styles.handle}>@{account.username}</Text>

        <View style={styles.card}>
          <Ionicons name="warning" size={34} color={SUSPENDED.red} />
          <Text style={styles.title}>This account is suspended</Text>
          <Text style={styles.copy}>
            Posts, comments, likes and messages from this account are hidden while the suspension
            is active. You cannot follow this account.
          </Text>
        </View>

        <Text style={styles.help}>If you reached this profile from a link, the account may return later.</Text>
        <Pressable
          onPress={() => void Linking.openURL(SUSPENDED_HELP_URL).catch(() => {})}
          accessibilityRole="link"
          style={styles.link}>
          <Text style={styles.linkText}>Learn about suspended accounts</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SUSPENDED.background },
  header: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: SUSPENDED.border,
  },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: SUSPENDED.text,
    fontSize: 15,
    fontWeight: '600',
  },
  body: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 34,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: SUSPENDED.secondaryBg,
    opacity: 0.72,
  },
  name: { color: SUSPENDED.text, fontSize: 20, fontWeight: '700', marginTop: 14 },
  handle: { color: SUSPENDED.secondary, fontSize: 14, marginTop: 3 },
  card: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: SUSPENDED.redBg,
    borderRadius: 12,
    padding: 20,
    marginTop: 26,
    gap: 8,
  },
  title: { color: SUSPENDED.red, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  copy: {
    color: SUSPENDED.secondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  help: {
    color: SUSPENDED.secondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 18,
  },
  link: { padding: 12 },
  linkText: { color: SUSPENDED.blue, fontSize: 14, fontWeight: '600' },
});

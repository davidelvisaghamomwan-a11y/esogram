/**
 * Link-in-bio — /profile/:username/links
 *
 * Deep link: instaclone://profile/alex_travels/links
 *
 * Each row opens the link (POST /links/:id/click is recorded in the store) and
 * the Share button copies the public link page URL.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { generateLinkInBioLink } from '@/utils/deepLink';
import { Empty, Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function LinkInBioScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const trackLinkClick = useProfileStore((state) => state.trackLinkClick);
  const { notice, show } = useNotice();

  const username = typeof raw === 'string' && raw ? raw : me;
  const account = users[username] ?? users[me];
  const isMe = account.username === me;
  const links = account.links.filter((link) => link.visible);
  const shareUrl = generateLinkInBioLink(account.username);

  const openLink = async (id: string, url: string) => {
    trackLinkClick(id);
    try {
      await Linking.openURL(url);
    } catch {
      show('Could not open that link.');
    }
  };

  const share = async () => {
    try {
      await Share.share({ message: `Links from @${account.username}\n${shareUrl}`, url: shareUrl });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  const copy = async () => {
    await Clipboard.setStringAsync(shareUrl);
    show('Link copied');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Links"
        subtitle={`@${account.username}`}
        right={
          <Pressable onPress={() => void copy()} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Copy link">
            <Ionicons name="link-outline" size={22} color={theme.text} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 40 }}>
        <View style={styles.identity}>
          <Image source={{ uri: account.avatar }} style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: theme.text }]}>{account.displayName}</Text>
            <Text style={[styles.handle, { color: theme.textMuted }]}>@{account.username}</Text>
          </View>
          <Pressable onPress={() => go(`/profile/${account.username}`)} accessibilityRole="button">
            <Text style={[styles.viewProfile, { color: theme.accent }]}>View profile</Text>
          </Pressable>
        </View>

        {links.length === 0 ? (
          <Empty text="No links on this profile yet." />
        ) : (
          links.map((link) => (
            <Pressable
              key={link.id}
              onPress={() => void openLink(link.id, link.url)}
              style={({ pressed }) => [
                styles.linkButton,
                {
                  borderColor: theme.border,
                  backgroundColor: pressed ? theme.surface : theme.background,
                },
              ]}
              accessibilityRole="link"
              accessibilityLabel={`${link.title}, ${link.url}`}>
              <View style={styles.linkText}>
                <Text style={[styles.linkTitle, { color: theme.text }]} numberOfLines={1}>
                  {link.title}
                </Text>
                <Text style={[styles.linkUrl, { color: theme.textMuted }]} numberOfLines={1}>
                  {link.url.replace(/^https?:\/\//, '')}
                </Text>
              </View>
              <Ionicons name="open-outline" size={20} color={theme.text} />
            </Pressable>
          ))
        )}

        <View style={styles.actions}>
          <PrimaryButton label="Share links page" onPress={() => void share()} />
          <View style={{ height: 8 }} />
          <PrimaryButton label="Copy link" variant="secondary" onPress={() => void copy()} />
          {isMe ? (
            <>
              <View style={{ height: 8 }} />
              <PrimaryButton
                label="Edit my links"
                variant="ghost"
                onPress={() => go(`/profile/${account.username}/edit`)}
              />
            </>
          ) : null}
        </View>

        <Text style={[styles.footnote, { color: theme.textMuted }]}>
          {shareUrl.replace(/^https?:\/\//, '')}
        </Text>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  name: { fontSize: 16, fontWeight: '700' },
  handle: { fontSize: 13, marginTop: 2 },
  viewProfile: { fontSize: 13, fontWeight: '600' },
  linkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
  },
  linkText: { flex: 1 },
  linkTitle: { fontSize: 15, fontWeight: '700' },
  linkUrl: { fontSize: 12, marginTop: 3 },
  actions: { marginTop: 24 },
  footnote: { fontSize: 12, textAlign: 'center', marginTop: 20 },
});

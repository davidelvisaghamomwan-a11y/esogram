/**
 * Block a profile — /profile/:username/block
 *
 * Deep link: instaclone://profile/:username/block
 * Web:       https://instaclone.app/profile/:username/block
 *
 * This is the shareable action page behind the profile [...] → Block row and
 * the Muted long-press → Block row. It shows the three facts before the red
 * action, so a block is never a surprise.
 *
 * On confirm:
 *   - POST /block/:username
 *   - both follow edges are removed
 *   - their likes/comments are removed from your posts
 *   - the DM thread is deleted
 *   - they see "User not found" when they open your profile
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

const FACTS = [
  { icon: 'eye-off-outline' as const, text: "They won't see your profile, posts or stories" },
  { icon: 'chatbubble-ellipses-outline' as const, text: "They can't DM you or call you" },
  { icon: 'notifications-off-outline' as const, text: "They won't be notified" },
];

export default function BlockProfileScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const blocked = useBlockMuteStore((state) => state.blocked);
  const blockUser = useBlockMuteStore((state) => state.blockUser);
  const unblockUser = useBlockMuteStore((state) => state.unblockUser);
  const { notice, show } = useNotice();
  const [busy, setBusy] = useState(false);

  const account = users[username];
  if (!username || !account) return <UserNotFound />;

  const alreadyBlocked = blocked.some((entry) => entry.username === username);

  const confirmBlock = () => {
    if (busy) return;
    setBusy(true);
    blockUser(username, { reason: 'Other', alsoUnfollow: true });
    show(`Blocked @${username}`);
    setTimeout(() => goBack('/home'), 450);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title={alreadyBlocked ? 'Blocked' : `Block @${username}`} />

      <View style={styles.body}>
        <Image source={{ uri: account.avatar }} style={styles.avatar} />
        <Text style={[styles.name, { color: theme.text }]}>{account.displayName}</Text>
        <Text style={[styles.handle, { color: theme.textMuted }]}>@{username}</Text>

        <View style={[styles.card, { backgroundColor: '#FFF0F0', borderColor: '#FFD1D5' }]}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="ban" size={20} color="#FF3040" />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              {alreadyBlocked ? `You blocked @${username}` : `Block @${username}?`}
            </Text>
          </View>
          {FACTS.map((fact) => (
            <View key={fact.text} style={styles.fact}>
              <Ionicons name={fact.icon} size={18} color="#FF3040" />
              <Text style={[styles.factText, { color: theme.text }]}>{fact.text}</Text>
            </View>
          ))}
          <Text style={[styles.cardNote, { color: theme.textMuted }]}>
            Blocking also removes the follow in both directions, their likes and comments, and the
            DM thread. Unblocking does not restore them.
          </Text>
        </View>

        {alreadyBlocked ? (
          <Pressable
            onPress={() => {
              unblockUser(username);
              show(`Unblocked @${username}`);
              goBack('/settings/blocked');
            }}
            style={[styles.action, { backgroundColor: '#0095F6' }]}
            accessibilityRole="button"
            accessibilityLabel={`Unblock ${username}`}>
            <Text style={styles.actionText}>Unblock</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={confirmBlock}
            disabled={busy}
            style={[styles.action, { backgroundColor: '#FF3040', opacity: busy ? 0.6 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel={`Block ${username}`}>
            <Text style={styles.actionText}>Block</Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => goBack(`/profile/${username}`)}
          style={[styles.cancel, { borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Cancel">
          <Text style={[styles.cancelText, { color: theme.text }]}>Cancel</Text>
        </Pressable>
      </View>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 20, alignItems: 'center' },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#EFEFEF', marginTop: 8 },
  name: { fontSize: 18, fontWeight: '700', marginTop: 10 },
  handle: { fontSize: 14, marginTop: 2 },
  card: {
    width: '100%',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginTop: 20,
    gap: 10,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  factText: { flex: 1, fontSize: 14, lineHeight: 20 },
  cardNote: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  action: {
    width: '100%',
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  actionText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  cancel: {
    width: '100%',
    height: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  cancelText: { fontSize: 14, fontWeight: '700' },
});

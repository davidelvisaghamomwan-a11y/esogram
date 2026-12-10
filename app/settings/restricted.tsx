/**
 * Restricted accounts — /settings/restricted
 *
 * Deep link: instaclone://settings/restricted
 *
 * Restricted is not block and not mute:
 *   - they can still see your posts
 *   - their comments are hidden from everyone but you and them
 *   - their DMs go to Requests
 *   - they are not told
 *
 * The row uses the same 44 px avatar and 32 px blue action as Blocked/Muted.
 */
import { useMemo, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { restrictedAgo } from '@/data/mockBlockedMuted';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  BlockMuteButton,
  BlockMuteInfoCard,
  EmptyBlockMute,
} from '@/components/settings/BlockMuteRows';
import { Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function RestrictedScreen() {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const restricted = useSettingsStore((state) => state.restricted);
  const toggleInList = useSettingsStore((state) => state.toggleInList);
  const { notice, show } = useNotice();
  const [refreshing, setRefreshing] = useState(false);

  const rows = useMemo(
    () => restricted.filter((username) => username !== me && users[username]),
    [me, restricted, users]
  );

  const refresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 450);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Restricted"
        right={<Text style={[styles.count, { color: theme.textMuted }]}>{rows.length}</Text>}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.textMuted}
          />
        }>
        <BlockMuteInfoCard
          icon="alert-circle-outline"
          text="Restricted accounts can still see your posts, but their comments stay hidden until you approve them. Their DMs go to Requests. They won't know."
        />

        {rows.length === 0 ? (
          <EmptyBlockMute
            icon="alert-circle-outline"
            title="You haven't restricted anyone"
            text="Restrict someone from their profile menu to limit unwanted interactions quietly."
            actionLabel="Find People"
            onAction={() => go('/explore/people')}
          />
        ) : (
          rows.map((username) => {
            const user = users[username];
            return (
              <View
                key={username}
                style={[styles.row, { borderBottomColor: theme.border }]}>
                <Image source={{ uri: user.avatar }} style={styles.avatar} />
                <View style={styles.body}>
                  <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                    {username}
                  </Text>
                  <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                    {user.displayName}
                  </Text>
                  <Text style={[styles.meta, { color: theme.textMuted }]}>
                    Restricted {restrictedAgo(username)}
                  </Text>
                </View>
                <BlockMuteButton
                  label="Unrestrict"
                  onPress={() => {
                    toggleInList('restricted', username);
                    show(`@${username} unrestricted`);
                  }}
                />
              </View>
            );
          })
        )}

        <Text style={[styles.note, { color: theme.textMuted }]}>
          To stop all contact, block the account instead. Blocking is stronger than restricting.
        </Text>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  count: { fontSize: 14, fontWeight: '600' },
  content: { paddingBottom: 40 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  body: { flex: 1, minWidth: 0, gap: 1 },
  username: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 14 },
  meta: { fontSize: 12, marginTop: 1 },
  note: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 28,
    paddingTop: 18,
  },
});

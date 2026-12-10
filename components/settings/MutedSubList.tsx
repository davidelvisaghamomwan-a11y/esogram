/**
 * One filtered Muted sub-list: /settings/muted/stories, /posts or /messages.
 *
 * The rows are the same as the main Muted screen, so Unmute and the long-press
 * sheet behave the same on every sub-page.
 */
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import type { MuteKind } from '@/data/mockBlockedMuted';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import {
  BlockMuteInfoCard,
  EmptyBlockMute,
  MutedAccountRow,
} from '@/components/settings/BlockMuteRows';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export function MutedSubList({
  kind,
  title,
  info,
}: {
  kind: Extract<MuteKind, 'stories' | 'posts' | 'messages'>;
  title: string;
  info: string;
}) {
  const theme = useTheme();
  const muted = useBlockMuteStore((state) => state.muted);
  const unmuteKind = useBlockMuteStore((state) => state.unmuteKind);
  const unmuteUser = useBlockMuteStore((state) => state.unmuteUser);
  const refresh = useBlockMuteStore((state) => state.refresh);
  const refreshing = useBlockMuteStore((state) => state.refreshing);
  const users = useProfileStore((state) => state.users);
  const { notice, show } = useNotice();
  const [sheetFor, setSheetFor] = useState<string | null>(null);

  const rows = useMemo(() => {
    if (kind === 'stories') return muted.filter((row) => row.muteStory);
    if (kind === 'posts') return muted.filter((row) => row.mutePosts);
    return muted.filter((row) => row.muteMessages);
  }, [kind, muted]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title={title}
        right={<Text style={[styles.count, { color: theme.textMuted }]}>{rows.length}</Text>}
      />
      <FlatList
        data={rows}
        keyExtractor={(item) => item.username}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.textMuted}
          />
        }
        ListHeaderComponent={<BlockMuteInfoCard icon="notifications-off-outline" text={info} />}
        ListEmptyComponent={
          <EmptyBlockMute
            icon="notifications-off-outline"
            title={`No muted ${kind}`}
            text="Mute someone from their profile or from a post menu."
            actionLabel="Find People"
            onAction={() => go('/explore/people')}
          />
        }
        renderItem={({ item }) => (
          <MutedAccountRow
            user={item}
            name={users[item.username]?.displayName ?? item.name}
            avatar={users[item.username]?.avatar ?? item.avatarUrl}
            verified={users[item.username]?.isVerified}
            onPress={() => go(`/profile/${item.username}/mute`)}
            onLongPress={() => setSheetFor(item.username)}
            onUnmute={() => {
              unmuteKind(item.username, kind);
              show(`Unmuted ${kind} from @${item.username}`);
            }}
          />
        )}
        ListFooterComponent={
          rows.length ? (
            <Text style={[styles.footer, { color: theme.textMuted }]}>
              These accounts are not told. Their follow and your follow stay unchanged.
            </Text>
          ) : null
        }
      />

      <Notice message={notice} />

      <Sheet
        visible={sheetFor !== null}
        onClose={() => setSheetFor(null)}
        title={sheetFor ? `@${sheetFor}` : undefined}>
        <ListRow
          title={`Unmute ${kind}`}
          icon="notifications-outline"
          onPress={() => {
            if (sheetFor) {
              unmuteKind(sheetFor, kind);
              show(`Unmuted ${kind} from @${sheetFor}`);
            }
            setSheetFor(null);
          }}
        />
        <ListRow
          title="Unmute All"
          icon="checkmark-circle-outline"
          onPress={() => {
            if (sheetFor) {
              unmuteUser(sheetFor);
              show(`Unmuted @${sheetFor}`);
            }
            setSheetFor(null);
          }}
        />
        <ListRow
          title="View Profile"
          icon="person-outline"
          onPress={() => {
            const username = sheetFor;
            setSheetFor(null);
            if (username) go(`/profile/${username}`);
          }}
        />
        <ListRow title="Cancel" onPress={() => setSheetFor(null)} />
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  count: { fontSize: 14, fontWeight: '600' },
  listContent: { paddingBottom: 40 },
  footer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 28,
    paddingTop: 18,
  },
});

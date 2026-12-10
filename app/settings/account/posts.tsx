/**
 * Your posts — /settings/account/posts
 *
 * Deep links:
 *   instaclone://settings/account/posts
 *   https://instaclone.app/settings/account/posts
 *
 * Why this screen exists: deleting six old posts one by one means opening each
 * post, its menu and its confirm dialog. This screen removes all of them in one
 * step. A confirm dialog comes first, because the action cannot be undone.
 *
 * What happens on confirm:
 *   1. GET /api/me/posts returns every post of this account (up to 60);
 *   2. DELETE /api/posts/:id runs for each one (the Worker soft-deletes);
 *   3. the profile store drops the same rows at once, so the profile, saved
 *      list and collections stop showing them without a reload.
 */
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { deletePost, fetchUserPosts, isApiConfigured } from '@/lib/api';
import { useProfileStore } from '@/store/profileStore';
import { confirm } from '@/utils/confirm';

export default function MyPostsScreen() {
  const palette = useSettingsPalette();
  const me = useProfileStore((state) => state.me);
  const posts = useProfileStore((state) => state.posts);
  const deleteAllPosts = useProfileStore((state) => state.deleteAllPosts);
  const { notice, show } = useNotice();
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(0);

  const mine = posts.filter((post) => post.username === me);
  const left = mine.length;

  const removeAll = async () => {
    if (busy || left === 0) return;

    const ok = await confirm({
      title: `Delete all ${left} ${left === 1 ? 'post' : 'posts'}?`,
      message:
        'Every photo and video on your profile goes away. Your account, followers, comments on other posts and messages stay.',
      confirmLabel: 'Delete all',
      cancelLabel: 'Keep them',
      destructive: true,
    });
    if (!ok) return;

    setBusy(true);
    const mineIds = mine.map((post) => post.id);
    let removed: string[] = [];
    let failed = 0;

    if (isApiConfigured) {
      try {
        const rows = await fetchUserPosts();
        for (const row of rows) {
          try {
            await deletePost(row.id);
            removed.push(row.id);
          } catch {
            // One failed row must not stop the rest.
            failed += 1;
          }
        }
        // The server owns the list. No rows means nothing to confirm: keep the
        // local tiles and say so instead of claiming a delete that did not happen.
        if (rows.length === 0) failed = Math.max(failed, left);
      } catch {
        failed = Math.max(failed, left);
      }
    } else {
      // Offline demo: the store is the only copy.
      removed = mineIds;
    }

    deleteAllPosts(removed);
    setDeleted(removed.length);
    setBusy(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (failed === 0) {
      show(`Deleted ${removed.length} ${removed.length === 1 ? 'post' : 'posts'}.`);
    } else if (removed.length === 0) {
      show('Nothing was deleted. The server did not answer. Check your connection and try again.');
    } else {
      show(`Deleted ${removed.length}. ${failed} stayed because the server did not answer. Try again.`);
    }
  };

  return (
    <SettingsScreen title="Your posts" subtitle={`@${me}`}>
      <SectionHeader title="Pictures on your profile" />
      <SettingsGroup footer="A deleted post leaves your profile, the feed, saved lists and collections. It cannot be restored from this screen.">
        <SettingsRow
          title="Posts"
          subtitle={left === 0 ? 'Nothing left to delete' : 'Photos and videos on your profile'}
          icon="images-outline"
          value={`${left}`}
          showChevron={false}
        />
      </SettingsGroup>

      <View style={styles.body}>
        <Text style={[styles.bodyText, { color: palette.secondary }]}>
          {left === 0
            ? 'All pictures are gone. New posts appear here as you add them.'
            : `This removes all ${left} ${left === 1 ? 'post' : 'posts'} at once. You do not have to open them one by one.`}
        </Text>
        <SettingsButton
          label={busy ? 'Deleting…' : left === 0 ? 'Nothing to delete' : `Delete all ${left} posts`}
          onPress={() => void removeAll()}
          variant="danger"
          disabled={busy || left === 0}
        />
      </View>

      <SettingsNote
        text="Only content on this account is removed. Followers, messages and comments you wrote on other posts stay."
        icon="information-circle-outline"
      />
      {deleted > 0 ? <SettingsNote text={`Last run: ${deleted} deleted.`} icon="checkmark-circle-outline" /> : null}
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 12,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
  },
});

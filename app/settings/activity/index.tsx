/**
 * Your activity — /settings/activity
 *
 * Deep link: instaclone://settings/activity
 *
 * Five tabs: Likes, Comments, Posts, History, Recently deleted.
 *   - a tile opens /post/:postId;
 *   - Recently deleted keeps posts for 30 days, then removes them;
 *   - Restore puts the post back on the profile grid, Permanently delete does not.
 */
import { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { daysLeftToDelete } from '@/lib/settingsData';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

type TabKey = 'likes' | 'comments' | 'posts' | 'history' | 'deleted';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'likes', label: 'Likes' },
  { key: 'comments', label: 'Comments' },
  { key: 'posts', label: 'Posts' },
  { key: 'history', label: 'History' },
  { key: 'deleted', label: 'Recently deleted' },
];

export default function ActivityScreen() {
  const palette = useSettingsPalette();
  const { width } = useWindowDimensions();
  const me = useProfileStore((state) => state.me);
  const posts = useProfileStore((state) => state.posts);
  const activity = useProfileStore((state) => state.activity);
  const likedPosts = useProfileStore((state) => state.likedPosts);
  const deletedPosts = useSettingsStore((state) => state.deletedPosts);
  const restoreDeleted = useSettingsStore((state) => state.restoreDeleted);
  const deleteForever = useSettingsStore((state) => state.deleteForever);
  const { notice, show } = useNotice();
  const [tab, setTab] = useState<TabKey>('likes');

  const tile = Math.floor((width - 4) / 3);

  const liked = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, value] of Object.entries(likedPosts)) if (value) ids.add(id);
    for (const item of activity) if (item.kind === 'like' && item.postId) ids.add(item.postId);
    return posts.filter((post) => ids.has(post.id));
  }, [likedPosts, activity, posts]);

  const myPosts = useMemo(() => posts.filter((post) => post.username === me), [posts, me]);
  const comments = useMemo(() => activity.filter((item) => item.kind === 'comment'), [activity]);
  const history = useMemo(() => activity.filter((item) => item.kind === 'history'), [activity]);

  const askDeleteForever = async (id: string) => {
    const ok = await confirm({
      title: 'Delete permanently?',
      message: 'The photo and its comments are gone for good.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    deleteForever(id);
    show('Post deleted permanently');
  };

  const grid = (items: typeof posts, empty: string) =>
    items.length === 0 ? (
      <SettingsEmpty text={empty} icon="images-outline" />
    ) : (
      <View style={styles.grid}>
        {items.map((post) => (
          <Pressable
            key={post.id}
            onPress={() => go(`/post/${post.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`Open post ${post.id}`}
            style={{ width: tile, height: tile }}>
            <Image source={{ uri: post.image }} style={styles.tileImage} />
          </Pressable>
        ))}
      </View>
    );

  return (
    <SettingsScreen title="Your activity" scroll={false}>
      {/* Time tools sit above the tabs, as in Instagram's Activity page. */}
      <View style={[styles.quickRow, { borderBottomColor: palette.border }]}>
        <Pressable
          onPress={() => go('/settings/activity/time-spent')}
          style={[styles.quick, { backgroundColor: palette.row, borderColor: palette.border }]}
          accessibilityRole="button"
          accessibilityLabel="Time spent">
          <Ionicons name="time-outline" size={18} color={palette.text} />
          <Text style={[styles.quickText, { color: palette.text }]}>Time spent</Text>
        </Pressable>
        <Pressable
          onPress={() => go('/settings/activity/quiet-mode')}
          style={[styles.quick, { backgroundColor: palette.row, borderColor: palette.border }]}
          accessibilityRole="button"
          accessibilityLabel="Quiet mode">
          <Ionicons name="moon-outline" size={18} color={palette.text} />
          <Text style={[styles.quickText, { color: palette.text }]}>Quiet mode</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.tabBar, { borderBottomColor: palette.border, backgroundColor: palette.row }]}>
        {TABS.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => setTab(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item.key }}
            style={styles.tab}>
            <Text
              style={[
                styles.tabLabel,
                { color: tab === item.key ? palette.text : palette.secondary },
              ]}>
              {item.label}
            </Text>
            <View
              style={[
                styles.tabUnderline,
                { backgroundColor: tab === item.key ? palette.text : 'transparent' },
              ]}
            />
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {tab === 'likes' ? (
          <>
            <SectionHeader title={`${liked.length} liked posts`} />
            {grid(liked, 'Posts you like show up here.')}
            <SettingsNote text="Tap a photo to open the post. Unlike it there and it leaves this grid." icon="heart-outline" />
          </>
        ) : null}

        {tab === 'posts' ? (
          <>
            <SectionHeader title={`${myPosts.length} posts`} />
            {grid(myPosts, 'You have not posted yet.')}
            <SettingsNote text="Only posts on your profile are listed. Archived posts stay in your archive." icon="grid-outline" />
          </>
        ) : null}

        {(tab === 'comments' || tab === 'history') && (
          <>
            <SectionHeader title={tab === 'comments' ? 'Your comments' : 'Recent activity'} />
            <SettingsGroup
              footer={
                tab === 'comments'
                  ? 'Opening a comment shows the post, where you can delete it.'
                  : 'History is kept on this device. The Worker has no history route yet.'
              }>
              {(tab === 'comments' ? comments : history).length === 0 ? (
                <SettingsEmpty
                  text={tab === 'comments' ? 'You have not commented yet.' : 'No recent activity.'}
                  icon="time-outline"
                />
              ) : (
                (tab === 'comments' ? comments : history).map((item) => (
                  <SettingsRow
                    key={item.id}
                    title={item.text}
                    icon={tab === 'comments' ? 'chatbubble-outline' : 'eye-outline'}
                    subtitle={new Date(item.at).toLocaleString()}
                    value={item.postId ? `#${item.postId}` : undefined}
                    onPress={item.postId ? () => go(`/post/${item.postId}`) : undefined}
                    showChevron={Boolean(item.postId)}
                  />
                ))
              )}
            </SettingsGroup>
          </>
        )}

        {tab === 'deleted' ? (
          <>
            <SectionHeader title={`${deletedPosts.length} recently deleted`} />
            <SettingsGroup footer="Posts leave this list 30 days after you delete them. You cannot undo that.">
              {deletedPosts.length === 0 ? (
                <SettingsEmpty text="Nothing was deleted in the last 30 days." icon="trash-outline" />
              ) : (
                deletedPosts.map((post) => (
                  <View key={post.id} style={[styles.deletedRow, { borderBottomColor: palette.border }]}>
                    <Image source={{ uri: post.image }} style={styles.deletedImage} />
                    <View style={styles.deletedBody}>
                      <Text style={[styles.deletedCaption, { color: palette.text }]} numberOfLines={2}>
                        {post.caption}
                      </Text>
                      <Text style={[styles.deletedMeta, { color: palette.secondary }]}>
                        Deleted {new Date(post.deletedAt).toLocaleDateString()} ·{' '}
                        {daysLeftToDelete(post.deletedAt)} days left
                      </Text>
                      <View style={styles.deletedActions}>
                        <SettingsInlineButton
                          label="Restore"
                          onPress={() => {
                            restoreDeleted(post.id);
                            show('Post restored to your profile');
                          }}
                          accessibilityLabel={`Restore ${post.caption}`}
                        />
                        <SettingsInlineButton
                          label="Delete permanently"
                          destructive
                          onPress={() => void askDeleteForever(post.id)}
                          accessibilityLabel={`Delete ${post.caption} permanently`}
                        />
                      </View>
                    </View>
                  </View>
                ))
              )}
            </SettingsGroup>
            <View style={[styles.timer, { backgroundColor: palette.row, borderColor: palette.border }]}>
              <Ionicons name="time-outline" size={18} color={palette.secondary} />
              <Text style={[styles.timerText, { color: palette.secondary }]}>
                Auto-delete after 30 days. Restore any post before the timer ends.
              </Text>
            </View>
          </>
        ) : null}
      </ScrollView>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  quickRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  quick: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, minHeight: 42 },
  quickText: { fontSize: 13, fontWeight: '600' },
  tabBar: { borderBottomWidth: StyleSheet.hairlineWidth, flexGrow: 0 },
  tab: { paddingHorizontal: 16, paddingTop: 12, alignItems: 'center' },
  tabLabel: { fontSize: 13, fontWeight: '700' },
  tabUnderline: { height: 2, width: '100%', marginTop: 9 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  tileImage: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },
  deletedRow: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  deletedImage: { width: 74, height: 74, borderRadius: 6, backgroundColor: '#EFEFEF' },
  deletedBody: { flex: 1, gap: 4 },
  deletedCaption: { fontSize: 14, lineHeight: 18 },
  deletedMeta: { fontSize: 11 },
  deletedActions: { flexDirection: 'row', gap: 18, marginTop: 2 },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 16,
    padding: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  timerText: { flex: 1, fontSize: 12, lineHeight: 17 },
});

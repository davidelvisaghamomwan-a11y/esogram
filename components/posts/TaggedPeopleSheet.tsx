import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/Avatar';
import { useTheme } from '@/lib/theme';
import { fetchPostTags } from '@/lib/tagApi';
import type { Tag } from '@/lib/mockTags';
import { useTagStore } from '@/store/tagStore';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { usePrivateStore } from '@/store/privateStore';
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus';
import { guardRestrictedAction } from '@/lib/restrictedActions';

const EMPTY_TAGS: Tag[] = [];
const EMPTY_FOLLOWING: string[] = [];

type Props = {
  visible: boolean;
  postId: string;
  usernames: string[];
  currentUsername: string;
  onClose: () => void;
  onOpenProfile: (username: string) => void;
};

/** Native bottom sheet listing the people tagged on the original post. */
export function TaggedPeopleSheet({ visible, postId, usernames, currentUsername, onClose, onOpenProfile }: Props) {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following[me] ?? EMPTY_FOLLOWING);
  const requested = usePrivateStore((state) => state.requested);
  const followUser = useFollowStore((state) => state.followUser);
  const { offline, checked } = useNetworkStatus();
  const savedTags = useTagStore((state) => state.tags[postId] ?? EMPTY_TAGS);
  const setTags = useTagStore((state) => state.setTags);
  const [remoteTags, setRemoteTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible || !postId) return;
    let active = true;
    if (savedTags.length) {
      setRemoteTags(savedTags);
      return () => { active = false; };
    }
    setLoading(true);
    void fetchPostTags(postId).then((result) => {
      if (!active) return;
      if (result.ok && Array.isArray(result.data)) {
        const rows = result.data as Tag[];
        setRemoteTags(rows);
        if (rows.length) setTags(postId, rows);
      }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [visible, postId, savedTags, setTags]);

  const people = useMemo(() => {
    const byName = new Map<string, Tag>();
    remoteTags.forEach((tag) => byName.set(tag.username, tag));
    savedTags.forEach((tag) => byName.set(tag.username, tag));
    usernames.forEach((username) => {
      if (!byName.has(username)) {
        const user = users[username];
        byName.set(username, {
          id: username,
          userId: user?.id ?? username,
          username,
          avatarUrl: user?.avatar ?? '',
          x: 0.5,
          y: 0.5,
        });
      }
    });
    return [...byName.values()];
  }, [remoteTags, savedTags, usernames, users]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { backgroundColor: theme.scrim }]} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: theme.elevated, borderColor: theme.border }]} onPress={() => {}}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <View style={styles.heading}>
            <Text style={[styles.title, { color: theme.text }]}>People tagged</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close tagged people">
              <Ionicons name="close" size={23} color={theme.text} />
            </Pressable>
          </View>
          {loading && people.length === 0 ? <ActivityIndicator color={theme.textMuted} style={styles.loading} /> : null}
          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {people.map((tag) => {
              const user = users[tag.username];
              const isMe = tag.username === me;
              const isFollowing = following.includes(tag.username);
              const isRequested = requested.includes(tag.username);
              return (
                <View key={tag.id} style={styles.person}>
                  <Pressable style={styles.identity} onPress={() => { onClose(); onOpenProfile(tag.username); }} accessibilityRole="button">
                    <Avatar source={user?.avatar || tag.avatarUrl} name={tag.username} size={44} />
                    <View style={styles.nameBlock}>
                      <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>@{tag.username}</Text>
                      {user?.displayName ? <Text style={[styles.fullName, { color: theme.textMuted }]} numberOfLines={1}>{user.displayName}</Text> : null}
                    </View>
                  </Pressable>
                  {!isMe ? (
                    <Pressable
                      onPress={() => {
                        if (offline || !checked || !guardRestrictedAction('follow')) return;
                        followUser(tag.username);
                      }}
                      disabled={offline || !checked || isFollowing || isRequested}
                      style={[styles.follow, { backgroundColor: isFollowing || isRequested ? theme.surface : theme.accent, borderColor: theme.border }]}
                      accessibilityRole="button"
                      accessibilityLabel={isFollowing ? 'Following' : isRequested ? 'Follow request sent' : 'Follow'}>
                      <Text style={[styles.followText, { color: isFollowing || isRequested ? theme.text : '#FFFFFF' }]}>
                        {isFollowing ? 'Following' : isRequested ? 'Requested' : offline ? 'Offline' : 'Follow'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
            {!loading && people.length === 0 ? <Text style={[styles.empty, { color: theme.textMuted }]}>No tagged people listed.</Text> : null}
            {currentUsername ? <Text style={[styles.footer, { color: theme.textMuted }]}>Tagged on the original post</Text> : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { width: '100%', maxHeight: '72%', borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingBottom: 24 },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
  heading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128,128,128,0.25)' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  list: { paddingHorizontal: 16 },
  person: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  nameBlock: { flex: 1 },
  username: { fontSize: 14, fontWeight: '700' },
  fullName: { fontSize: 12, marginTop: 2 },
  follow: { minWidth: 94, minHeight: 34, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  followText: { fontSize: 12, fontWeight: '700' },
  loading: { marginVertical: 22 },
  empty: { textAlign: 'center', paddingVertical: 28, fontSize: 14 },
  footer: { textAlign: 'center', fontSize: 11, paddingVertical: 12 },
});

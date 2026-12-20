/**
 * "In this reel" — the dark bottom sheet with everyone tagged in a reel.
 *
 * Each row has a round avatar, bold username, grey full name/category and a
 * blue Follow button (grey Following / Requested). Follow toggles immediately
 * in the local store without closing the sheet; tapping the row opens the
 * profile and closes the sheet.
 */
import { useMemo } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { lightHaptic } from '@/lib/haptics';
import type { ReelTagPin } from '@/lib/reels';
import { ensureReelProfile } from '@/lib/reelPeople';
import { partialProfileFromAuthor, profileRoute, usePrefetchProfile } from '@/lib/profileQueries';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { go } from '@/utils/navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts2026 } from '@/src/theme/fonts2026';

type Props = {
  visible: boolean;
  people: ReelTagPin[];
  onClose: () => void;
};

const SHEET_BG = '#1C1C1E';
const SHEET_DIVIDER = '#303033';
const FOLLOW_BLUE = '#0095F6';

function uniquePeople(people: ReelTagPin[]): ReelTagPin[] {
  const seen = new Set<string>();
  const list: ReelTagPin[] = [];
  for (const pin of people ?? []) {
    const username = String(pin?.username ?? '').trim().replace(/^@/, '');
    if (!username) continue;
    const key = username.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ ...pin, username });
  }
  return list;
}

export function ReelTaggedSheet({ visible, people, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const requestedList = usePrivateStore((state) => state.requested);
  const followUser = useFollowStore((state) => state.followUser);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);
  const prefetchProfile = usePrefetchProfile();
  const list = useMemo(() => uniquePeople(people), [people]);

  const profileFor = (pin: ReelTagPin) => {
    const user = users[pin.username];
    return partialProfileFromAuthor({
      userId: pin.userId ?? user?.id,
      username: pin.username,
      displayName: pin.displayName ?? user?.displayName,
      avatar: pin.avatarUrl ?? user?.avatar,
      isVerified: pin.isVerified ?? user?.isVerified,
    });
  };

  const openProfile = (pin: ReelTagPin) => {
    ensureReelProfile({
      username: pin.username,
      userId: pin.userId,
      displayName: pin.displayName,
      avatarUrl: pin.avatarUrl,
      isVerified: pin.isVerified,
      isPrivate: pin.isPrivate,
      category: pin.category,
    });
    const route = profileRoute(profileFor(pin));
    onClose();
    go(route);
  };

  const toggleFollow = (pin: ReelTagPin) => {
    const username = pin.username;
    if (!username || username === me) return;
    if (!guardRestrictedAction('follow')) return;
    ensureReelProfile({
      username,
      userId: pin.userId,
      displayName: pin.displayName,
      avatarUrl: pin.avatarUrl,
      isVerified: pin.isVerified,
      isPrivate: pin.isPrivate,
      category: pin.category,
    });
    const profile = useProfileStore.getState();
    const isFollowing = (profile.following[profile.me] ?? []).some(
      (handle) => handle.toLowerCase() === username.toLowerCase()
    );
    lightHaptic();
    if (isFollowing) unfollowUser(username);
    else followUser(username);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close tagged people"
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.handle} />
          <Text style={styles.title} accessibilityRole="header">
            In this reel
          </Text>
          <View style={styles.divider} />
          <FlatList
            data={list}
            keyExtractor={(item) => item.userId ?? item.username}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.emptyText}>No one is tagged in this reel.</Text>
            }
            renderItem={({ item }) => {
              const username = item.username;
              const user = users[username];
              const isSelf = Boolean(me) && username.toLowerCase() === me.toLowerCase();
              const isFollowing = (followingMap[me] ?? []).some(
                (handle) => handle.toLowerCase() === username.toLowerCase()
              );
              const requested = requestedList.some(
                (handle) => handle.toLowerCase() === username.toLowerCase()
              );
              const avatarUrl = user?.avatar || item.avatarUrl;
              const displayName = item.displayName ?? user?.displayName ?? '';
              const category = item.category ?? user?.verifiedLabel ?? '';
              const details = [displayName, category]
                .filter(Boolean)
                .filter((value, index, all) => all.indexOf(value) === index)
                .join(' · ');

              return (
                <View style={styles.row}>
                  <Pressable
                    onPress={() => openProfile(item)}
                    onPressIn={() => prefetchProfile(profileFor(item))}
                    style={styles.personPress}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${username} profile`}>
                    <EsogramAvatar imageUrl={avatarUrl} username={username} size={54} />
                    <View style={styles.personText}>
                      <Text style={styles.username} numberOfLines={1}>
                        {username}
                      </Text>
                      <Text style={styles.details} numberOfLines={2}>
                        {details || `@${username}`}
                      </Text>
                    </View>
                  </Pressable>

                  {isSelf ? (
                    <View style={[styles.followButton, styles.followButtonMuted]}>
                      <Text style={styles.followLabelMuted}>You</Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => toggleFollow(item)}
                      style={[
                        styles.followButton,
                        isFollowing || requested ? styles.followButtonMuted : null,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isFollowing || requested }}
                      accessibilityLabel={
                        isFollowing
                          ? `Unfollow ${username}`
                          : requested
                            ? `Follow request sent to ${username}`
                            : `Follow ${username}`
                      }>
                      <Text
                        style={[
                          styles.followLabel,
                          isFollowing || requested ? styles.followLabelMuted : null,
                        ]}>
                        {isFollowing ? 'Following' : requested ? 'Requested' : 'Follow'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: SHEET_BG,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '72%',
    minHeight: 280,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#8E8E93',
    marginTop: 9,
    marginBottom: 10,
  },
  title: {
    color: '#FFFFFF',
    fontFamily: fonts2026.sansBold,
    fontSize: 20,
    textAlign: 'center',
    marginBottom: 12,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: SHEET_DIVIDER },
  list: { flexGrow: 0 },
  listContent: { paddingBottom: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 74,
  },
  personPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minWidth: 0,
    paddingRight: 10,
    minHeight: 54,
  },
  personText: { flex: 1, minWidth: 0, gap: 2 },
  username: {
    color: '#FFFFFF',
    fontFamily: fonts2026.sansBold,
    fontSize: 15,
  },
  details: { color: '#A8A8AD', fontSize: 13, lineHeight: 17 },
  followButton: {
    minWidth: 96,
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: FOLLOW_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followButtonMuted: { backgroundColor: '#3A3A3C' },
  followLabel: {
    color: '#FFFFFF',
    fontFamily: fonts2026.sansBold,
    fontSize: 14,
  },
  followLabelMuted: { color: '#D1D1D6' },
  emptyText: {
    color: '#A8A8AD',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 32,
  },
});

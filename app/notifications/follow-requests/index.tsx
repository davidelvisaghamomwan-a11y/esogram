/**
 * Follow requests — /notifications/follow-requests
 *
 * Deep links:
 *   esogram://notifications/follow-requests
 *   https://esogram.app/notifications/follow-requests
 *   esogram://notifications/follow-requests/:requestId
 *
 * Why it lives here: the queue belongs with Activity, not on the owner's
 * profile, so a visitor never learns who asked. Confirm writes the follow graph
 * (the requester becomes a follower), sends the accept call and shows
 * "Accepted" with a short confetti burst. Delete is silent for the requester.
 *
 * The queue itself is `notificationStore.followRequests`; this screen reads it
 * through `privateStore`, which mirrors the same rows and calls the same accept
 * and decline actions, so Notification rows and this list never disagree.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListRow, Sheet } from '@/components/profile/ui';
import { useNotificationPalette } from '@/lib/notificationTheme';
import { shortTimeAgo } from '@/lib/notificationData';
import { useLayout } from '@/lib/layout';
import { type as typeStyles } from '@/lib/typography';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import type { PrivateRequest } from '@/lib/mockPrivate';
import { useNotificationStore } from '@/store/notificationStore';
import { usePrivateStore } from '@/store/privateStore';
import { useFollowStore } from '@/store/followStore';
import { go, goBack } from '@/utils/navigation';

export default function FollowRequestsScreen() {
  const palette = useNotificationPalette();
  const { small } = useLayout();
  const hydrate = useNotificationStore((state) => state.hydrate);
  const syncFollowRequests = useNotificationStore((state) => state.syncFollowRequests);
  const requests = usePrivateStore((state) => state.followRequests);
  const accept = useFollowStore((state) => state.acceptRequest);
  const decline = useFollowStore((state) => state.declineRequest);
  const acceptAll = useFollowStore((state) => state.acceptAll);
  const requestsStatus = usePrivateStore((state) => state.status);

  const [query, setQuery] = useState('');
  const [burstKey, setBurstKey] = useState(0);
  const [actionRow, setActionRow] = useState<PrivateRequest | null>(null);

  useEffect(() => {
    hydrate();
    if (requestsStatus === 'idle') void usePrivateStore.getState().hydrate();
  }, [hydrate, requestsStatus]);

  /* The server queue wins. No answer means the device rows stay as they are. */
  useEffect(() => {
    let alive = true;
    void (async () => {
      await syncFollowRequests();
      if (alive) usePrivateStore.getState().refreshRequests();
    })();
    return () => {
      alive = false;
    };
  }, [syncFollowRequests]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return requests;
    return requests.filter(
      (row) =>
        row.username.toLowerCase().includes(needle) || row.name.toLowerCase().includes(needle)
    );
  }, [query, requests]);

  const onAccept = (id: string) => {
    accept(id);
    setBurstKey((value) => value + 1);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <Pressable
          onPress={() => goBack('/notifications')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.title, { color: palette.text, fontSize: small ? 17 : 18 }]} numberOfLines={1}>
          Follow requests {requests.length ? `(${requests.length})` : ''}
        </Text>
        <Pressable
          onPress={() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            acceptAll();
            setBurstKey((value) => value + 1);
          }}
          disabled={!requests.length}
          style={styles.rightButton}
          accessibilityRole="button"
          accessibilityLabel="Confirm all follow requests">
          <Text style={[styles.rightText, { color: requests.length ? palette.blue : palette.secondary }]}>
            Confirm all
          </Text>
        </Pressable>
      </View>

      {/* One column, at most 600 wide, centred on a tablet. */}
      <View style={styles.page}>
      <View style={[styles.search, { backgroundColor: palette.background, borderColor: palette.border }]}>
        <Ionicons name="search" size={16} color={palette.secondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search requests"
          placeholderTextColor={palette.secondary}
          style={[styles.searchInput, { color: palette.text }]}
          autoCapitalize="none"
          accessibilityLabel="Search follow requests"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={16} color={palette.secondary} />
          </Pressable>
        ) : null}
      </View>

      <Text style={[styles.intro, { color: palette.secondary, fontSize: small ? 12 : 13 }]}>
        {requests.length
          ? 'Confirm someone to let them see your private posts and stories. Delete is silent.'
          : 'When someone asks to follow your private account, the request appears here.'}
      </Text>

      {rows.map((request) => (
        <RequestRow
          key={request.id}
          request={request}
          palette={palette}
          onAccept={() => onAccept(request.id)}
          onDecline={() => decline(request.id)}
          onLongPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setActionRow(request);
          }}
        />
      ))}

      {!rows.length ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { borderColor: palette.border }]}>
            <Ionicons name={query ? 'search' : 'person-add-outline'} size={34} color={palette.secondary} />
          </View>
          <Text style={[styles.emptyTitle, { color: palette.text }]}>
            {query ? 'No match' : 'No follow requests'}
          </Text>
          <Text style={[styles.emptyText, { color: palette.secondary }]}>
            {query
              ? 'Try another name or username.'
              : "When someone requests to follow you, they'll appear here"}
          </Text>
        </View>
      ) : null}

      </View>

      <Confetti burstKey={burstKey} />

      {/* Long press: look first, or block, or delete. */}
      <Sheet
        visible={Boolean(actionRow)}
        onClose={() => setActionRow(null)}
        title={actionRow ? `@${actionRow.username}` : undefined}>
        <ListRow
          title="View profile"
          subtitle="Preview the account before you decide"
          icon="person-outline"
          onPress={() => {
            const username = actionRow?.username;
            setActionRow(null);
            if (username) go(`/profile/${username}`);
          }}
        />
        <ListRow
          title="Block"
          subtitle="They cannot see your profile or send another request"
          icon="ban-outline"
          destructive
          onPress={() => {
            const username = actionRow?.username;
            setActionRow(null);
            if (username) go('/settings/blocked');
          }}
        />
        <ListRow
          title="Delete request"
          subtitle="Silent: they are not told"
          icon="trash-outline"
          destructive
          onPress={() => {
            if (actionRow) decline(actionRow.id);
            setActionRow(null);
          }}
        />
        <ListRow title="Cancel" onPress={() => setActionRow(null)} />
      </Sheet>
    </SafeAreaView>
  );
}

/** One request. Deletes itself with a short slide to the left. */
function RequestRow({
  request,
  palette,
  onAccept,
  onDecline,
  onLongPress,
}: {
  request: PrivateRequest;
  palette: ReturnType<typeof useNotificationPalette>;
  onAccept: () => void;
  onDecline: () => void;
  onLongPress: () => void;
}) {
  const slide = useRef(new Animated.Value(0)).current;
  const height = useRef(new Animated.Value(1)).current;
  const [leaving, setLeaving] = useState(false);

  const leave = (accepting: boolean) => {
    if (leaving) return;
    setLeaving(true);
    Animated.parallel([
      Animated.timing(slide, {
        toValue: accepting ? 260 : -260,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(height, { toValue: 0, duration: 200, delay: 80, useNativeDriver: false }),
    ]).start(() => {
      if (accepting) onAccept();
      else onDecline();
    });
  };

  return (
    <Animated.View
      style={[
        styles.rowClip,
        {
          opacity: slide.interpolate({ inputRange: [-260, 0, 260], outputRange: [0, 1, 0] }),
          transform: [{ translateX: slide }],
          maxHeight: height.interpolate({ inputRange: [0, 1], outputRange: [0, 96] }),
        },
      ]}>
      <Pressable
        onPress={() => go(`/profile/${request.username}`)}
        onLongPress={onLongPress}
        delayLongPress={280}
        style={[styles.row, { borderBottomColor: palette.border }]}
        accessibilityRole="button"
        accessibilityLabel={`${request.username}, requested ${shortTimeAgo(request.requestedAt)} ago`}>
        <Image source={{ uri: request.avatarUrl }} style={[styles.avatar, { backgroundColor: palette.skeleton }]} />
        <View style={styles.textBlock}>
          <View style={styles.nameLine}>
            <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
              {request.username}
            </Text>
            {request.isVerified ? (
              <VerifiedBadge
                username={request.username}
                isVerified={Boolean(request.isVerified)}
                showUsername={false}
                size={13}
              />
            ) : null}
          </View>
          <Text style={[styles.name, { color: palette.secondary }]} numberOfLines={1}>
            {request.name}
          </Text>
          <Text style={[styles.time, { color: palette.secondary }]}>
            {shortTimeAgo(request.requestedAt)}
          </Text>
        </View>
        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              leave(true);
            }}
            style={[styles.button, { backgroundColor: palette.blue }]}
            accessibilityRole="button"
            accessibilityLabel={`Confirm ${request.username}`}>
            <Text style={styles.confirmText}>Confirm</Text>
          </Pressable>
          <Pressable
            onPress={() => leave(false)}
            style={[styles.button, { backgroundColor: palette.greyButton }]}
            accessibilityRole="button"
            accessibilityLabel={`Delete request from ${request.username}`}>
            <Text style={[styles.deleteText, { color: palette.text }]}>Delete</Text>
          </Pressable>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Twenty small pieces fall once per accept. No library. */
function Confetti({ burstKey }: { burstKey: number }) {
  const progress = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = useState(false);
  const pieces = useMemo(
    () =>
      Array.from({ length: 20 }, (_, index) => ({
        left: 8 + ((index * 47) % 84),
        delay: (index % 5) * 18,
        size: 4 + (index % 4),
        color: ['#0095F6', '#FF3040', '#FFC107', '#1DB954', '#8E44AD'][index % 5],
        rotate: (index % 7) * 20,
      })),
    []
  );

  useEffect(() => {
    if (!burstKey) return;
    setVisible(true);
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 900, useNativeDriver: true }).start(() =>
      setVisible(false)
    );
  }, [burstKey, progress]);

  if (!visible) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((piece, index) => (
        <Animated.View
          key={index}
          style={{
            position: 'absolute',
            top: 90 + piece.delay,
            left: `${piece.left}%`,
            width: piece.size,
            height: piece.size * 2,
            backgroundColor: piece.color,
            opacity: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 220] }) },
              { rotate: `${piece.rotate}deg` },
            ],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { ...typeStyles.h3, flex: 1 },
  rightButton: { paddingHorizontal: 10, minHeight: 44, justifyContent: 'center' },
  rightText: { ...typeStyles.button, fontSize: 13 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    height: 38,
  },
  searchInput: { ...typeStyles.body, flex: 1, paddingVertical: 0 },
  intro: { ...typeStyles.caption, fontSize: 13, lineHeight: 18, paddingHorizontal: 16, paddingVertical: 12 },
  rowClip: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 54, height: 54, borderRadius: 27 },
  textBlock: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  username: { ...typeStyles.bodyStrong, fontSize: 14 },
  name: { ...typeStyles.caption, fontSize: 13, marginTop: 1 },
  time: { ...typeStyles.caption, marginTop: 2 },
  actions: { gap: 6 },
  button: {
    minWidth: 84,
    minHeight: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  confirmText: { ...typeStyles.button, color: '#FFFFFF', fontSize: 13 },
  deleteText: { ...typeStyles.button, fontSize: 13 },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 44, gap: 10 },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { ...typeStyles.h3, fontSize: 17 },
  emptyText: { ...typeStyles.body, textAlign: 'center', lineHeight: 19 },
});

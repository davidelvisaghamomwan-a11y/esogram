/**
 * Chat header: back, the other person's face with a story ring, their handle and
 * one line of status, then voice call, video call and info.
 *
 * The face and the name open Chat Details, the same as Instagram; the (i) opens
 * it too, so the row reads as a normal chat bar.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import type { DmThread } from '@/lib/dmData';
import { ThreadAvatar } from '@/components/dm/ui';
import { StoryRing } from '@/components/story/StoryRing';
import { hasUnseenStories, useStoryStore } from '@/store/storyStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { fonts2026 } from '@/src/theme/fonts2026';
import { type } from '@/lib/typography';

export function ChatHeader({
  thread,
  name,
  subtitle,
  online,
  username,
  verified = false,
  onBack,
  onAudioCall,
  onVideoCall,
  onOpenInfo,
  onGift,
  callsEnabled = true,
  closeFriend = false,
  muted = false,
}: {
  thread: DmThread;
  name: string;
  subtitle: string;
  online: boolean;
  /** Handle and badge state for a one-to-one chat. Groups have no tick. */
  username?: string;
  verified?: boolean;
  onBack: () => void;
  onAudioCall: () => void;
  onVideoCall: () => void;
  onOpenInfo: () => void;
  /** Opens the Send Gift sheet. A group chat has no single person to gift. */
  onGift?: () => void;
  /** A message request has no calls until it is accepted. */
  callsEnabled?: boolean;
  /** Green star and label when this person is on your Close Friends list. */
  closeFriend?: boolean;
  /** Muted: the header says so, and the chat still works both ways. */
  muted?: boolean;
}) {
  const theme = useTheme();
  // A direct chat shows the ring only while a story of theirs is unseen.
  const storyCount = useStoryStore((state) =>
    username ? (state.stories[username] ?? []).length : 0
  );
  const unseen = useStoryStore((state) =>
    username ? hasUnseenStories(state, username) : false
  );
  const showRing = Boolean(username) && storyCount > 0 && unseen;

  const avatar = <ThreadAvatar thread={thread} size={42} online={online} />;

  return (
    <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.background }]}>
      <Pressable
        onPress={onBack}
        style={styles.iconButton}
        touchSize={38}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={theme.text} />
      </Pressable>

      <Pressable
        onPress={onOpenInfo}
        style={styles.identity}
        accessibilityRole="button"
        accessibilityLabel={`${name} details`}>
        {showRing ? (
          <StoryRing size={52} thickness={2.5} gap={2.5} backgroundColor={theme.background}>
            {avatar}
          </StoryRing>
        ) : (
          avatar
        )}
        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            <Text
              style={[styles.name, type.bodyStrong, { color: theme.text, fontFamily: fonts2026.sansBold }]}
              numberOfLines={1}>
              {name}
            </Text>
            <VerifiedBadge
              username={username}
              isVerified={verified}
              showUsername={false}
              size={13}
            />
            {closeFriend ? (
              <Ionicons name="star" size={12} color={theme.closeFriend} accessibilityLabel="Close friend" />
            ) : null}
          </View>
          <View style={styles.subtitleRow}>
            {online ? (
              <View style={[styles.onlineDot, { backgroundColor: theme.dmOnline }]} />
            ) : null}
            <Text style={[styles.subtitle, { color: online ? theme.text : theme.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
            {muted ? (
              <View style={styles.mutedTag}>
                <Ionicons name="notifications-off-outline" size={11} color={theme.textMuted} />
                <Text style={[styles.mutedText, { color: theme.textMuted }]}>Muted</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>

      {callsEnabled ? (
        <>
          <Pressable
            onPress={onAudioCall}
            style={styles.iconButton}
        touchSize={38}
            accessibilityRole="button"
            accessibilityLabel="Voice call">
            <Ionicons name="call-outline" size={23} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={onVideoCall}
            style={styles.iconButton}
        touchSize={38}
            accessibilityRole="button"
            accessibilityLabel="Video call">
            <Ionicons name="videocam-outline" size={25} color={theme.text} />
          </Pressable>
        </>
      ) : null}
      {onGift ? (
        <Pressable
          onPress={onGift}
          style={styles.iconButton}
        touchSize={38}
          accessibilityRole="button"
          accessibilityLabel="Send gift">
          <Ionicons name="gift-outline" size={23} color={theme.text} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onOpenInfo}
        style={styles.iconButton}
        touchSize={38}
        accessibilityRole="button"
        accessibilityLabel="Chat details">
        <Ionicons name="information-circle-outline" size={25} color={theme.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingRight: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 38, height: 48, alignItems: 'center', justifyContent: 'center' },
  identity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginLeft: 2,
    overflow: 'hidden',
  },
  identityText: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { fontSize: 17, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  onlineDot: { width: 8, height: 8, borderRadius: 4 },
  subtitle: { fontSize: 12, flexShrink: 1 },
  mutedTag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  mutedText: { fontSize: 11 },
});
